import { randomBytes, scrypt, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';

const derive = promisify(scrypt);
const options = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
const digest = (token) => createHash('sha256').update(token).digest('hex');
export function check(ok, status, message) {
  if (!ok) throw Object.assign(new Error(message), { status });
}
export function credentials(body, signup) {
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  const name = typeof body?.name === 'string' ? body.name.trim() : '';
  const password = body?.password;
  check(email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email), 400, 'Enter a valid email address.');
  check(
    typeof password === 'string' && password.length >= 8 && password.length <= 128,
    400,
    'Use 8 to 128 characters for your password.',
  );
  if (signup)
    check(
      name && name.length <= 40 && !/[\p{Cc}\p{Cf}]/u.test(name),
      400,
      'Enter a name up to 40 characters.',
    );
  return { email, name, password };
}
export async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  return salt + ':' + (await derive(password, salt, 64, options)).toString('hex');
}
export async function verify(password, encoded) {
  const [salt, hash] = (encoded || 'missing:' + '00'.repeat(64)).split(':');
  const computed = await derive(password, salt, 64, options);
  return timingSafeEqual(computed, Buffer.from(hash, 'hex')) && !!encoded;
}
export function session(db, user) {
  const token = randomBytes(32).toString('hex');
  db.prepare('DELETE FROM sessions WHERE expiry<=?').run(Date.now());
  db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(digest(token), user.id, Date.now() + 7 * 86400000);
  const { id, email, name, role } = user;
  return { token, user: { id, email, name, role } };
}
export function identify(req) {
  const token = req.headers.authorization?.match(/^Bearer ([0-9a-f]{64})$/i)?.[1];
  return token ? digest(token) : null;
}
export function requireUser(db) {
  return (req, res, next) => {
    const user = db
      .prepare(
        `SELECT u.id,name,email,role FROM users u JOIN sessions s ON u.id=s.user
      WHERE s.hash=? AND expiry>?`,
      )
      .get(identify(req), Date.now());
    if (!user) return res.status(401).json({ error: 'Sign in to continue.' });
    req.user = user;
    next();
  };
}
