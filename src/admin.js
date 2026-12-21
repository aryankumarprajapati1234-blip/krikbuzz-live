import { openStore } from './store.js';
const email = process.argv[2]?.trim().toLowerCase();
if (!email) throw Error('Usage: npm run promote -- existing@email.address');
const { db } = openStore(process.env.DB_PATH || 'data/krikbuzz.sqlite');
const result = db.prepare("UPDATE users SET role='admin' WHERE email=?").run(email);
db.close();
if (!result.changes) throw Error('No matching user. Sign up first.');
console.log('Existing account promoted. Sign in again to refresh the UI.');
