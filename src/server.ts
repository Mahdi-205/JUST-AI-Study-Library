import express, {
  type Request,
  type Response,
  type NextFunction,
} from "express";
import multer from "multer";
import { fileURLToPath } from "node:url";
import { type User, login, addAccount, digest, requireThat } from "./auth.ts";
import { SharedNotes, LibraryStore, clean, checkReviewer } from "./library.ts";

export function createApp(store: LibraryStore) {
  const app = express(),
    db = store.db,
    notes = new SharedNotes(store);
  app.disable("x-powered-by");
  app.use((req, res, next) => {
    res.set({
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
      "Content-Security-Policy":
        "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
    });
    requireThat(
      /^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host || ""),
      "Local access only.",
      403,
    );
    if (req.method !== "GET" && req.method !== "HEAD") {
      requireThat(
        req.get("X-Library") === "1" &&
          (!req.headers.origin ||
            req.headers.origin === "http://" + req.headers.host),
        "Invalid request origin.",
        403,
      );
    }
    next();
  });
  app.use(express.static(fileURLToPath(new URL("../public", import.meta.url))));
  app.use(express.json({ limit: "5kb" }));
  let attempts = 0,
    reset = 0,
    running = 0;
  app.post(["/api/register", "/api/login"], async (req, res) => {
    if (Date.now() > reset) {
      attempts = 0;
      reset = Date.now() + 60000;
    }
    requireThat(
      ++attempts <= 30 && running < 2,
      "Please wait before trying again.",
      429,
    );
    const email = clean(req.body?.email).toLowerCase(),
      password = req.body?.password;
    running++;
    try {
      if (req.path === "/api/register") {
        requireThat(
          typeof password === "string" && password === req.body?.confirmPassword,
          "Passwords do not match. Please try again.",
        );
        await addAccount(db, email, password);
        res.status(201).json({ ok: true });
        return;
      }
      const sid = await login(db, email, password, req.body?.role);
      res
        .cookie("just", sid, {
          httpOnly: true,
          sameSite: "strict",
          maxAge: 28800000,
        })
        .json({ ok: true });
    } finally {
      running--;
    }
  });
  app.use("/api", (req, res, next) => {
    const sid = digest(
      (req.headers.cookie || "").match(
        /(?:^|; *)just=([a-f0-9]{64})(?:;|$)/,
      )?.[1] || "",
    );
    const user = db
      .prepare(
        "SELECT u.id,u.email,u.role FROM users u JOIN sessions s ON s.userId=u.id WHERE s.id=? AND s.expires>?",
      )
      .get(sid, Date.now());
    requireThat(user, "Sign in to continue.", 401);
    res.locals = { user, sid };
    next();
  });
  app.get("/api/me", (req, res) => res.json(res.locals.user));
  app.post("/api/logout", (req, res) => {
    db.prepare("DELETE FROM sessions WHERE id=?").run(res.locals.sid);
    res.clearCookie("just").json({ ok: true });
  });
  app.get("/api/courses", (req, res) => {
    const counts = store.counts();
    res.json(
      notes.directory
        .search(clean(req.query.q))
        .map((c) => ({ ...c, count: counts[c.code] || 0 })),
    );
  });
  app.get("/api/courses/:code", (req, res) =>
    res.json(store.approved(notes.directory.get(req.params.code).code)),
  );
  app.get("/api/mine", (req, res) =>
    res.json(store.byAuthor(res.locals.user.id)),
  );
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: notes.policy.maxBytes + 1,
      files: 1,
      fields: 3,
      fieldSize: 1024,
    },
  });
  app.post("/api/notes", upload.single("file"), async (req, res) => {
    requireThat(req.file, "Choose a PDF.");
    res
      .status(201)
      .json(await notes.submit(res.locals.user, req.body, req.file.buffer));
  });
  app.get("/api/files/:id", (req, res) => {
    const pdf = notes.open(res.locals.user, Number(req.params.id));
    res
      .set({
        "Content-Disposition": 'inline; filename="study-material.pdf"',
        "Content-Type": "application/pdf",
      })
      .send(pdf);
  });
  app.use("/api/review", (req, res, next) => {
    checkReviewer(res.locals.user as User);
    next();
  });
  app.get("/api/review", (req, res) => res.json(store.queue()));
  app.post("/api/review/:id", (req, res) => {
    notes.decide(
      res.locals.user,
      Number(req.params.id),
      clean(req.body?.state),
      clean(req.body?.reason),
    );
    res.json({ ok: true });
  });
  app.use((err: any, req: Request, res: Response, next: NextFunction) => {
    if (err instanceof multer.MulterError) {
      res.status(400).json({ error: "Upload one PDF no larger than 10 MB." });
      return;
    }
    if (!err.status) console.error(err.message);
    res
      .status(err.status || 500)
      .json({ error: err.publicMessage || "Unable to process the request." });
  });
  return app;
}
