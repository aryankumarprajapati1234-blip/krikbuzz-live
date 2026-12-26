const enc = new TextEncoder();
const hex = (b) => Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, '0')).join('');
const random = (n) => hex(crypto.getRandomValues(new Uint8Array(n)));
const digest = async (x) => hex(await crypto.subtle.digest('SHA-256', enc.encode(x)));
export function check(ok, status, message) {
  if (!ok) throw Object.assign(new Error(message), { status });
}
async function derive(password, salt) {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  return hex(
    await crypto.subtle.deriveBits(
      { name: 'PBKDF2', salt: enc.encode(salt), iterations: 100000, hash: 'SHA-256' },
      key,
      256,
    ),
  );
}
function matches(x, y) {
  let d = x.length ^ y.length;
  for (let i = 0; i < x.length; i++) d |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return d === 0;
}
export async function account(db, b, create) {
  const email = String(b.email || '')
      .trim()
      .toLowerCase(),
    name = String(b.name || '').trim();
  check(email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email), 400, 'Enter a valid email.');
  check(
    typeof b.password === 'string' && b.password.length >= 8 && b.password.length <= 128,
    400,
    'Use 8 to 128 characters for the password.',
  );
  let user;
  if (create) {
    check(
      name.length && name.length <= 40 && !/[\p{Cc}\p{Cf}]/u.test(name),
      400,
      'Choose a display name of 1–40 characters.',
    );
    const salt = random(16);
    user = await db
      .prepare('INSERT OR IGNORE INTO fans(email,name,verifier) VALUES(?,?,?) RETURNING id,email,name,role')
      .bind(email, name, salt + '.' + (await derive(b.password, salt)))
      .first();
    check(user, 409, 'Email already registered. Please sign in.');
  } else {
    user = await db.prepare('SELECT id,email,name,role,verifier FROM fans WHERE email=?').bind(email).first();
    const [salt, verifier] = (user?.verifier || random(16) + '.' + random(32)).split('.');
    const ok = matches(await derive(b.password, salt), verifier);
    check(ok && user, 401, 'Incorrect email or password.');
    delete user.verifier;
  }
  const token = random(32);
  await db
    .prepare('INSERT INTO sessions(digest,fan,expires) VALUES(?,?,?)')
    .bind(await digest(token), user.id, Date.now() + 7 * 86400000)
    .run();
  return { token, user };
}
export async function identify(db, req) {
  const token = /^Bearer ([a-f0-9]{64})$/i.exec(req.headers.get('Authorization') || '')?.[1];
  check(token, 401, 'Sign in to continue.');
  const key = await digest(token);
  const user = await db
    .prepare(
      'SELECT f.id,f.name,f.email,f.role FROM sessions s JOIN fans f ON f.id=s.fan WHERE s.digest=? AND s.expires>?',
    )
    .bind(key, Date.now())
    .first();
  check(user, 401, 'Sign in to continue.');
  return { user, key };
}
export async function chats(db, since = 0) {
  const result = await db
    .prepare(
      'SELECT m.id,f.name,f.id AS userId,m.txt AS text,m.sent AS time FROM messages m JOIN fans f ON f.id=m.fan WHERE m.id>? ORDER BY m.id DESC LIMIT 60',
    )
    .bind(since)
    .all();
  return result.results.reverse();
}
export async function postChat(db, user, text) {
  const now = Date.now();
  const row = await db
    .prepare(
      'INSERT INTO messages(fan,txt,sent) SELECT ?,?,? WHERE (SELECT COUNT(*) FROM messages WHERE fan=? AND sent>?)<5 RETURNING id',
    )
    .bind(user.id, text, now, user.id, now - 10000)
    .first();
  check(row, 429, 'Five messages in 10 seconds. Wait a moment.');
  return { message: { id: row.id, userId: user.id, name: user.name, text, time: now } };
}
