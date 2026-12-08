PlacementManager — Campus Placement Eligibility & Shortlisting System
Frontend-only application for a 120-minute JavaScript team challenge involving three developers.

1. Project Overview
Parameter	Specification
Project	PlacementManager
Domain	Campus placement management
Team	3 developers
Duration	120 minutes, including PPT and demo
Stack	HTML5, CSS3, Bootstrap 5.3.3, Vanilla JavaScript ES6+
Architecture	Three interconnected webpages
Persistence	Browser localStorage
Theme	Light enterprise dashboard, matching the reference
User	Placement coordinator
No React, Angular, backend, database, authentication or unnecessary dependencies. Fetch API is not needed because all data is local.
2. Problem Statement
Automate the screening of students against company eligibility criteria, rank qualified students by weighted performance, allow the coordinator to shortlist them, and display department-wise eligibility statistics.

Mandatory features:
- Store student ID, name, department, CGPA, aptitude, coding and communication.
- Add students with proper validation and duplicate-ID prevention.
- Search by ID or name.
- Check all four eligibility conditions.
- Calculate performance scores and rank eligible students only.
- Display eligible and ineligible students separately, including failure reasons.
- Allow manual shortlisting of eligible students only.
- Display department-wise eligibility statistics.
- Persist student records and shortlist after refresh.
- Surprise change: maximum shortlist limit and re-ranking.
3. Folder Structure and Ownership
PlacementManager/
├── index.html             # Developer 1: Analytics dashboard
├── students.html          # Developer 2: Student management
├── shortlist.html         # Developer 3: Eligibility and shortlist
├── css/
│   ├── dashboard.css      # Developer 1: Shared CSS + dashboard
│   ├── students.css       # Developer 2
│   └── shortlist.css      # Developer 3
├── js/
│   ├── dashboard.js       # Developer 1: Shared data + business logic + dashboard
│   ├── students.js        # Developer 2
│   └── shortlist.js       # Developer 3
└── README.md
Developer	Branch	Responsibility
1	feature/dashboard	Shared CSS, navbar/footer, storage, eligibility, ranking, analytics
2	feature/students	Add form, validation, student table, search
3	feature/shortlist	Eligible/ineligible tables, shortlist actions, maximum limit, integration
Developer 1 publishes shared contracts and initial files early. Developers 2 and 3 must not redefine shared functions or edit Developer 1's files independently.
4. Architecture
Student Management (students.html)
  Add / validate / search students
            |
            v
     Shared localStorage
            |
            v
  Shared JavaScript business logic
  Eligibility -> Score -> Sort -> Rank
          /                  \
         v                    v
Dashboard (index.html)   Shortlist (shortlist.html)
Counts + ranked table    Eligible + ineligible tables
Department statistics    Manual selection + maximum limit
                              |
                              v
                      Persist shortlisted IDs
All pages read fresh data from the same storage. Never maintain separate copies of student data or persist calculated scores/ranks.
5. Shared UI Design System
5.1 Colors
CSS variable	Value	Usage
--primary	#2563EB	Primary buttons, links, active navigation
--primary-hover	#1D4ED8	Hover
--navbar	#0F172A	Navbar and footer
--background	#F8FAFC	Page background
--surface	#FFFFFF	Cards and tables
--text	#1F2937	Main text
--muted	#64748B	Subtitles and table headings
--border	#E2E8F0	Borders
--success	#15803D	Eligible / success
--success-bg	#DCFCE7	Eligible badges
--danger	#B91C1C	Ineligible / error
--danger-bg	#FEE2E2	Failure badges
--warning	#92400E	Shortlist limit warning
--warning-bg	#FEF3C7	Warning background
5.2 Typography and dimensions
Element	Standard
Font family	system-ui, -apple-system, "Segoe UI", sans-serif
Body	16px / 400 / line-height 1.5
Brand	22px / 700
Page title	28px / 700; mobile 24px
Section title	18px / 700
Table header	13px / 700, uppercase, muted
Table body	14px / 400
Statistic count	32px / 700
Labels / buttons / navigation	14px
Badges	12px / 600
Footer	13px
Max content width	1320px
Navbar / footer min-height	64px
Page/card padding	24px desktop, 16px mobile
Card radius	12px
Input / button radius	8px
Input / button min-height	44px
Table cell padding	12px
Component / section gap	16px / 24px
Badge radius	6px
5.3 Common CSS (Developer 1)
Place in css/dashboard.css. All pages import it before their page-specific stylesheet.
:root {
  --primary: #2563EB;
  --primary-hover: #1D4ED8;
  --navbar: #0F172A;
  --background: #F8FAFC;
  --surface: #FFFFFF;
  --text: #1F2937;
  --muted: #64748B;
  --border: #E2E8F0;
  --success: #15803D;
  --success-bg: #DCFCE7;
  --danger: #B91C1C;
  --danger-bg: #FEE2E2;
  --warning: #92400E;
  --warning-bg: #FEF3C7;
}
body {
  font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
  background: var(--background);
  color: var(--text);
  font-size: 16px;
  line-height: 1.5;
  min-height: 100vh;
  display: flex;
  flex-direction: column;
}
main { flex: 1; }
.app-container {
  width: 100%;
  max-width: 1320px;
  margin: 0 auto;
  padding: 24px;
}
.app-navbar, .app-footer {
  background: var(--navbar);
  color: white;
  min-height: 64px;
}
.app-footer {
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 13px;
  text-align: center;
}
.app-card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 12px;
  padding: 24px;
}
.page-title { font-size: 28px; font-weight: 700; }
.page-subtitle { color: var(--muted); font-size: 14px; }
.section-title { font-size: 18px; font-weight: 700; }
.stat-value { font-size: 32px; font-weight: 700; line-height: 1.2; }
.stat-label { color: var(--muted); font-size: 14px; }
.btn, .form-control, .form-select {
  min-height: 44px;
  border-radius: 8px;
  font-size: 14px;
}
.form-label { font-size: 14px; font-weight: 600; }
.btn-primary {
  --bs-btn-bg: var(--primary);
  --bs-btn-border-color: var(--primary);
  --bs-btn-hover-bg: var(--primary-hover);
  --bs-btn-hover-border-color: var(--primary-hover);
}
.table { font-size: 14px; margin-bottom: 0; }
.table th, .table td { padding: 12px; vertical-align: middle; }
.table th { color: var(--muted); font-size: 13px; text-transform: uppercase; }
.status-badge {
  display: inline-block;
  padding: 4px 8px;
  border-radius: 6px;
  font-size: 12px;
  font-weight: 600;
  margin: 2px;
}
.badge-eligible { background: var(--success-bg); color: var(--success); }
.badge-ineligible { background: var(--danger-bg); color: var(--danger); }
.badge-warning { background: var(--warning-bg); color: var(--warning); }
@media (max-width: 767px) {
  .app-container, .app-card { padding: 16px; }
  .page-title { font-size: 24px; }
}
Page-specific styles must be scoped: .dashboard-page, .students-page, .shortlist-page. Do not override global variables, fonts or common component styles.
6. Shared HTML Template
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>PlacementManager | Page Name</title>
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/css/bootstrap.min.css">
  <link rel="stylesheet" href="css/dashboard.css?v=1">
  <!-- Page-specific CSS goes here, if required -->
</head>
<body class="PAGE-page" data-page="PAGE">
  <div id="app-navbar"></div>
  <main class="app-container">
    <h1 class="page-title">Page Title</h1>
    <p class="page-subtitle">Page Description</p>
    <div id="pageMessage" role="status" aria-live="polite"></div>
    <!-- Page content -->
  </main>
  <div id="app-footer"></div>
  <script src="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/js/bootstrap.bundle.min.js"></script>
  <script src="js/dashboard.js?v=1"></script>
  <!-- Page-specific JS goes here, if required -->
</body>
</html>
Page	Body class	data-page	CSS after Bootstrap	JS after Bootstrap
index.html	dashboard-page	dashboard	dashboard.css	dashboard.js
students.html	students-page	students	dashboard.css, students.css	dashboard.js, students.js
shortlist.html	shortlist-page	shortlist	dashboard.css, shortlist.css	dashboard.js, shortlist.js
Use classic scripts, not type="module", so shared function declarations are available to all pages. Scripts load after DOM elements. Page-specific initialization must be guarded by document.body.dataset.page.
7. Common Navbar, Footer and Messages
Developer 1 implements renderCommonUI() in dashboard.js.
Navbar item	Relative destination
PlacementManager (brand)	index.html
Dashboard	index.html
Students	students.html
Shortlist	shortlist.html
Use Bootstrap navbar navbar-expand-md navbar-dark app-navbar and collapse ID appNavMenu. Highlight current link with active and aria-current="page".

Footer text: PlacementManager | Campus Placement Eligibility System

Shared messages: showMessage(message, type) with type success, danger, warning or info. Render a Bootstrap alert in pageMessage using textContent, not user-input HTML.
8. Shared Data Contract — DO NOT CHANGE
localStorage key	JSON value	Default
placementmanager_students	Array of student objects	Six sample students on first run
placementmanager_shortlisted	Array of student ID strings	[]
placementmanager_shortlist_limit	Integer or null	null (unlimited initially)
Student record (exact property names and types):
{
  id: "101",
  name: "Rahul",
  department: "CSE",
  cgpa: 8.5,
  aptitude: 80,
  coding: 90,
  communication: 75
}
- IDs are strings, unique, trimmed and numeric digits only. Leading zeros remain significant.
- Departments are uppercase strings. Sample departments: CSE, ECE, CSM, IT. Allow other departments via an input and normalize to uppercase.
- CGPA and all scores are numbers, not strings.
- Never store eligible, score, rank or reasons in student records; calculate them from current data.
- Shortlist stores IDs only, not full student records.
- All pages must run on the same origin (protocol, hostname and port).
8.1 Sample data — exact reference input
const SAMPLE_STUDENTS = [
  { id: "101", name: "Rahul", department: "CSE", cgpa: 8.5, aptitude: 80, coding: 90, communication: 75 },
  { id: "102", name: "Priya", department: "ECE", cgpa: 7.2, aptitude: 70, coding: 65, communication: 80 },
  { id: "103", name: "Arjun", department: "CSM", cgpa: 6.8, aptitude: 85, coding: 90, communication: 85 },
  { id: "104", name: "Sneha", department: "CSE", cgpa: 9.1, aptitude: 90, coding: 95, communication: 90 },
  { id: "105", name: "Kiran", department: "IT", cgpa: 7.5, aptitude: 55, coding: 80, communication: 70 },
  { id: "106", name: "Meena", department: "ECE", cgpa: 7.8, aptitude: 75, coding: 60, communication: 65 }
];
Seed only if localStorage.getItem("placementmanager_students") === null. Never reseed on every load or when the array is empty.
9. Shared Eligibility and Ranking Logic (Developer 1)
9.1 Company criteria
Parameter	Minimum (inclusive)	Failure reason
CGPA	7.0	CGPA below 7.0
Aptitude	60	Aptitude below 60
Coding	50	Coding below 50
Communication	50	Communication below 50
All four conditions must pass. Do not calculate or display a performance score for ineligible students. Show every failed condition, not only the first.

Score = Aptitude × 0.30 + Coding × 0.40 + Communication × 0.30

CGPA is an eligibility condition, not part of the weighted score.
9.2 Function contracts and reference implementation
Put the following shared functions in js/dashboard.js. Include SAMPLE_STUDENTS from section 8.1 above them.
const CRITERIA = Object.freeze({
  cgpa: 7.0, aptitude: 60, coding: 50, communication: 50
});
const KEYS = Object.freeze({
  students: "placementmanager_students",
  shortlisted: "placementmanager_shortlisted",
  limit: "placementmanager_shortlist_limit"
});

function initStorage() {
  if (localStorage.getItem(KEYS.students) === null)
    saveStudents(SAMPLE_STUDENTS);
  if (localStorage.getItem(KEYS.shortlisted) === null)
    saveShortlistedIds([]);
  if (localStorage.getItem(KEYS.limit) === null)
    localStorage.setItem(KEYS.limit, "null");
}
function getStudents() {
  return JSON.parse(localStorage.getItem(KEYS.students) || "[]");
}
function saveStudents(students) {
  localStorage.setItem(KEYS.students, JSON.stringify(students));
}
function getShortlistedIds() {
  return JSON.parse(localStorage.getItem(KEYS.shortlisted) || "[]");
}
function saveShortlistedIds(ids) {
  localStorage.setItem(KEYS.shortlisted, JSON.stringify(ids));
}
function getShortlistLimit() {
  return JSON.parse(localStorage.getItem(KEYS.limit) || "null");
}
function getEligibility(student) {
  const reasons = [];
  if (student.cgpa < CRITERIA.cgpa) reasons.push("CGPA below 7.0");
  if (student.aptitude < CRITERIA.aptitude) reasons.push("Aptitude below 60");
  if (student.coding < CRITERIA.coding) reasons.push("Coding below 50");
  if (student.communication < CRITERIA.communication)
    reasons.push("Communication below 50");
  return { eligible: reasons.length === 0, reasons };
}
function calculateScore(student) {
  if (!getEligibility(student).eligible) return null;
  return (student.aptitude * 30 + student.coding * 40 +
          student.communication * 30) / 100;
}
function getRankedStudents(students = getStudents()) {
  return students
    .filter(s => getEligibility(s).eligible)
    .map(s => ({ ...s, score: calculateScore(s) }))
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
    .map((s, index) => ({ ...s, rank: index + 1 }));
}
function getIneligibleStudents(students = getStudents()) {
  return students
    .filter(s => !getEligibility(s).eligible)
    .map(s => ({ ...s, reasons: getEligibility(s).reasons }));
}
function getDepartmentStats(students = getStudents()) {
  const stats = students.reduce((acc, s) => {
    if (!acc.has(s.department))
      acc.set(s.department, { department: s.department, eligible: 0, ineligible: 0 });
    const row = acc.get(s.department);
    if (getEligibility(s).eligible) row.eligible++;
    else row.ineligible++;
    return acc;
  }, new Map());
  return Array.from(stats.values());
}
function searchStudents(students, query) {
  const q = query.trim().toLowerCase();
  return students.filter(s => s.id.toLowerCase().includes(q) ||
    s.name.toLowerCase().includes(q));
}
Ranking is descending by score. Tie-break: ID ascending lexicographically (deterministic). The problem does not specify ties; this is the team's agreed convention. Display score with score.toFixed(2) but do not sort formatted strings.
9.3 Shared shortlist functions
Developer 1 implements these shared functions; Developer 3 calls them. This keeps the eligibility guard in business logic rather than only disabling a button.
function getRankedShortlist() {
  const ids = new Set(getShortlistedIds());
  return getRankedStudents()
    .filter(s => ids.has(s.id))
    .map((s, index) => ({ ...s, shortlistRank: index + 1 }));
}
function reconcileShortlist() {
  const limit = getShortlistLimit();
  const ranked = getRankedShortlist();
  const retained = limit === null ? ranked : ranked.slice(0, limit);
  saveShortlistedIds(retained.map(s => s.id));
}
function toggleShortlist(id) {
  const ids = getShortlistedIds();
  if (ids.includes(id)) {
    saveShortlistedIds(ids.filter(x => x !== id));
    return { ok: true, message: "Student removed from shortlist." };
  }
  const student = getStudents().find(s => s.id === id);
  if (!student || !getEligibility(student).eligible)
    return { ok: false, message: "Only eligible students can be shortlisted." };
  const limit = getShortlistLimit();
  if (limit !== null && ids.length >= limit)
    return { ok: false, message: "Maximum shortlist limit reached." };
  saveShortlistedIds([...ids, id]);
  return { ok: true, message: "Student shortlisted successfully." };
}
function setShortlistLimit(limit) {
  if (limit !== null && (!Number.isSafeInteger(limit) || limit < 1))
    return { ok: false, message: "Enter a positive whole number." };
  localStorage.setItem(KEYS.limit, JSON.stringify(limit));
  reconcileShortlist();
  return { ok: true, message: "Shortlist limit updated and students re-ranked." };
}
Run initStorage() and reconcileShortlist() during shared startup, before page rendering. Handle storage exceptions in startup and event handlers with try/catch, show a meaningful error and do not report a failed save as successful. If stored data cannot be read, do not silently overwrite it.
10. Developer 1 — Placement Analytics Dashboard
Page: index.html
Title: Placement Analytics Dashboard

Reference layout (desktop):
+--------------------------------------------------------------+
| PlacementManager             Dashboard | Students | Shortlist         |
+--------------------------------------------------------------+
| Placement Analytics Dashboard        [Manage Students]       |
| Company Criteria: CGPA >=7 | Apt >=60 | Code >=50 | Comm >=50 |
| +------------------+ +------------------+ +----------------+ |
| | 6                | | 4                | | 2              | |
| | Total Students   | | Eligible         | | Not Eligible   | |
| +------------------+ +------------------+ +----------------+ |
| ELIGIBLE STUDENTS — RANKED                                   |
| Rank          Name                             Score        |
| 1             Sneha                            92.00        |
| 2             Rahul                            82.50        |
| 3             Priya                            71.00        |
| 4             Meena                            66.00        |
| +----------------------------+ +---------------------------+ |
| NOT ELIGIBLE STUDENTS         | DEPARTMENT-WISE ELIGIBILITY  |
| Arjun  [CGPA below 7.0]       | Dept     Eligible   Not Elig |
| Kiran  [Aptitude below 60]    | CSE      2          0        |
|                              | ECE      2          0        |
|                              | CSM      0          1        |
|                              | IT       0          1        |
| +----------------------------+ +---------------------------+ |
|                    [Manage Shortlist]                        |
+--------------------------------------------------------------+
10.1 Exact DOM IDs
Component	ID	Content
Total count	totalStudents	All student count
Eligible count	eligibleCount	Eligible student count
Ineligible count	ineligibleCount	Ineligible student count
Ranked table tbody	rankedTableBody	Rank, Name, Score
Ineligible table tbody	ineligibleTableBody	Name, Reason(s)
Department table tbody	departmentTableBody	Department, Eligible, Not Eligible
10.2 Bootstrap components
- Statistic cards: row g-3 with three col-12 col-md-4 children, each containing app-card h-100.
- Ranked table: full width with table-responsive, table table-hover.
- Bottom tables: row g-3 with two col-12 col-lg-6 children.
- Ineligible reasons: status-badge badge-ineligible.
- Keep all dashboard statistics global, independent of search queries on other pages.
Example count card:
<div class="col-12 col-md-4">
  <div class="app-card h-100">
    <div id="totalStudents" class="stat-value">0</div>
    <div class="stat-label">Total Students</div>
  </div>
</div>
10.3 renderDashboard()
1. Read getStudents() once.
2. Compute ranked, ineligible and department arrays using shared functions.
3. Set three counts using textContent.
4. Clear each tbody before rendering.
5. Append rows with createElement and textContent.
6. Display an empty-state row with correct colSpan if an array is empty.
Expected counts: 6 = 4 + 2.
11. Developer 2 — Student Management
Page: students.html
Title: Student Management
+--------------------------------------------------------------+
| PlacementManager             Dashboard | Students | Shortlist         |
+--------------------------------------------------------------+
| Student Management                                           |
| ADD STUDENT                                                  |
| Student ID [       ]        Name          [               ]  |
| Department [       ]        CGPA          [               ]  |
| Aptitude   [       ]        Coding        [               ]  |
| Communication [    ]                                         |
| [Add Student] [Reset]                                        |
| ALL STUDENTS                       [Search by ID or name]    |
| ID | Name | Dept | CGPA | Aptitude | Coding | Comm | Status   |
+--------------------------------------------------------------+
11.1 Exact DOM IDs and validation
Component	ID	Type / validation
Form	studentForm	Bootstrap form
Student ID	studentId	text, required, digits only, unique
Student name	studentName	text, required, trimmed nonempty
Department	department	text, required, uppercase after trim
CGPA	cgpa	number, required, min=0, max=10, step=any
Aptitude	aptitude	number, required, min=0, max=100, step=1
Coding	coding	number, required, min=0, max=100, step=1
Communication	communication	number, required, min=0, max=100, step=1
Submit	addStudentBtn	type=submit, btn btn-primary
Reset	resetStudentBtn	type=reset, btn btn-outline-secondary
Search	studentSearch	type=search, placeholder="Search by ID or name"
Student table tbody	studentTableBody	Eight columns as shown above
Scores are integer marks; CGPA permits decimals. This is a chosen input convention because the reference uses whole-number marks. Zero is a valid mark, not an empty value.

Use row g-3 with col-12 col-md-6 for form controls. Form container: app-card with max-width 960px. Search above the table; table full width.
11.2 Shared validation expectations
Keep native HTML required, min, max and step attributes. Also validate in JS before saving. Never convert an empty numeric field to zero accidentally.
function readStudentForm() {
  const value = id => document.getElementById(id).value.trim();
  const numericIds = ["cgpa", "aptitude", "coding", "communication"];
  if (numericIds.some(id => value(id) === ""))
    throw new Error("All marks and CGPA are required.");
  return {
    id: value("studentId"),
    name: value("studentName"),
    department: value("department").toUpperCase(),
    cgpa: Number(value("cgpa")),
    aptitude: Number(value("aptitude")),
    coding: Number(value("coding")),
    communication: Number(value("communication"))
  };
}
function validateStudent(s, students) {
  if (!/^\d+$/.test(s.id)) return "Student ID must contain only digits.";
  if (students.some(x => x.id === s.id)) return "Student ID already exists.";
  if (!s.name || !s.department) return "Name and department are required.";
  if (!Number.isFinite(s.cgpa) || s.cgpa < 0 || s.cgpa > 10)
    return "CGPA must be between 0 and 10.";
  for (const key of ["aptitude", "coding", "communication"]) {
    if (!Number.isInteger(s[key]) || s[key] < 0 || s[key] > 100)
      return `${key} must be a whole number between 0 and 100.`;
  }
  return "";
}
11.3 Form and search workflow
- Listen to studentForm submit; call event.preventDefault().
- Read the form, retrieve fresh students and validate the record.
- If invalid, display error and do not save or reset the form.
- If valid, append student, call saveStudents(students) and reset the form.
- Clear search after adding so the new record is visible, then call renderStudents().
- Display success message only after successful persistence.
- Listen to studentSearch input and call renderStudents().
- renderStudents() uses searchStudents(getStudents(), query) and getEligibility(s) for status.
- Status badge: Eligible (green) or Not Eligible (red).
- No edit/delete required for this challenge; skip extra CRUD.
12. Developer 3 — Eligibility & Shortlisting
Page: shortlist.html
Title: Eligibility & Shortlisting
+--------------------------------------------------------------+
| PlacementManager             Dashboard | Students | Shortlist         |
+--------------------------------------------------------------+
| Eligibility & Shortlisting                                   |
| [Search by ID or name]     Maximum shortlist [  3 ] [Apply]  |
| Shortlisted: 2 / 3                                           |
| ELIGIBLE STUDENTS — RANKED                                   |
| Rank | ID | Name | Dept | Score | Action                     |
| 1    |104 |Sneha | CSE  | 92.00 | [Remove]                   |
| 2    |101 |Rahul | CSE  | 82.50 | [Shortlist]                |
| 3    |102 |Priya | ECE  | 71.00 | [Remove]                   |
| 4    |106 |Meena | ECE  | 66.00 | [Shortlist]                |
| NOT ELIGIBLE STUDENTS                                        |
| ID | Name | Dept | Reason(s)                                 |
| SHORTLISTED STUDENTS                                         |
| Shortlist Rank | ID | Name | Dept | Score | Action           |
+--------------------------------------------------------------+
The above is an illustrative selected state; initial shortlist is empty and limit is unlimited until configured.
12.1 Exact DOM IDs
Component	ID	Behavior
Search	shortlistSearch	Search by ID or name
Limit form	shortlistLimitForm	Submit maximum limit
Maximum limit input	shortlistLimit	number, min=1, step=1; blank = unlimited
Apply limit button	applyLimitBtn	type=submit
Shortlist counter	shortlistCount	e.g. 2 / 3 or 0 / Unlimited
Eligible table tbody	eligibleTableBody	Rank, ID, Name, Dept, Score, Action
Ineligible table tbody	rejectedTableBody	ID, Name, Dept, Reason(s)
Shortlisted table tbody	shortlistedTableBody	Shortlist Rank, ID, Name, Dept, Score, Action
12.2 Action button contract
Create buttons using DOM methods:
const button = document.createElement("button");
button.type = "button";
button.dataset.id = student.id;
button.dataset.action = "toggle-shortlist";
button.className = selected ? "btn btn-outline-danger" : "btn btn-primary";
button.textContent = selected ? "Remove" : "Shortlist";
Selected means getShortlistedIds().includes(student.id).

Use event delegation on both eligible and shortlisted table bodies. Attach listeners once, not inside the render function.
function handleShortlistAction(event) {
  const button = event.target.closest('button[data-action="toggle-shortlist"]');
  if (!button) return;
  try {
    const result = toggleShortlist(button.dataset.id);
    renderShortlist();
    showMessage(result.message, result.ok ? "success" : "warning");
  } catch (error) {
    showMessage(error.message, "danger");
  }
}
Ineligible table has no shortlist action. At maximum capacity, optionally disable add buttons for unselected students, but removal must remain available. The shared function must reject invalid or over-limit actions regardless of UI.
12.3 renderShortlist()
- Get ranked eligible students, ineligible students, shortlisted IDs and limit.
- Search eligible and ineligible lists using the shared search function.
- Apply search after ranking so global rank never changes when searching.
- Render eligible table and ineligible table.
- Render all selected students using getRankedShortlist(); this table is not affected by search.
- Display count as selected / limit or selected / Unlimited.
- Update button states and show empty-state rows.
12.4 Surprise change — maximum shortlist limit and re-ranking
Implement after core features work; the ID and storage contract is reserved from the start.
1. Read input on shortlistLimitForm submission and prevent default.
2. Blank input means null (unlimited); otherwise convert to Number.
3. Reject zero, negative, fractional or invalid values.
4. Call setShortlistLimit(limit) and re-render.
5. Do not permit new selections when at capacity.
6. If the limit is reduced below the selected count, retain the highest scoring already selected students and remove the remainder. Inform the user that this can happen before applying the limit.
7. Re-rank the remaining shortlist from 1 to N; global eligible ranking stays unchanged.
8. Persist the limit and selection after refresh.
Example: If all four eligible sample students are selected and limit becomes 2, retain Sneha and Rahul. Priya and Meena remain eligible but are no longer shortlisted.

The reference specifies a maximum and re-ranking, but not whether selection should be automatic. This implementation preserves manual coordinator selection and only trims existing selections when the limit is reduced. It does not automatically select unselected students.
13. Cross-Page Integration and Safe Rendering
Source	Action	Destination
Dashboard	Manage Students	students.html
Dashboard	Manage Shortlist	shortlist.html
Students	View Eligibility	shortlist.html
Shortlist	Dashboard	index.html
Any page	Navbar	Relevant relative path
Common helpers belong to dashboard.js. Other JS files call them directly. Do not repeat sample data in other files.

Safe DOM row example:
function appendTextRow(tbody, values) {
  const row = document.createElement("tr");
  values.forEach(value => {
    const cell = document.createElement("td");
    cell.textContent = String(value);
    row.appendChild(cell);
  });
  tbody.appendChild(row);
  return row;
}
Developer 1 owns this helper if used across pages. For badges and action buttons append elements separately. Use tbody.replaceChildren() before rendering. Never interpolate user names into innerHTML.

Shared startup order:
Load Bootstrap -> load dashboard.js -> initialize storage
-> reconcile shortlist -> render navbar/footer
-> renderDashboard() only on dashboard page
-> load page-specific JS -> bind handlers -> render page
Each page's initialization and refresh handlers must catch errors and display messages. If startup fails, prevent further writes until the problem is resolved.
14. Data Synchronization and Cache Rules
Each page reads current storage on rendering; do not keep a permanent cached array.

For each page, register the corresponding render function for pageshow and storage events. For same-page writes, call render directly because storage does not fire in the writing document.
// Dashboard example, inside its page guard:
window.addEventListener("pageshow", renderDashboard);
window.addEventListener("storage", renderDashboard);
- Use guarded render functions with error handling.
- Do not write to storage from storage-event rendering handlers.
- Restore shortlist limit input from storage on initial page load and external limit changes.
- Use the same Live Server origin for all three pages.
- LocalStorage is per browser and does not synchronize across team members' devices.
- Never use localStorage.clear() automatically.
- Use Ctrl+Shift+R if cached assets appear stale.
- If needed, update ?v=1 to ?v=2 consistently in every HTML file after integration.
15. Responsive Design
Screen	Expected layout
375px mobile	Single-column cards, collapsed navbar, stacked form fields, scrolling tables
768px tablet	Three dashboard count cards; bottom tables stacked; two-column form
1200px desktop	Three count cards; bottom tables side by side; full-width ranked table
Use Bootstrap responsive grid, table-responsive, flex-wrap for toolbar actions. No fixed-width tables that overflow the whole page. All controls should be keyboard accessible and have visible labels.
16. GitHub Workflow — Main Repository + Two Forks
Developer 1 owns the central repository. Developers 2 and 3 fork it. Publish README and shared starter files to central main before branching.
Developer 1 (central repository)
git clone CENTRAL_REPO_URL
cd PlacementManager
git switch -c feature/dashboard
# implement assigned files
git add index.html css/dashboard.css js/dashboard.js
git commit -m "feat: implement dashboard and shared logic"
git push -u origin feature/dashboard
Create PR from feature/dashboard to central main. Merge shared implementation early so other developers can test real functions.
Developer 2 and Developer 3 (each uses their own fork)
git clone YOUR_FORK_URL
cd PlacementManager
git remote add upstream CENTRAL_REPO_URL
git fetch upstream
git switch main
git merge upstream/main
git switch -c feature/students
# Developer 3 uses feature/shortlist instead
Work only on assigned files. Commit and push to own fork:
# Developer 2
git add students.html css/students.css js/students.js
git commit -m "feat: implement student management"
git push -u origin feature/students
# Developer 3
git add shortlist.html css/shortlist.css js/shortlist.js
git commit -m "feat: implement shortlisting"
git push -u origin feature/shortlist
Before opening PR, while on own feature branch:
git fetch upstream
git merge upstream/main
git push
Open pull request with base = central repository/main, compare = your fork/feature branch. Merge order: dashboard -> students -> shortlist. Coordinate any shared-file change with Developer 1.

After merge, central owner updates local main:
git switch main
git pull origin main
Fork contributors update local and fork main:
git switch main
git fetch upstream
git merge upstream/main
git push origin main
Never force-push central main. Do not accidentally create PRs with your fork as the base repository.
17. Exact 120-Minute Execution Plan
Time	Developer 1	Developer 2	Developer 3
0–10	Understand reference, criteria, expected outputs	Understand validation	Understand shortlist rules
10–25	Finalize shared CSS, schema, starter files	Form/table skeleton	Shortlist/table skeleton, Git setup
25–40	Shared functions + sample data	Form validation and save	Render eligible/ineligible tables
40–55	Navbar, footer, dashboard cards	Search and student rendering	Manual shortlist actions
55–70	Ranked/ineligible tables, reduce stats	Responsive UI and messages	Selected table and persistence
70–85	Shared logic checks, merge dashboard	Push/merge student PR	Push/merge shortlist PR, integrate
85–100	Verify expected scores/counts	Edge cases and responsive checks	End-to-end tests
100–105	PPT preparation	PPT preparation	Prepare demo
105–110	PPT + shared limit support if needed	Capture screenshots	Implement/verify surprise change
110–120	Explain dashboard logic	Explain validation	Demonstrate shortlist limit and submit
Reference schedule: 0–10 understand, 10–25 plan/UI, 25–85 develop, 85–100 test, 100–110 PPT, 110–120 submit/demo. Surprise change occurs during the last 15 minutes. Reserve the contracts early and make the core application work without a limit first.

No new optional features after minute 85. Every developer must understand the complete eligibility and ranking logic because a random member may be asked to explain it.
18. Expected Output — Reference Verification
Analytics
Total	Eligible	Not eligible
6	4	2
Eligible ranking
Rank	ID	Name	Score calculation	Score
1	104	Sneha	27 + 38 + 27	92.00
2	101	Rahul	24 + 36 + 22.5	82.50
3	102	Priya	21 + 26 + 24	71.00
4	106	Meena	22.5 + 24 + 19.5	66.00
Ineligible students
ID	Name	Reason
103	Arjun	CGPA below 7.0
105	Kiran	Aptitude below 60
Department analytics
Department	Eligible	Not eligible
CSE	2	0
ECE	2	0
CSM	0	1
IT	0	1
All four scores and the counts match the supplied expected output.
19. Testing Checklist
Test	Expected result
First launch	Six sample records
Refresh	No duplicate sample records
Search 104 or sneha	Sneha displayed
Search unknown name	Empty-state message
Search eligible table for Rahul	Rank stays 2
Add ID 101 again	Duplicate error; no new record
Blank numeric field	Validation error
CGPA 10.1 or -1	Validation error
Coding 101 or -1	Validation error
CGPA 7, aptitude 60, coding 50, communication 50	Eligible; score 53.00
CGPA 6.99 with other passing marks	Ineligible
All marks 0 and CGPA 0	Valid record, ineligible with four reasons
Aptitude 59 or coding 49 or communication 49	Ineligible
Shortlist Arjun via toggleShortlist("103")	Rejected
Select Sneha twice using toggle	First adds, second removes
Limit 2 and two selected	Third add rejected
Lower limit from 4 selected to 2	Highest two selected retained, re-ranked
Limit 0, -1 or 1.5	Rejected
Blank limit	Unlimited
Navigate away and back	Current data shown
Refresh after selection	Selected IDs and limit retained
Add a new valid department	Department stats include it
Identical performance scores	Deterministic ID tie-break
Enter HTML in name	Rendered as text, not executed
375 / 768 / 1200 px	Responsive without full-page overflow
Final integration checks:
- [ ] All three pages use same Bootstrap version and design tokens.
- [ ] Navbar/footer identical; relative navigation works.
- [ ] All exact IDs and storage keys match this README.
- [ ] Dashboard output matches supplied reference.
- [ ] Student form handles invalid values and duplicate IDs.
- [ ] Search does not change global rank or dashboard totals.
- [ ] All failure reasons displayed for ineligible students.
- [ ] Ineligible students cannot be shortlisted even by direct function call.
- [ ] Maximum limit and shortlist re-ranking demonstrated.
- [ ] No JavaScript console errors.
- [ ] Refresh preserves data, shortlist and limit.
- [ ] All PRs merged into central main.
- [ ] Eight-slide PPT and demo ready.
20. PPT — Exactly Eight Slides
Slide	Content	Owner
1	PlacementManager title, team member names	Developer 1
2	Problem and real-world placement use	Developer 1
3	Technologies and JS concepts: DOM, filter, map, sort, reduce, localStorage	Developer 1
4	Workflow and architecture diagram	Developer 2
5	Important JS logic: criteria, score, ranking, validation, shortlist	Developer 2
6	Actual screenshots of integrated application	Developer 2
7	Live demo with reference sample input and limit	Developer 3
8	Actual challenges, solutions, future work	Developer 3
Use actual screenshots and challenges after implementation, not fabricated results.
21. Evaluation Priorities (100 Marks)
Category	Marks
Problem understanding	10
UI	10
JavaScript logic	25
Working features	20
Validation and edge cases	10
PPT and explanation	10
Demo and teamwork	15
Total	100
Focus on logic, functionality and validation before decoration.
22. Run and Demo
1. Open the merged repository folder in VS Code.
2. Start Live Server from index.html.
3. Confirm Bootstrap loads; internet connection is required for the specified CDN.
4. Show six sample students and reference dashboard results.
5. Search a student and demonstrate duplicate-ID validation.
6. Add a valid student, then show updated analytics.
7. Show ineligibility reasons and demonstrate manual shortlisting.
8. Set shortlist limit, demonstrate rejection at capacity, reduce limit and show re-ranking.
9. Refresh to prove persistence.
Do not add login, recruiter portals, backend, database, charts, export, file upload, animations or other unrelated features during the challenge.
23. Implementation Decisions
The supplied problem does not prescribe an application name, page split, theme tokens, exact HTML IDs, tie-break policy, ID input format, integer mark validation or behavior when reducing a shortlist limit. This README makes explicit team conventions for those items. The eligibility thresholds, weights, sample data, expected output, challenge schedule and evaluation marks come from the supplied screenshots.

This is a development specification with shared implementation snippets, not a completed or browser-tested application. Developers must implement the page renderers, markup, event binding, shared UI and error handling, then test together.