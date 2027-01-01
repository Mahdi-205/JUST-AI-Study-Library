PRAGMA foreign_keys=ON;
PRAGMA busy_timeout=5000;
CREATE TABLE IF NOT EXISTS users(
 id INTEGER PRIMARY KEY,email TEXT UNIQUE NOT NULL,role TEXT NOT NULL CHECK(role IN ('student','reviewer')),
 salt TEXT NOT NULL, hash TEXT NOT NULL,
 CHECK((role='reviewer')=(email IN ('mkhussein231@cit.just.edu.jo','asbaniemfarej23@cit.just.edu.jo')))
);
CREATE TABLE IF NOT EXISTS sessions(
 id TEXT PRIMARY KEY,userId INTEGER NOT NULL REFERENCES users,expires INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS courses (
  id INTEGER PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  number TEXT,
  title TEXT NOT NULL,
  source TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1))
);
CREATE UNIQUE INDEX IF NOT EXISTS active_number ON courses(number) WHERE active=1;

CREATE TABLE IF NOT EXISTS notes (
  id INTEGER PRIMARY KEY,
  authorId INTEGER NOT NULL REFERENCES users(id),
  courseId INTEGER NOT NULL REFERENCES courses(id),
  title TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('Summary','Questions','Notes','Explanation')),
  state TEXT NOT NULL DEFAULT 'Pending' CHECK(state IN ('Pending','Approved','Rejected','Removed')),
  created INTEGER NOT NULL,
  pdf BLOB NOT NULL CHECK(length(pdf)<=10000000)
);

CREATE TABLE IF NOT EXISTS reviews (
  id INTEGER PRIMARY KEY,
  noteId INTEGER NOT NULL REFERENCES notes(id),
  reviewerId INTEGER NOT NULL REFERENCES users(id),
  decision TEXT NOT NULL CHECK(decision IN ('Approved','Rejected','Removed')),
  reason TEXT,
  reviewedAt INTEGER NOT NULL,
  CHECK(decision!='Rejected' OR length(trim(coalesce(reason,'')))>0)
);
CREATE INDEX IF NOT EXISTS by_course ON notes(courseId,state);
CREATE INDEX IF NOT EXISTS by_author ON notes(authorId);
CREATE INDEX IF NOT EXISTS by_note ON reviews(noteId,id DESC);
