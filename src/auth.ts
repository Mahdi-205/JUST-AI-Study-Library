import { randomBytes, scrypt, timingSafeEqual, createHash } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
export const reviewers = [
  "mkhussein231@cit.just.edu.jo",
  "asbaniemfarej23@cit.just.edu.jo",
];
export const token = () => randomBytes(32).toString("hex");
export const digest = (v: string) =>
  createHash("sha256").update(v).digest("hex");
export type User = { id: number; email: string; role: "student" | "reviewer" };
export function requireThat(
  condition: unknown,
  msg: string,
  status = 400,
): asserts condition {
  if (!condition)
    throw Object.assign(new Error(msg), { status, publicMessage: msg });
}
export function passwordOK(p: unknown): p is string {
  return typeof p === "string" && p.length >= 8 && p.length <= 128;
}
function derive(p: string, salt: string) {
  return new Promise<Buffer>((resolve, reject) =>
    scrypt(
      p,
      salt,
      64,
      { N: 131072, r: 8, p: 1, maxmem: 160 * 1024 * 1024 },
      (err, b) => (err ? reject(err) : resolve(b)),
    ),
  );
}
export async function addAccount(
  db: DatabaseSync,
  email: string,
  p: string,
  setup = false,
) {
  requireThat(
    /^[a-z]+[0-9]{1,3}@cit\.just\.edu\.jo$/.test(email) && email.length <= 80,
    "Use a name in English letters followed by 1–3 digits and @cit.just.edu.jo.",
  );
  requireThat(
    setup === reviewers.includes(email),
    "This address is reserved for the reviewer.",
    409,
  );
  requireThat(passwordOK(p), "Use 8–128 characters for your password.");
  if (!setup)
    requireThat(
      !/\p{Script_Extensions=Arabic}/u.test(p),
      "Student passwords cannot contain Arabic characters.",
    );
  const salt = token(),
    hash = (await derive(p, salt)).toString("hex");
  const result = db
    .prepare(
      "INSERT OR IGNORE INTO users(email,role,salt,hash) VALUES (?,?,?,?)",
    )
    .run(email, setup ? "reviewer" : "student", salt, hash);
  requireThat(
    result.changes,
    "This email is already registered. Sign in instead.",
    409,
  );
}
async function verify(
  db: DatabaseSync,
  email: string,
  p: string,
  selectedRole: unknown,
) {
  const row = db.prepare("SELECT * FROM users WHERE email=?").get(email) as
    (User & { hash: string; salt: string }) | undefined;
  requireThat(passwordOK(p), "Incorrect email or password.", 401);
  const key = await derive(p, row?.salt ?? token());
  requireThat(
    row && timingSafeEqual(key, Buffer.from(row.hash, "hex")),
    "Incorrect email or password.",
    401,
  );

  requireThat(
    row.role === selectedRole,
    "Select the correct account type and try again.",
    403,
  );
  return row;
}

export async function changeReviewerPassword(
  db: DatabaseSync,
  email: string,
  current: string,
  next: string,
) {
  requireThat(reviewers.includes(email), "Choose a reserved reviewer email.");
  const row = await verify(db, email, current, "reviewer");
  requireThat(
    passwordOK(next) && current !== next,
    "Choose a different password of 8-128 characters.",
  );
  const salt = token();
  const hash = (await derive(next, salt)).toString("hex");
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = db
      .prepare(
        "UPDATE users SET salt=?,hash=? WHERE id=? AND hash=? AND role='reviewer'",
      )
      .run(salt, hash, row.id, row.hash);
    requireThat(result.changes === 1, "Password changed elsewhere. Try again.");
    db.prepare("DELETE FROM sessions WHERE userId=?").run(row.id);
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export async function login(
  db: DatabaseSync,
  email: string,
  p: string,
  selectedRole: unknown,
) {
  const row = await verify(db, email, p, selectedRole);
  const session = token();
  db.prepare("DELETE FROM sessions WHERE expires<=?").run(Date.now());
  db.prepare("INSERT INTO sessions VALUES(?,?,?)").run(
    digest(session),
    row.id,
    Date.now() + 28800000,
  );
  return session;
}
