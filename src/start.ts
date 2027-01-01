import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { LibraryStore } from "./library.ts";
import {
  reviewers,
  passwordOK,
  addAccount,
  changeReviewerPassword,
} from "./auth.ts";
import { createApp } from "./server.ts";
import { fileURLToPath } from "node:url";

async function setPassword(email: string, change: boolean) {
  if (!process.stdin.isTTY) throw Error("Use an interactive terminal.");
  console.log(
    (change ? "Change password for " : "Create password for ") + email,
  );
  console.log("Typing is hidden. Press Enter after each answer.");
  const rl = createInterface({
    input: process.stdin,
    output: new Writable({
      write(chunk, enc, done) {
        done();
      },
    }),
    terminal: true,
  });
  rl.on("SIGINT", () => process.exit(1));
  async function ask(label: string) {
    process.stdout.write(label);
    const value = await rl.question("");
    process.stdout.write("\n");
    return value;
  }
  try {
    const current = change ? await ask("Current password: ") : "";
    while (true) {
      const next = await ask("New password (8-128 characters): ");
      const confirm = await ask("Confirm password: ");
      if (next !== confirm || !passwordOK(next)) {
        console.log("Passwords must match and have 8-128 characters.");
        continue;
      }
      if (change) await changeReviewerPassword(store.db, email, current, next);
      else await addAccount(store.db, email, next, true);
      console.log("Reviewer password saved.");
      break;
    }
  } finally {
    rl.close();
  }
}

const store = new LibraryStore(
  fileURLToPath(new URL("../data/library.sqlite", import.meta.url)),
);
try {
  if (process.argv[2] === "--change-password") {
    const email = process.argv[3]?.trim().toLowerCase();
    if (!reviewers.includes(email))
      throw Error("Specify a reviewer email: " + reviewers.join(" or "));
    await setPassword(email, true);
    store.db.close();
  } else {
    for (const email of reviewers) {
      if (!store.db.prepare("SELECT id FROM users WHERE email=?").get(email)) {
        await setPassword(email, false);
      }
    }
    const port = Number(process.env.PORT || 3000);
    createApp(store).listen(port, "127.0.0.1", () =>
      console.log("Open http://127.0.0.1:" + port + "   |   Ctrl+C to stop"),
    );
  }
} catch (error) {
  store.db.close();
  console.error(error instanceof Error ? error.message : "Setup failed.");
  process.exitCode = 1;
}
