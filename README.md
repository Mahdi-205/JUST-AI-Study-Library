# JUST Study Library

**Graduation Project I · Jordan University of Science and Technology**

JUST Study Library is a local web application for sharing course materials. Students find courses, submit PDFs and track review decisions. Two designated reviewers moderate submissions. A file appears in the course library only after a reviewer other than its author approves it.

## Implemented features

| Feature | Implemented behavior | Source |
| --- | --- | --- |
| Student registration | The system accepts English letters followed by one to three digits and `@cit.just.edu.jo`. It checks password confirmation and rejects duplicate or reserved addresses. New student passwords must contain 8–128 characters and exclude Arabic script. GP1 checks the address format only. | [Registration form](public/app.js) · [Account rules](src/auth.ts) · [Request validation](src/server.ts) |
| Sign-in and sign-out | The server checks the password and selected role against the stored account. A session expires after eight hours. Signing out removes the session. | [Authentication](src/auth.ts) · [Session handling](src/server.ts) |
| Reviewer accounts | Local setup creates the two reserved accounts. Changing a reviewer’s password requires the current password and ends that reviewer’s existing sessions. | [Account setup](src/start.ts) · [Password changes](src/auth.ts) |
| Course discovery | Students browse course cards and search by full or partial course code or line number. When no code or line number matches a text query, the search checks course titles. Search ignores letter case and displays a message when no course matches. Each course lists approved files with counts and filters for All, Questions, Summary, Notes and Explanation. | [Course catalogue](data/courses.json) · [Search interface](public/app.js) · [CourseDirectory](src/library.ts) |
| PDF submission | Selecting a course fills in its name. The author supplies a title and selects Questions, Summary, Notes or Explanation. The server checks the course and validates the PDF structure, page count and 10 MB limit (10,000,000 bytes). Each submission starts as **Pending**. | [Upload form](public/app.js) · [Upload endpoint](src/server.ts) · [PdfPolicy and SharedNotes](src/library.ts) |
| My uploads | Authors can open their own submissions, check their status and read the reason for a rejection. Other students can open approved files only. | [Submission list](public/app.js) · [File access rules](src/library.ts) |
| Review and removal | Reviewers see the submitter’s email and filter submissions by status. They can approve or reject pending files and must provide a reason for rejection. Removing an approved file hides it from the course library while retaining its record and PDF. Reviewers cannot act on their own files. | [Review interface](public/app.js) · [Role checks](src/server.ts) · [Decision rules](src/library.ts) |
| Display preferences | The interface adapts to mobile and desktop screens. The browser saves the selected light or dark theme. | [Page structure](public/index.html) · [Styles](public/style.css) · [Theme control](public/app.js) |

## Supporting modules

| Module | Responsibility |
| --- | --- |
| [Windows launcher](START.cmd) and [application startup](src/start.ts) | Initialize the local SQLite database and start the Node.js application on the loopback interface. |
| [HTTP API](src/server.ts) | Express routes requests, checks session and role permissions, and uses Multer to receive PDF uploads. |
| [Application logic](src/library.ts) | CourseDirectory resolves catalogue entries, PdfPolicy uses pdf-lib to validate documents, and SharedNotes coordinates submissions, access and decisions. |
| [Database schema](data/schema.sql) and [LibraryStore](src/library.ts) | SQLite stores accounts and sessions in `users` and `sessions`. Startup synchronizes `courses` from the JSON catalogue by code. Each PDF in `notes` references a course and an author. Each decision adds a row to `reviews` in the same transaction as the status change. Migration preserves the last available decision for each previously reviewed file. |
| [Automated tests](tests/library.test.ts) | Tests use an isolated in-memory database to exercise registration, authentication, search, PDF validation, access restrictions, review decisions, password changes and sign-out. |
