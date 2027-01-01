import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { PDFDocument } from "pdf-lib";
import { createApp } from "../src/server.ts";
import { LibraryStore } from "../src/library.ts";
import {
  reviewers,
  addAccount,
  changeReviewerPassword,
  login,
} from "../src/auth.ts";
const [reviewer, second] = reviewers;
test("JUST Study Library", async (t) => {
  const store = new LibraryStore(":memory:");
  const p = "ForTestsOnly-12",
    one = "test1@cit.just.edu.jo",
    two = "test23@cit.just.edu.jo";
  await addAccount(store.db, reviewer, p, true);
  const server = createApp(store).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => {
    server.close();
    store.db.close();
  });
  const addr = server.address();
  assert(addr && typeof addr === "object");
  const url = "http://127.0.0.1:" + addr.port + "/api/";
  async function call(path: string, cookie = "", data?: object, status = 200) {
    const headers: Record<string, string> = { "X-Library": "1", cookie };
    if (data && !(data instanceof FormData))
      headers["Content-Type"] = "application/json";
    const res = await fetch(url + path, {
      headers,
      method: data ? "POST" : "GET",
      body:
        data instanceof FormData
          ? data
          : data
            ? JSON.stringify(data)
            : undefined,
    });
    assert.equal(res.status, status, path + " returned " + res.status);
    if (path === "login" && res.ok)
      return res.headers.get("set-cookie")!.split(";")[0];
    if (path.startsWith("files") && res.ok)
      return Buffer.from(await res.arrayBuffer());
    return res.json();
  }
  let a = "",
    b = "",
    r = "";
  await t.test("Registration rules and reserved reviewer", async () => {
    for (const password of ["abc12345\u0645", "abc12345\u0661"]) {
      await call(
        "register",
        "",
        { email: one, password, confirmPassword: password },
        400,
      );
    }
    await call(
      "register",
      "",
      { email: second, password: p, confirmPassword: p },
      409,
    );
    for (const id of ["test", "test1234", "123", "a.b1", "a9d1"])
      await call(
        "register",
        "",
        { email: id + "@cit.just.edu.jo", confirmPassword: p, password: p },
        400,
      );
    await call(
      "register",
      "",
      { email: "test1@just.edu.jo", confirmPassword: p, password: p },
      400,
    );
    await call("register", "", { email: one, password: p }, 400);
    await call(
      "register",
      "",
      { email: one, password: p, confirmPassword: p + "x" },
      400,
    );
    await call(
      "register",
      "",
      { email: one, confirmPassword: "1234567", password: "1234567" },
      400,
    );
    await call(
      "register",
      "",
      { email: reviewer, confirmPassword: p, password: p },
      409,
    );
    for (const email of [one, two, "test999@cit.just.edu.jo"])
      await call(
        "register",
        "",
        { email, confirmPassword: p, password: p, role: "reviewer" },
        201,
      );
    await call(
      "register",
      "",
      { email: one.toUpperCase(), confirmPassword: p, password: p },
      409,
    );
    const hashes = store.db.prepare("select distinct hash from users").all();
    assert.equal(hashes.length, 4);
    assert(!hashes.some((x) => x.hash === p));
  });
  await t.test("Login and server roles", async () => {
    await call(
      "login",
      "",
      { email: one, role: "student", password: p + "X" },
      401,
    );
    await call("login", "", { email: one, password: p, role: "reviewer" }, 403);
    await call(
      "login",
      "",
      { email: reviewer, password: p, role: "student" },
      403,
    );
    await call("login", "", { email: one, password: p }, 403);
    assert.equal(
      store.db.prepare("SELECT COUNT(*) AS n FROM sessions").get()?.n,
      0,
    );
    a = await call("login", "", { email: one, role: "student", password: p });
    b = await call("login", "", { email: two, role: "student", password: p });
    r = await call("login", "", {
      email: reviewer,
      role: "reviewer",
      password: p,
    });
    assert.equal((await call("me", a)).role, "student");
    await call("review", a, undefined, 403);
    await call("courses", "", undefined, 401);
  });
  await t.test("Partial code, numeric line number and no results", async () => {
    for (const q of ["cS37", "cs375", "1733750"])
      assert(
        (await call("courses?q=" + q, a)).some((x: any) => x.code === "CS375"),
      );
    const matches = await call("courses?q=sE", a);
    assert(matches.some((c: any) => c.code === "SE230"));
    assert(matches.every((c: any) => c.code.includes("SE")));
    const java = await call("courses?q=jAvA", a);
    assert(java.some((c: any) => c.code === "SE210"));
    assert(java.some((c: any) => c.code === "SE211"));
    assert(java.every((c: any) => /java/i.test(c.title)));
    assert.deepEqual(await call("courses?q=NO-SUCH-COURSE", a), []);
  });
  const doc = await PDFDocument.create();
  doc.addPage();
  const pdf = await doc.save();
  function upload(
    bytes: Uint8Array,
    status = 201,
    course = "cs375",
    kind = "Notes",
    cookie = a,
  ) {
    const form = new FormData();
    form.append("course", course);
    form.append("kind", kind);
    form.append("title", "OS");
    form.append(
      "file",
      new Blob([new Uint8Array(bytes)], { type: "application/pdf" }),
      "OS.pdf",
    );
    return call("notes", cookie, form, status);
  }
  await t.test(
    "Reject invalid content, oversized upload, invalid course and type",
    async () => {
      await upload(Buffer.from("not PDF"), 400);
      await upload(Buffer.from("%PDF-1.7\njunk\n%%EOF"), 400);
      await upload(new Uint8Array(10000001), 400);
      await upload(pdf, 400, "NONE");
      await upload(pdf, 400, "CS375", "Other");
      assert.equal((await call("mine", a)).length, 0);
    },
  );
  await t.test("Upload, pending privacy, approval and removal", async () => {
    const n = await upload(pdf, 201, "1733750");
    assert.equal(n.state, "Pending");
    const path = "files/" + n.id,
      review = "review/" + n.id;
    await call(path, b, undefined, 404);
    await call(path, "", undefined, 401);
    assert.equal((await call("courses/CS375", b)).length, 0);
    assert.equal((await call("review", r))[0].email, one);
    await call(review, a, { state: "Approved" }, 403);
    assert.deepEqual(await call(path, r), Buffer.from(pdf));
    await call(review, r, { state: "Approved" });
    const visible = await call("courses/CS375", b);
    assert.equal(visible[0].courseId, "CS375");
    assert.equal(visible[0].courseName, "Operating Systems");
    assert.equal(visible[0].state, "Approved");
    assert(!("email" in visible[0]));
    assert.deepEqual(await call(path, b), Buffer.from(pdf));
    await call(review, r, { state: "Approved" }, 409);
    await call(review, r, { state: "Removed" });
    await call(path, b, undefined, 404);
    const history = store.db.prepare(
      "SELECT decision FROM reviews WHERE noteId=? ORDER BY id"
    ).all(n.id);
    assert.deepEqual(history.map(row => row.decision), ["Approved", "Removed"]);
    assert.deepEqual(store.db.prepare("PRAGMA foreign_key_check").all(), []);
  });
  await t.test(
    "Rejection requires a reason, visible to author only among students",
    async () => {
      const n = await upload(pdf);
      await call("review/" + n.id, r, { state: "Rejected", reason: "  " }, 400);
      await call("review/" + n.id, r, {
        state: "Rejected",
        reason: "Incorrect course",
      });
      const row = (await call("mine", a))[0];
      assert.equal(row.state, "Rejected");
      assert.equal(row.reason, "Incorrect course");
      assert.deepEqual(await call("mine", b), []);
      await call("files/" + n.id, b, undefined, 404);
    },
  );
  await t.test(
    "Each reviewer can approve only the other reviewer's upload",
    async () => {
      await addAccount(store.db, second, p, true);
      const other = await call("login", "", {
        email: second,
        password: p,
        role: "reviewer",
      });
      for (const [owner, peer] of [
        [r, other],
        [other, r],
      ]) {
        const file = await upload(pdf, 201, "cs375", "Notes", owner);
        await call("review/" + file.id, owner, { state: "Approved" }, 409);
        await call("review/" + file.id, peer, { state: "Approved" });
      }
      await assert.rejects(
        changeReviewerPassword(store.db, second, "wrongpass", p + "Y"),
      );
      await changeReviewerPassword(store.db, second, p, p + "X");
      await call("me", other, undefined, 401);
      await call("me", r);
      await assert.rejects(login(store.db, second, p, "reviewer"));
      await login(store.db, second, p + "X", "reviewer");
    },
  );
  await t.test("Logout revokes session", async () => {
    await call("logout", a, {});
    await call("me", a, undefined, 401);
  });
});
