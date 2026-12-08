/* PlacementManager shared data, business logic, common UI and dashboard renderer.
   Developers 2 and 3: use these shared contracts; do not redefine them. */

"use strict";

const SAMPLE_STUDENTS = [
  { id: "101", name: "Rahul", department: "CSE", cgpa: 8.5, aptitude: 80, coding: 90, communication: 75 },
  { id: "102", name: "Priya", department: "ECE", cgpa: 7.2, aptitude: 70, coding: 65, communication: 80 },
  { id: "103", name: "Arjun", department: "CSM", cgpa: 6.8, aptitude: 85, coding: 90, communication: 85 },
  { id: "104", name: "Sneha", department: "CSE", cgpa: 9.1, aptitude: 90, coding: 95, communication: 90 },
  { id: "105", name: "Kiran", department: "IT", cgpa: 7.5, aptitude: 55, coding: 80, communication: 70 },
  { id: "106", name: "Meena", department: "ECE", cgpa: 7.8, aptitude: 75, coding: 60, communication: 65 }
];

const CRITERIA = Object.freeze({
  cgpa: 7.0,
  aptitude: 60,
  coding: 50,
  communication: 50
});

const KEYS = Object.freeze({
  students: "placementmanager_students",
  shortlisted: "placementmanager_shortlisted",
  limit: "placementmanager_shortlist_limit"
});

let storageReady = false;
let storageStartupError = null;

function readJSON(key, fallback) {
  const raw = localStorage.getItem(key);
  return raw === null ? fallback : JSON.parse(raw);
}

function initStorage() {
  // Seed only when the key does not exist. Never overwrite existing or empty data.
  if (localStorage.getItem(KEYS.students) === null) saveStudents(SAMPLE_STUDENTS);
  if (localStorage.getItem(KEYS.shortlisted) === null) saveShortlistedIds([]);
  if (localStorage.getItem(KEYS.limit) === null) localStorage.setItem(KEYS.limit, "null");

  // Validate existing values before allowing application writes.
  const students = getStudents();
  const ids = getShortlistedIds();
  const limit = getShortlistLimit();
  if (!Array.isArray(students) || !Array.isArray(ids)) {
    throw new Error("Stored placement data is invalid. Existing data was not overwritten.");
  }
  if (limit !== null && (!Number.isSafeInteger(limit) || limit < 1)) {
    throw new Error("Stored shortlist limit is invalid. Existing data was not overwritten.");
  }
  storageReady = true;
}

function ensureStorageReady() {
  if (!storageReady) throw new Error(storageStartupError || "Placement storage is unavailable. Please reload the page.");
}

function getStudents() {
  const students = readJSON(KEYS.students, []);
  if (!Array.isArray(students)) throw new Error("Student storage is not a valid list.");
  return students;
}

function saveStudents(students) {
  if (!Array.isArray(students)) throw new Error("Students must be saved as an array.");
  localStorage.setItem(KEYS.students, JSON.stringify(students));
}

function getShortlistedIds() {
  const ids = readJSON(KEYS.shortlisted, []);
  if (!Array.isArray(ids)) throw new Error("Shortlist storage is not a valid list.");
  return ids;
}

function saveShortlistedIds(ids) {
  if (!Array.isArray(ids)) throw new Error("Shortlisted IDs must be saved as an array.");
  localStorage.setItem(KEYS.shortlisted, JSON.stringify(ids));
}

function getShortlistLimit() {
  return readJSON(KEYS.limit, null);
}

function parseMetric(value) {
  if (value === null || value === undefined || value === "") return NaN;
  const numericValue = Number(value);
  return Number.isFinite(numericValue) ? numericValue : NaN;
}

function getEligibility(student) {
  if (!student || typeof student !== "object") {
    return { eligible: false, reasons: ["Invalid student record"] };
  }

  const reasons = [];
  const cgpa = parseMetric(student.cgpa);
  const aptitude = parseMetric(student.aptitude);
  const coding = parseMetric(student.coding);
  const communication = parseMetric(student.communication);

  if (!Number.isFinite(cgpa) || cgpa < CRITERIA.cgpa) reasons.push(`CGPA below ${CRITERIA.cgpa.toFixed(1)}`);
  if (!Number.isFinite(aptitude) || aptitude < CRITERIA.aptitude) reasons.push(`Aptitude below ${CRITERIA.aptitude}`);
  if (!Number.isFinite(coding) || coding < CRITERIA.coding) reasons.push(`Coding below ${CRITERIA.coding}`);
  if (!Number.isFinite(communication) || communication < CRITERIA.communication) reasons.push(`Communication below ${CRITERIA.communication}`);
  return { eligible: reasons.length === 0, reasons };
}

function calculateScore(student) {
  if (!getEligibility(student).eligible) return null;
  return (parseMetric(student.aptitude) * 30 +
          parseMetric(student.coding) * 40 +
          parseMetric(student.communication) * 30) / 100;
}

function getRankedStudents(students = getStudents()) {
  if (!Array.isArray(students)) return [];
  return students
    .filter(student => getEligibility(student).eligible)
    .map(student => ({ ...student, score: calculateScore(student) }))
    .sort((a, b) => b.score - a.score || String(a.id ?? "").localeCompare(String(b.id ?? "")))
    .map((student, index) => ({ ...student, rank: index + 1 }));
}

function getIneligibleStudents(students = getStudents()) {
  if (!Array.isArray(students)) return [];
  return students.reduce((result, student) => {
    const eligibility = getEligibility(student);
    if (!eligibility.eligible) {
      result.push({ ...(student && typeof student === "object" ? student : {}), reasons: eligibility.reasons });
    }
    return result;
  }, []);
}

function getDepartmentStats(students = getStudents()) {
  if (!Array.isArray(students)) return [];
  const stats = students.reduce((accumulator, student) => {
    const department = String(student?.department ?? "").trim() || "Unspecified";
    if (!accumulator.has(department)) {
      accumulator.set(department, {
        department,
        eligible: 0,
        ineligible: 0
      });
    }
    const departmentRow = accumulator.get(department);
    if (getEligibility(student).eligible) departmentRow.eligible += 1;
    else departmentRow.ineligible += 1;
    return accumulator;
  }, new Map());

  return Array.from(stats.values()).sort((a, b) => a.department.localeCompare(b.department));
}

function searchStudents(students, query) {
  if (!Array.isArray(students)) return [];
  const normalizedQuery = String(query ?? "").trim().toLowerCase();
  if (!normalizedQuery) return students;
  return students.filter(student =>
    student && (
      String(student.id ?? "").toLowerCase().includes(normalizedQuery) ||
      String(student.name ?? "").toLowerCase().includes(normalizedQuery)
    )
  );
}

/* Shared shortlist contracts for Developer 3. */
function getRankedShortlist() {
  const shortlistedSet = new Set(getShortlistedIds().map(id => String(id)));
  return getRankedStudents()
    .filter(student => shortlistedSet.has(String(student.id)))
    .map((student, index) => ({ ...student, shortlistRank: index + 1 }));
}

function reconcileShortlist() {
  ensureStorageReady();
  const limit = getShortlistLimit();
  const ranked = getRankedShortlist();
  const retained = limit === null ? ranked : ranked.slice(0, limit);
  saveShortlistedIds(retained.map(student => student.id));
}

function toggleShortlist(id) {
  ensureStorageReady();
  if (id === null || id === undefined || String(id).trim() === "") {
    return { ok: false, message: "Only eligible students can be shortlisted." };
  }

  reconcileShortlist();
  const targetId = String(id);
  const ids = getShortlistedIds();

  if (ids.some(existingId => String(existingId) === targetId)) {
    saveShortlistedIds(ids.filter(existingId => String(existingId) !== targetId));
    return { ok: true, message: "Student removed from shortlist." };
  }

  const student = getStudents().find(item => item && String(item.id) === targetId);
  if (!student || !getEligibility(student).eligible) {
    return { ok: false, message: "Only eligible students can be shortlisted." };
  }

  const limit = getShortlistLimit();
  if (limit !== null && ids.length >= limit) {
    return { ok: false, message: "Maximum shortlist limit reached." };
  }

  saveShortlistedIds([...ids, student.id]);
  return { ok: true, message: "Student shortlisted successfully." };
}

function setShortlistLimit(limit) {
  ensureStorageReady();
  if (limit !== null && (!Number.isSafeInteger(limit) || limit < 1)) {
    return { ok: false, message: "Enter a positive whole number." };
  }

  localStorage.setItem(KEYS.limit, JSON.stringify(limit));
  reconcileShortlist();
  return { ok: true, message: "Shortlist limit updated and students re-ranked." };
}

/* Shared safe DOM helpers. */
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

function showMessage(message, type = "info") {
  const container = document.getElementById("pageMessage");
  if (!container) return;

  const allowedTypes = ["success", "danger", "warning", "info"];
  const safeType = allowedTypes.includes(type) ? type : "info";
  container.replaceChildren();

  const alert = document.createElement("div");
  alert.className = `alert alert-${safeType} alert-dismissible fade show`;
  alert.setAttribute("role", "alert");

  const messageText = document.createElement("span");
  messageText.textContent = String(message);
  alert.appendChild(messageText);

  const closeButton = document.createElement("button");
  closeButton.type = "button";
  closeButton.className = "btn-close";
  closeButton.setAttribute("data-bs-dismiss", "alert");
  closeButton.setAttribute("aria-label", "Close");
  alert.appendChild(closeButton);

  container.appendChild(alert);
}

function renderCommonUI() {
  const currentPage = document.body.dataset.page || "dashboard";
  const navbarHost = document.getElementById("commonNavbar") || document.getElementById("app-navbar");
  const footerHost = document.getElementById("commonFooter") || document.getElementById("app-footer");

  if (navbarHost) {
    navbarHost.replaceChildren();
    const nav = document.createElement("nav");
    nav.className = "navbar navbar-expand-md navbar-dark app-navbar";
    nav.setAttribute("aria-label", "Main navigation");

    const wrapper = document.createElement("div");
    wrapper.className = "container-fluid app-container py-0";

    const brand = document.createElement("a");
    brand.className = "navbar-brand";
    brand.href = "index.html";
    brand.textContent = "PlacementManager";
    wrapper.appendChild(brand);

    const toggler = document.createElement("button");
    toggler.className = "navbar-toggler";
    toggler.type = "button";
    toggler.setAttribute("data-bs-toggle", "collapse");
    toggler.setAttribute("data-bs-target", "#appNavMenu");
    toggler.setAttribute("aria-controls", "appNavMenu");
    toggler.setAttribute("aria-expanded", "false");
    toggler.setAttribute("aria-label", "Toggle navigation");
    const togglerIcon = document.createElement("span");
    togglerIcon.className = "navbar-toggler-icon";
    toggler.appendChild(togglerIcon);
    wrapper.appendChild(toggler);

    const collapse = document.createElement("div");
    collapse.className = "collapse navbar-collapse";
    collapse.id = "appNavMenu";

    const list = document.createElement("ul");
    list.className = "navbar-nav ms-auto mb-2 mb-md-0";
    const links = [
      { label: "Dashboard", href: "index.html", page: "dashboard" },
      { label: "Students", href: "DEVELOPER2_students.html", page: "students" },
      { label: "Shortlist", href: "shortlist.html", page: "shortlist" }
    ];

    links.forEach(item => {
      const listItem = document.createElement("li");
      listItem.className = "nav-item";
      const link = document.createElement("a");
      link.className = "nav-link" + (currentPage === item.page ? " active" : "");
      link.href = item.href;
      link.textContent = item.label;
      if (currentPage === item.page) link.setAttribute("aria-current", "page");
      listItem.appendChild(link);
      list.appendChild(listItem);
    });

    collapse.appendChild(list);
    wrapper.appendChild(collapse);
    nav.appendChild(wrapper);
    navbarHost.appendChild(nav);
  }

  if (footerHost) {
    footerHost.textContent = "PlacementManager | Campus Placement Eligibility System";
    footerHost.className = "app-footer";
  }
}

function setCount(elementId, value) {
  const element = document.getElementById(elementId);
  if (element) element.textContent = String(value);
}

function renderEmptyState(tbody, message, colSpan) {
  const row = document.createElement("tr");
  const cell = document.createElement("td");
  cell.colSpan = colSpan;
  cell.className = "empty-state";
  cell.textContent = message;
  row.appendChild(cell);
  tbody.appendChild(row);
}

/* Developer 1 dashboard page renderer. */
function renderDashboard() {
  if (document.body.dataset.page !== "dashboard") return;

  try {
    ensureStorageReady();
    // Read the complete data set once for a consistent dashboard snapshot.
    const students = getStudents();
    const ranked = getRankedStudents(students);
    const ineligible = getIneligibleStudents(students);
    const departments = getDepartmentStats(students);

    setCount("totalStudents", students.length);
    setCount("eligibleCount", ranked.length);
    setCount("ineligibleCount", ineligible.length);
    setCount("rankedStudentCount", `${ranked.length} ${ranked.length === 1 ? "student" : "students"}`);
    setCount("ineligibleStudentCount", `${ineligible.length} ${ineligible.length === 1 ? "student" : "students"}`);

    const rankedBody = document.getElementById("rankedTableBody");
    const ineligibleBody = document.getElementById("ineligibleTableBody");
    const departmentBody = document.getElementById("departmentTableBody");

    if (!rankedBody || !ineligibleBody || !departmentBody) {
      throw new Error("Dashboard markup is incomplete. Check the required table body IDs.");
    }

    rankedBody.replaceChildren();
    ineligibleBody.replaceChildren();
    departmentBody.replaceChildren();

    if (ranked.length === 0) {
      renderEmptyState(rankedBody, "No eligible students found.", 5);
    } else {
      ranked.forEach(student => {
        const row = document.createElement("tr");

        const rankCell = document.createElement("td");
        const rank = document.createElement("span");
        rank.className = "rank-number";
        rank.textContent = String(student.rank);
        rankCell.appendChild(rank);

        const idCell = document.createElement("td");
        idCell.textContent = student.id;

        const nameCell = document.createElement("td");
        nameCell.className = "student-name";
        nameCell.textContent = student.name;

        const departmentCell = document.createElement("td");
        departmentCell.textContent = student.department;

        const scoreCell = document.createElement("td");
        scoreCell.className = "text-end score-value";
        scoreCell.textContent = student.score.toFixed(2);

        row.append(rankCell, idCell, nameCell, departmentCell, scoreCell);
        rankedBody.appendChild(row);
      });
    }

    if (ineligible.length === 0) {
      renderEmptyState(ineligibleBody, "All students meet the company criteria.", 3);
    } else {
      ineligible.forEach(student => {
        const row = document.createElement("tr");

        const studentCell = document.createElement("td");
        const name = document.createElement("div");
        name.className = "student-name";
        name.textContent = student.name;
        const id = document.createElement("small");
        id.className = "text-muted";
        id.textContent = `ID: ${student.id}`;
        studentCell.append(name, id);

        const departmentCell = document.createElement("td");
        departmentCell.textContent = student.department;

        const reasonsCell = document.createElement("td");
        student.reasons.forEach(reason => {
          const badge = document.createElement("span");
          badge.className = "status-badge badge-ineligible";
          badge.textContent = reason;
          reasonsCell.appendChild(badge);
        });

        row.append(studentCell, departmentCell, reasonsCell);
        ineligibleBody.appendChild(row);
      });
    }

    if (departments.length === 0) {
      renderEmptyState(departmentBody, "No department data available.", 3);
    } else {
      departments.forEach(department => {
        const row = document.createElement("tr");

        const nameCell = document.createElement("td");
        nameCell.className = "department-name";
        nameCell.textContent = department.department;

        const eligibleCell = document.createElement("td");
        eligibleCell.className = "text-center";
        eligibleCell.textContent = String(department.eligible);

        const ineligibleCell = document.createElement("td");
        ineligibleCell.className = "text-center";
        ineligibleCell.textContent = String(department.ineligible);

        row.append(nameCell, eligibleCell, ineligibleCell);
        departmentBody.appendChild(row);
      });
    }
  } catch (error) {
    showMessage(error.message || "Unable to render dashboard.", "danger");
  }
}

function renderDashboardStorageError() {
  if (document.body.dataset.page !== "dashboard") return;
  const targets = [
    ["rankedTableBody", "Unable to load student data.", 5],
    ["ineligibleTableBody", "Unable to load student data.", 3],
    ["departmentTableBody", "Unable to load department data.", 3]
  ];
  targets.forEach(([id, message, colSpan]) => {
    const tbody = document.getElementById(id);
    if (tbody) {
      tbody.replaceChildren();
      renderEmptyState(tbody, message, colSpan);
    }
  });
}

/* Shared startup: run before any page-specific script. */
(function startPlacementManager() {
  try {
    initStorage();
    reconcileShortlist();
    storageReady = true;
  } catch (error) {
    storageReady = false;
    storageStartupError = error.message || "Browser storage could not be initialized.";
    console.error("PlacementManager startup failed:", error);
  }

  function mountPage() {
    renderCommonUI();

    if (!storageReady) {
      renderDashboardStorageError();
      showMessage(storageStartupError + " No existing data was overwritten. Check browser storage and reload.", "danger");
      return;
    }

    if (document.body.dataset.page === "dashboard") {
      renderDashboard();
      window.addEventListener("pageshow", event => {
        if (event.persisted) renderDashboard();
      });
      window.addEventListener("storage", event => {
        if (!event.key || Object.values(KEYS).includes(event.key)) renderDashboard();
      });
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mountPage);
  } else {
    mountPage();
  }
})();
