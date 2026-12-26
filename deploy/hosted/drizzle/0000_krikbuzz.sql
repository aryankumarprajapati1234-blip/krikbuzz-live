CREATE TABLE clock (id INTEGER PRIMARY KEY, epoch INTEGER NOT NULL, fixtures TEXT NOT NULL, shifts TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE fans (id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL, verifier TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'fan' CHECK (role IN ('fan','admin')));
--> statement-breakpoint
CREATE TABLE sessions (digest TEXT PRIMARY KEY, fan INTEGER REFERENCES fans(id), expires INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE picks (fan INTEGER REFERENCES fans(id), round INTEGER, innings INTEGER, over_no INTEGER, bucket TEXT NOT NULL CHECK(bucket IN ('0-5','6-10','11+')), PRIMARY KEY (fan,round,innings,over_no));
--> statement-breakpoint
CREATE INDEX picks_round ON picks(round);
--> statement-breakpoint
CREATE TABLE messages (id INTEGER PRIMARY KEY, fan INTEGER REFERENCES fans(id), txt TEXT NOT NULL, sent INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX msg_limit ON messages(fan,sent);
