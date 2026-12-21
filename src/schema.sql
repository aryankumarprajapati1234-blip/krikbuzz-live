CREATE TABLE IF NOT EXISTS users(
  id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL,
  password TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'fan' CHECK(role IN ('fan','admin'))
);
CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY,user INTEGER REFERENCES users,expiry INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS session_expiry ON sessions(expiry);
CREATE TABLE IF NOT EXISTS matches(id TEXT PRIMARY KEY, state TEXT NOT NULL, due INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS balls(
  seq INTEGER PRIMARY KEY, match TEXT REFERENCES matches, round INTEGER, innings INTEGER, over INTEGER,
  data TEXT NOT NULL, commentary TEXT NOT NULL, source TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS deliveries ON balls(match,round,innings,seq);
CREATE TABLE IF NOT EXISTS predictions(
  user INTEGER REFERENCES users, match TEXT REFERENCES matches, round INTEGER, innings INTEGER, over INTEGER,
  bucket TEXT NOT NULL CHECK(bucket IN ('0-5','6-10','11+')), points INTEGER, actual TEXT,
  PRIMARY KEY(match,round,innings,over,user)
);
CREATE TABLE IF NOT EXISTS chat(id INTEGER PRIMARY KEY,match TEXT REFERENCES matches,user INTEGER REFERENCES users,
  text TEXT NOT NULL, time INTEGER NOT NULL, moderation TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS chat_limit ON chat(user,time);
CREATE TABLE IF NOT EXISTS summaries(match TEXT,round INTEGER,innings INTEGER,highlights TEXT,source TEXT,
  PRIMARY KEY(match,round,innings));
CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT, ref INTEGER);
