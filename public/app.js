const $ = (s) => document.querySelector(s),
  main = $("main"),
  nav = $("nav");
const esc = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
const paths = {
  mail: "M3 5h18v14H3z M3 6l9 7 9-7",
  key: "M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3 M12 14v3",
  eye: "M2 12Q12 -3 22 12Q12 27 2 12Z M15 12a3 3 0 1 0 -6 0 3 3 0 1 0 6 0",
  right: "M4 12h16m-7-7 7 7-7 7",
  moon: "M21 13A9 9 0 1 1 11 3 8 8 0 0 0 21 13Z",
  sun: "M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0 M12 1v2m0 18v2M1 12h2m18 0h2M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2",
  exit: "M10 3H4v18h6m-1-9h12m-5-5 5 5-5 5",
  search: "M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6",
  file: "M5 3h9l5 5v13H5z M13 3v6h6M9 13h6m-6 4h4",
  upload: "M12 16V3m-6 6 6-6 6 6M3 15v6h18v-6",
};
const icon = (n) =>
  '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="' +
  paths[n] +
  '"/></svg>';
let user,
  courses = [],
  timer,
  version = 0,
  query = "",
  filter = "All",
  limit = 12,
  queueFilter = "Pending";
function theme(dark) {
  document.documentElement.classList.toggle("dark", dark);
  $("#theme").innerHTML = icon(dark ? "sun" : "moon");
  $("#theme").title = dark ? "Light mode" : "Dark mode";
  $("#theme").ariaLabel = $("#theme").title;
  localStorage.theme = dark ? "dark" : "light";
}
theme(localStorage.theme === "dark");
$("#theme").onclick = () => theme(localStorage.theme !== "dark");
function notice(msg) {
  clearTimeout(timer);
  $("#notice").textContent = msg;
  $("#notice").hidden = false;
  timer = setTimeout(() => ($("#notice").hidden = true), 3400);
}
async function api(path, data) {
  const headers = { "X-Library": "1" };
  let body = data;
  if (data && !(data instanceof FormData)) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(data);
  }
  const res = await fetch("/api/" + path, {
    method: data ? "POST" : "GET",
    body,
    headers,
  });
  if (res.status === 401 && user) {
    user = null;
    location.hash = "login";
    render();
  }
  const value = await res.json();
  if (!res.ok) throw Error(value.error || "Please try again.");
  return value;
}
const empty = (title, msg) =>
  '<div class="empty">' +
  icon("file") +
  "<h3>" +
  title +
  "</h3><p>" +
  msg +
  "</p></div>";
function formAction(f, action) {
  f.onsubmit = async (e) => {
    e.preventDefault();
    let b = f.querySelector(".primary"),
      out = f.querySelector(".error");
    b.disabled = true;
    out.textContent = "";
    try {
      await action(new FormData(f));
    } catch (err) {
      out.textContent = err.message;
    } finally {
      b.disabled = false;
    }
  };
}

function auth(signup) {
  main.innerHTML = `<form class="box auth"><div class="kicker">Student portal</div><h1>${signup ? "Create account" : "Welcome back"}</h1><p>${signup ? "Use your university email to join the library." : "Sign in to JUST Study Library."}</p>
 ${
   signup
     ? ""
     : `<div class="login-roles" role="radiogroup" aria-label="Sign in as">
 <label><input type="radio" name="role" value="student" checked><span>Student</span></label>
 <label><input type="radio" name="role" value="reviewer"><span>Reviewer</span></label></div>`
 }
 <label for="email">University email</label><div class="field">${icon("mail")}<input id="email" name="email" type="email" autocomplete="username" placeholder="name123@cit.just.edu.jo" required></div>
 ${signup ? "<small>English letters followed by 1–3 digits.</small>" : ""}
 <label for="password">Password</label><div class="field">${icon("key")}<input id="password" name="password" placeholder="${signup ? "At least 8 characters" : "Enter your password"}" type="password" autocomplete="${signup ? "new" : "current"}-password" required minlength="8" maxlength="128"><button type="button" id="eye" aria-label="Show password">${icon("eye")}</button></div>
 ${
   signup
     ? `<label for="confirmPassword">Confirm password</label>
 <div class="field">${icon("key")}<input id="confirmPassword" name="confirmPassword" type="password" placeholder="Re-enter your password" autocomplete="new-password" required minlength="8" maxlength="128"><button type="button" aria-label="Show confirmation password">${icon("eye")}</button></div>`
     : ""
 }
 ${signup ? "<p><small>Use 8–128 characters without Arabic script. Never use your university password.</small></p>" : ""}
 <div class="error" role="alert"></div>
 <button class="primary">${signup ? "Create account" : "Sign in"} ${icon("right")}</button>
 <div class="switch">${signup ? 'Already registered? <a href="#login">Sign in</a>' : 'New to the library? <a href="#register">Create account</a>'}</div></form>`;
  for (const button of main.querySelectorAll(".field button")) {
    button.onclick = () => {
      const field = button.previousElementSibling;
      field.type = field.type === "text" ? "password" : "text";
      button.ariaLabel =
        (field.type === "password" ? "Show " : "Hide ") +
        (field.id === "password" ? "password" : "confirmation password");
    };
  }
  if (!signup) {

    $(".login-roles").onchange = () => {
      const reviewer = $("input[name=role]:checked").value === "reviewer";
      $(".kicker").textContent = reviewer
        ? "Reviewer portal"
        : "Student portal";
      $(".switch").hidden = reviewer;
      $(".error").textContent = "";
    };
  }
  formAction($("form"), async (data) => {
    const input = Object.fromEntries(data);
    if (signup) {
      if (/\p{Script_Extensions=Arabic}/u.test(input.password)) {
        $("#password").focus();
        throw Error("Student passwords cannot contain Arabic characters.");
      }
      if (input.confirmPassword !== input.password) {
        $("#confirmPassword").focus();
        throw Error("Passwords do not match. Please try again.");
      }
      await api("register", input);
      location.hash = "login";
      notice("Account created. Sign in to continue.");
      return;
    }
    await api("login", input);
    user = await api("me");
    $("#notice").hidden = true;
    location.hash = user.role === "reviewer" ? "review" : "courses";
  });
}
const group = (c) => c.code.match(/^[A-Z]+/)[0];
const meta = (c) => esc(c.code) + (c.number ? " · " + esc(c.number) : "");
const heading = (title, msg, extra = "") =>
  `<div class="hero"><div><div class="kicker">${user.role === "reviewer" ? "Reviewer" : "Student"} workspace</div><h1>${title}</h1><p>${msg}</p></div>${extra}</div>`;

function browse() {
  main.innerHTML =
    heading(
      "Courses",
      "Find a course to browse and share study files.",
      `<div class="field">${icon("search")}<input type="search" aria-label="Find courses" placeholder="Code, line number or course name" value="${esc(query)}"></div>`,
    ) +
    '<div class="chips"></div><div id="result" role="status" class="sub"></div><div class="grid"></div><button id="more">Show more courses</button>';
  function draw() {
    const groups = ["All", ...new Set(courses.map(group))];
    $(".chips").innerHTML = groups
      .map(
        (g) =>
          `<button aria-pressed="${filter === g}" class="${filter === g ? "active" : ""}">${g}</button>`,
      )
      .join("");
    const key = query.toUpperCase().replace(/\s/g, "");
    const byCode = courses.filter(c => c.code.includes(key) || c.number.includes(key));
    const results = byCode.length || /^\d+$/.test(key)
      ? byCode
      : courses.filter(c => c.title.toUpperCase().replace(/\s/g, "").includes(key));
    const matches = results.filter(c => filter === "All" || group(c) === filter);
    if (key) {
      function rank(c) {
        if (c.code === key || c.number === key) return 2;
        if (c.code.startsWith(key) || c.number.startsWith(key)) return 1;
        return 0;
      }
      matches.sort((a, b) => rank(b) - rank(a));
    }
    $("#result").textContent =
      matches.length +
      " course" +
      (matches.length === 1 ? "" : "s") +
      (filter === "All" ? "" : " in " + filter);
    $(".grid").innerHTML =
      matches
        .slice(0, limit)
        .map(
          (c) =>
            `<a class="card" href="#course/${c.code}"><div class="split"><span class="badge">${esc(c.code)}</span><small>${esc(c.number)}</small></div><h3>${esc(c.title)}</h3><div class="split"><span class="line sub">${icon("file")}${c.count} approved file${c.count === 1 ? "" : "s"}</span>${icon("right")}</div></a>`,
        )
        .join("") ||
      empty(
        "No matching courses",
        "Check the course code or select another subject.",
      );
    $("#more").hidden = matches.length <= limit;
  }
  $(".chips").onclick = (e) => {
    if (e.target.tagName === "BUTTON") {
      filter = e.target.textContent;
      limit = 12;
      draw();
    }
  };
  $("input").oninput = (e) => {
    query = e.target.value;
    limit = 12;
    draw();
  };
  $("#more").onclick = () => {
    limit += 12;
    draw();
  };
  draw();
}
const materialTypes = ["Questions", "Summary", "Notes", "Explanation"];

function courseFiles(c, rows) {
  main.innerHTML =
    heading(
      esc(c.title),
      meta(c) + ' · <a target="_blank" rel="noopener" href="' +
        esc(c.source) + '">JUST study plan ↗</a>',
      `<a class="button primary" href="#upload/${c.code}">${icon("upload")} Upload to this course</a>`,
    ) +
    '<h2>Approved files</h2>' +
    '<div id="types" class="chips" role="group" aria-label="Filter by material type"></div>' +
    '<div id="fileStatus" class="sub" role="status"></div><div id="files"></div>';

  const types = $("#types");
  for (const kind of ["All", ...materialTypes]) {
    const button = document.createElement("button");
    const count = kind === "All" ? rows.length : rows.filter(n => n.kind === kind).length;
    button.dataset.kind = kind;
    button.textContent = kind + " · " + count;
    button.onclick = () => show(kind);
    types.append(button);
  }

  function show(kind) {
    for (const button of types.children) {
      const active = button.dataset.kind === kind;
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", String(active));
    }
    const visible = kind === "All" ? rows : rows.filter(n => n.kind === kind);
    $("#fileStatus").textContent = visible.length + " of " + rows.length + " approved files";
    $("#files").innerHTML = entries(visible) || (rows.length
      ? empty("No files of this type", "Select another type or choose All.")
      : empty("No approved files yet", "Share study material for this course."));
  }
  show("All");
}

function upload(c) {
  main.innerHTML =
    '<div class="narrow">' +
    heading(
      "Upload a file",
      "Your PDF will be reviewed before other students can open it.",
    ) +
    `
 <form class="box">
 <label for="course">Course number or code</label><input required name="course" id="course" autocomplete="off" list="options" placeholder="e.g. CS375 or 1733750" value="${c?.code || ""}"><datalist id="options"></datalist>
 <label for="courseName">Course name</label><input id="courseName" readonly placeholder="Filled automatically">
 <div class="two"><div><label for="title">File title</label><input name="title" id="title" required maxlength="120" placeholder="Midterm revision"></div>
 <div><label for="kind">Material type</label><select required id="kind" name="kind"><option value="">Select type</option>${materialTypes.map(kind => `<option>${kind}</option>`).join("")}</select></div></div>
 <label class="drop">${icon("upload")}<strong>Choose a PDF or drop it here</strong><small>PDF only · 10 MB maximum</small><input type="file" name="file" required accept="application/pdf,.pdf"></label>
 <div class="error" role="alert"></div><button class="primary">Submit for review ${icon("right")}</button></form></div>`;
  const field = $("#course");
  field.oninput = () => {
    const q = field.value.toUpperCase().replace(/\s/g, "");
    const match = courses.find((c) => q && [c.code, c.number].includes(q));
    $("#courseName").value = match?.title || "";
    $("#options").innerHTML = courses
      .filter((c) => !q || c.code.includes(q) || c.number.includes(q))
      .slice(0, 35)
      .map(
        (c) => `<option value="${c.code}">${esc(c.title)} ${c.number}</option>`,
      )
      .join("");
  };
  field.oninput();
  $(".drop input").onchange = (e) =>
    ($(".drop strong").textContent = e.target.files[0]?.name || "Choose a PDF");
  formAction($("form"), async (data) => {
    if (!$("#courseName").value)
      throw Error("Choose a listed course code or number.");
    if (data.get("file").size > 10000000) throw Error("File exceeds 10 MB.");
    await api("notes", data);
    location.hash = "mine";
    notice("Submitted for review.");
  });
}

function entries(rows, review = false) {
  return rows
    .map(
      (
        n,
      ) => `<article class="entry"><div class="split"><strong>${esc(n.courseId)} · ${esc(n.kind)}</strong><span class="state ${n.state}">${n.state}</span></div>
 <h3>${esc(n.title)}</h3><small>${esc(n.courseName)} · ${new Date(n.created).toLocaleDateString("en-GB", { dateStyle: "medium" })}</small>
 ${review ? "<small>Submitted by " + esc(n.email) + "</small>" : ""}
 ${n.reason ? '<p class="danger">Reason: ' + esc(n.reason) + "</p>" : ""}
 <div class="row"><a class="button" target="_blank" rel="noopener" href="/api/files/${n.id}">${icon("file")} Open PDF</a>
 ${!review ? "" : n.email === user.email ? "<small>You cannot review your own file.</small>" : n.state === "Pending" ? `<button data-id="${n.id}" data-state="Approved" class="primary">Approve</button><button data-id="${n.id}" data-state="Rejected" class="danger">Reject</button>` : n.state === "Approved" ? `<button class="danger" data-id="${n.id}" data-state="Removed">Remove</button>` : ""}</div></article>`,
    )
    .join("");
}

function reviewReason(state, title) {
  if (state === "Approved") return Promise.resolve("");
  const decline = state === "Rejected";
  const dialog = document.createElement("dialog");
  dialog.className = "box";
  dialog.innerHTML = `<form><h2>${decline ? "Reject submission" : "Remove from library"}?</h2><p>${esc(title)}</p>${decline ? '<label for="reason">Reason shown to the student</label><textarea id="reason" rows="4" required maxlength="500" placeholder="What needs to change?" autofocus></textarea>' : "<p>Other students will lose access to this file.</p>"}<div class="row"><button type="button">Cancel</button><button class="danger">${decline ? "Confirm rejection" : "Confirm removal"}</button></div></form>`;
  document.body.append(dialog);
  return new Promise((resolve) => {
    dialog.onclose = () => {
      dialog.remove();
      resolve(null);
    };
    dialog.querySelector("button").onclick = () => dialog.close();
    dialog.querySelector("form").onsubmit = (e) => {
      e.preventDefault();
      const field = dialog.querySelector("textarea");
      if (field && !field.value.trim()) {
        field.value = "";
        field.reportValidity();
        return;
      }
      resolve(field?.value.trim() || "");
      dialog.close();
    };
    dialog.showModal();
  });
}
function queue(rows) {
  const states = ["Pending", "Approved", "Rejected", "Removed"];
  function draw() {
    main.innerHTML =
      heading(
        "Review files",
        "Review submissions and manage published materials.",
      ) +
      '<div class="chips">' +
      states
        .map(
          (s) =>
            `<button data-filter="${s}" class="${s === queueFilter ? "active" : ""}">${s} · ${rows.filter((n) => n.state === s).length}</button>`,
        )
        .join("") +
      "</div>" +
      (entries(
        rows.filter((n) => n.state === queueFilter),
        true,
      ) ||
        empty(
          "No " + queueFilter.toLowerCase() + " files",
          "Submissions with this status will appear here.",
        ));
    for (let b of main.querySelectorAll("[data-filter]"))
      b.onclick = () => {
        queueFilter = b.dataset.filter;
        draw();
      };
    for (let b of main.querySelectorAll("[data-state]"))
      b.onclick = async () => {
        const { id, state } = b.dataset;
        const reason = await reviewReason(
          state,
          b.closest("article").querySelector("h3").textContent,
        );
        if (reason === null) return;
        b.disabled = true;
        try {
          await api("review/" + id, { state, reason });
          notice("File " + state.toLowerCase() + ".");
          render();
        } catch (err) {
          notice(err.message);
          b.disabled = false;
        }
      };
  }
  draw();
}
$("#exit").onclick = async () => {
  try {
    await api("logout", {});
    location.replace("/");
  } catch (e) {
    notice(e.message);
  }
};
async function render() {
  const turn = ++version;
  const [page, code] = location.hash.slice(1).split("/");
  document.body.classList.toggle("guest", !user);
  nav.innerHTML = "";
  $("#exit").hidden = !user;
  if (!user) {
    if (page !== "register" && page !== "login")
      history.replaceState(null, "", "#login");
    auth(page === "register");
    return;
  }
  const reviewer = user.role === "reviewer";
  $("#exit").title = "Sign out " + user.email;
  $("#exit").ariaLabel = "Sign out";
  $("#exit").innerHTML = icon("exit") + "<span>Sign out</span>";
  const tabs = {
    courses: "Courses",
    upload: "Upload a file",
    mine: "My uploads",
    ...(reviewer ? { review: "Review" } : {}),
  };
  nav.innerHTML = Object.entries(tabs)
    .map(
      ([k, t]) =>
        `<a href="#${k}" class="${(page === "course" || !page ? "courses" : page) === k ? "active" : ""}">${t}</a>`,
    )
    .join("");
  window.scrollTo(0, 0);
  try {
    const all = await api("courses");
    if (turn !== version) return;
    courses = all;
    const c = courses.find((c) => c.code === code);
    if (page === "upload") return upload(c);
    if (page === "review" && reviewer) {
      const rows = await api("review");
      if (turn === version) queue(rows);
      return;
    }
    if (page === "mine") {
      const rows = await api("mine");
      if (turn === version)
        main.innerHTML =
          heading("My uploads", esc(user.email)) +
          (entries(rows) ||
            empty("No uploads yet", "Submit a PDF to track its review here."));
      return;
    }
    if (page === "course" && c) {
      const rows = await api("courses/" + c.code);
      if (turn === version) courseFiles(c, rows);
      return;
    }
    browse();
  } catch (e) {
    if (turn === version)
      main.innerHTML = empty("Could not load the library", esc(e.message));
  }
}
window.onhashchange = render;
api("me")
  .then((u) => (user = u))
  .catch(() => {})
  .finally(render);
