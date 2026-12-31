import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { PDFDocument } from "pdf-lib";
import { type User, requireThat, reviewers } from "./auth.ts";
export type Course = {
  code: string;
  number: string;
  title: string;
  source: string;
};
type Draft = {
  course: Course;
  kind: string;
  title: string;
  pdf: Buffer;
  authorId: number;
};
export const clean = (s: unknown) => (typeof s === "string" ? s.trim() : "");
const normalized = (s: string) => s.toUpperCase().replace(/\s/g, "");

function syncCourses(db: DatabaseSync) {
  const courses: Course[] = JSON.parse(
    readFileSync(
      new URL("../data/courses.json", import.meta.url),
      "utf8",
    ).replace(/^\uFEFF/, ""),
  );
  requireThat(Array.isArray(courses) && courses.length, "Empty course catalogue.");
  db.exec("UPDATE courses SET active=0");
  const save = db.prepare(`
    INSERT INTO courses(code,number,title,source,active) VALUES(?,?,?,?,1)
    ON CONFLICT(code) DO UPDATE SET number=excluded.number,
      title=excluded.title, source=excluded.source, active=1`);
  const ids = new Set();
  for (const c of courses) {
    if (
      !/^[A-Z]+\d+[A-Z]*$/.test(c.code) ||
      ids.has(c.code) ||
      !c.title ||
      typeof c.number !== "string" ||
      (c.number && (!/^\d+$/.test(c.number) || ids.has(c.number))) ||
      !/^https:\/\/(www\.)?just\.edu\.jo\//i.test(c.source)
    )
      throw Error("Invalid or duplicate entry: " + c.code);
    ids.add(c.code);
    if (c.number) ids.add(c.number);
    save.run(c.code, c.number || null, c.title, c.source);
  }
}

export class CourseDirectory {
  courses: Course[];
  constructor(db: DatabaseSync) {
    this.courses = db.prepare(`
      SELECT code, coalesce(number,'') AS number, title, source
      FROM courses WHERE active=1 ORDER BY code`).all() as Course[];
  }
  search(code: string) {
    const q = normalized(code);
    const byCode = this.courses.filter(c => c.code.includes(q) || c.number.includes(q));
    if (byCode.length || /^\d+$/.test(q)) return byCode;
    return this.courses.filter(c => normalized(c.title).includes(q));
  }
  get(code: string) {
    const q = normalized(code);
    const c = this.courses.find((c) => q && (c.code === q || c.number === q));
    requireThat(c, "Choose a course from the catalogue.");
    return c;
  }
}
export class PdfPolicy {
  maxBytes = 10_000_000;
  async validate(pdf: Buffer) {
    requireThat(
      pdf?.length &&
        pdf.length <= this.maxBytes &&
        /^%PDF-\d\.\d/.test(pdf.subarray(0, 8).toString("latin1")) &&
        /%%EOF\s*$/.test(pdf.subarray(-1024).toString("latin1")),
      "Choose a valid PDF up to 10 MB.",
    );
    try {
      const doc = await PDFDocument.load(pdf, {
        throwOnInvalidObject: true,
        updateMetadata: false,
      });
      if (!doc.getPageCount()) throw Error();
      for (const p of doc.getPages()) p.getSize();
    } catch {
      requireThat(
        false,
        "This PDF is damaged, encrypted or empty. Choose a readable PDF.",
      );
    }
  }
}
const columns = `
  n.id, c.code AS courseId, c.title AS courseName, n.kind, n.title,
  n.state, n.created, r.reason, r.reviewedAt`;
const joins = `
  FROM notes n JOIN courses c ON c.id=n.courseId
  LEFT JOIN reviews r ON r.id=(
    SELECT id FROM reviews WHERE noteId=n.id ORDER BY id DESC LIMIT 1
  )`;

export class LibraryStore {
  db: DatabaseSync;

  constructor(path: string) {
    this.db = new DatabaseSync(path);
    const db = this.db;
    try {
      db.exec("PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000");
      const schema = readFileSync(new URL("../data/schema.sql", import.meta.url), "utf8");
      requireThat(schema.includes("CREATE TABLE IF NOT EXISTS reviews"), "Install the updated data/schema.sql first.");
      const legacy = db.prepare("PRAGMA table_info(notes)").all()
        .some(column => column.name === "courseName");
      const users = db.prepare("SELECT sql FROM sqlite_schema WHERE name='users'").get();
      const oldUsers = users && !String(users.sql).includes(reviewers[1]);
      if (legacy || oldUsers) {
        const backup = path + ".before-upgrade-" + Date.now() + ".sqlite";
        db.prepare("VACUUM INTO ?").run(backup);
        console.log("Database backup:", backup);
      }
      if (oldUsers) this.upgradeUsers(schema.split("CREATE TABLE IF NOT EXISTS courses")[0]);
      db.exec("BEGIN IMMEDIATE");
      if (legacy) {
        db.exec(`ALTER TABLE notes RENAME TO old_notes;
                 DROP INDEX IF EXISTS by_course;
                 DROP INDEX IF EXISTS by_author;`);
      }
      db.exec(schema);
      syncCourses(db);
      if (legacy) {
        this.migrateNotes();
        requireThat(db.prepare("PRAGMA integrity_check").get()?.integrity_check === "ok",
          "Integrity check failed. Upgrade cancelled.");
      }
      requireThat(!db.prepare("PRAGMA foreign_key_check").get(), "Invalid database links.");
      db.exec("COMMIT");
      if (legacy) console.log("Database upgrade complete.");
    } catch (error) {
      if (db.isTransaction) db.exec("ROLLBACK");
      db.close();
      throw error;
    }
  }

  private migrateNotes() {
    const db = this.db;
    db.exec(`
      INSERT INTO courses(code,title,source,active)
        SELECT courseId,courseName,'',0 FROM old_notes
        WHERE courseId NOT IN (SELECT code FROM courses) GROUP BY courseId;
      INSERT INTO notes(id,authorId,courseId,title,kind,state,created,pdf)
        SELECT o.id,o.authorId,c.id,o.title,o.kind,o.state,o.created,o.pdf
        FROM old_notes o LEFT JOIN courses c ON c.code=o.courseId;
      INSERT INTO reviews(noteId,reviewerId,decision,reason,reviewedAt)
        SELECT id,reviewedBy,state,reason,reviewedAt FROM old_notes
        WHERE state!='Pending' ORDER BY reviewedAt,id;
    `);
    const mismatch = db.prepare(`
      SELECT o.id FROM old_notes o LEFT JOIN notes n ON n.id=o.id
      WHERE n.id IS NULL OR n.pdf IS NOT o.pdf OR n.authorId!=o.authorId
         OR n.state!=o.state OR (o.state='Pending' AND
           (o.reviewedBy IS NOT NULL OR o.reviewedAt IS NOT NULL OR o.reason IS NOT NULL))
      LIMIT 1`).get();
    requireThat(!mismatch, "Submission mismatch. Upgrade cancelled.");
    db.exec("DROP TABLE old_notes");
  }

  private upgradeUsers(schema: string) {
    const db = this.db;
    requireThat(
      !db.prepare("SELECT id FROM users WHERE email=?").get(reviewers[1]),
      "The second reviewer email already belongs to a student. No accounts were changed.",
    );
    db.exec("PRAGMA foreign_keys=OFF; BEGIN IMMEDIATE");
    try {
      db.exec(
        "CREATE TEMP TABLE saved_users AS SELECT * FROM users; DROP TABLE users;",
      );
      db.exec(schema);
      db.exec(
        "INSERT INTO users(id,email,role,salt,hash) SELECT id,email,role,salt,hash FROM saved_users; DROP TABLE saved_users;",
      );
      requireThat(
        !db.prepare("PRAGMA foreign_key_check").get(),
        "Invalid links. Upgrade cancelled.",
      );
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    } finally {
      db.exec("PRAGMA foreign_keys=ON");
    }
  }
  counts() {
    const rows = this.db.prepare(`
      SELECT c.code, COUNT(*) AS total FROM notes n
      JOIN courses c ON c.id=n.courseId
      WHERE n.state='Approved' GROUP BY c.code`).all();
    return Object.fromEntries(rows.map(row => [row.code, row.total]));
  }

  approved(code: string) {
    return this.db.prepare(`SELECT ${columns} ${joins}
      WHERE c.code=? AND n.state='Approved' ORDER BY n.id DESC`).all(code);
  }

  byAuthor(id: number) {
    return this.db.prepare(`SELECT ${columns} ${joins}
      WHERE n.authorId=? ORDER BY n.id DESC`).all(id);
  }

  queue() {
    return this.db.prepare(`SELECT ${columns}, u.email ${joins}
      JOIN users u ON u.id=n.authorId ORDER BY n.id DESC`).all();
  }

  insert(d: Draft) {
    return this.db.prepare(`
      INSERT INTO notes(authorId,courseId,kind,title,pdf,created)
      VALUES(?,(SELECT id FROM courses WHERE code=? AND active=1),?,?,?,?)
    `).run(d.authorId, d.course.code, d.kind, d.title, d.pdf, Date.now()).lastInsertRowid;
  }

  review(id: number, state: string, reason: string, user: User) {
    checkReviewer(user);
    const from = state === "Removed" ? "Approved" : "Pending";
    const db = this.db;
    db.exec("BEGIN IMMEDIATE");
    try {
      const updated = db.prepare(`
        UPDATE notes SET state=? WHERE id=? AND state=? AND authorId<>?
      `).run(state, id, from, user.id);
      requireThat(updated.changes, "This submission is unavailable or has already changed.", 409);
      db.prepare(`
        INSERT INTO reviews(noteId,reviewerId,decision,reason,reviewedAt)
        VALUES(?,?,?,?,?)
      `).run(id, user.id, state, reason || null, Date.now());
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }
}
export function checkReviewer(u: User) {
  requireThat(u.role === "reviewer", "Reviewer access required.", 403);
}

export class SharedNotes {
  store: LibraryStore;
  directory: CourseDirectory;
  policy = new PdfPolicy();
  constructor(store: LibraryStore) {
    this.store = store;
    this.directory = new CourseDirectory(store.db);
  }
  async submit(user: User, form: Record<string, unknown>, pdf: Buffer) {
    const title = clean(form.title),
      kind = clean(form.kind),
      course = this.directory.get(clean(form.course));
    requireThat(
      title.length >= 1 && title.length <= 120,
      "Enter a title of 1–120 characters.",
    );
    requireThat(
      ["Questions", "Summary", "Notes", "Explanation"].includes(kind),
      "Choose a material type.",
    );
    await this.policy.validate(pdf);
    return {
      id: this.store.insert({ authorId: user.id, title, kind, course, pdf }),
      state: "Pending",
    };
  }
  open(user: User, id: number) {
    const item = this.store.db
      .prepare(
        "SELECT pdf FROM notes WHERE id=? AND (state='Approved' OR authorId=? OR ?='reviewer')",
      )
      .get(id, user.id, user.role);
    requireThat(item, "File unavailable.", 404);
    return Buffer.from(item.pdf as Uint8Array);
  }
  decide(user: User, id: number, decision: string, reason: string) {
    checkReviewer(user);
    requireThat(
      ["Approved", "Rejected", "Removed"].includes(decision),
      "Invalid decision.",
    );
    if (decision === "Rejected")
      requireThat(
        reason.length && reason.length <= 500,
        "Give a rejection reason of 1–500 characters.",
      );
    this.store.review(
      id,
      decision,
      decision === "Rejected" ? reason : "",
      user,
    );
  }
}
