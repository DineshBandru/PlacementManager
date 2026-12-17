/* PlacementManager common UI helpers and API-driven dashboard renderer. */
"use strict";

/* Shared safe DOM helpers. */
function appendTextRow(tbody, values) {
  const row = document.createElement("tr");
  values.forEach((value) => {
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
      { label: "Students", href: "students.html", page: "students" },
      { label: "Shortlist", href: "shortlist.html", page: "shortlist" }
    ];

    links.forEach((item) => {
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

function renderDashboardError(message) {
  if (document.body.dataset.page !== "dashboard") return;

  setCount("totalStudents", "—");
  setCount("eligibleCount", "—");
  setCount("ineligibleCount", "—");
  setCount("shortlistedCount", "—");
  setCount("rankedStudentCount", "0 students");
  setCount("ineligibleStudentCount", "0 students");

  const targets = [
    ["rankedTableBody", "Unable to load student data.", 5],
    ["ineligibleTableBody", "Unable to load student data.", 3],
    ["departmentTableBody", "Unable to load department data.", 3]
  ];
  targets.forEach(([id, fallbackMessage, colSpan]) => {
    const tbody = document.getElementById(id);
    if (tbody) {
      tbody.replaceChildren();
      renderEmptyState(tbody, fallbackMessage, colSpan);
    }
  });

  showMessage(message || "Unable to load dashboard data.", "danger");
}

function renderDashboardData(data) {
  if (document.body.dataset.page !== "dashboard") return;

  const totalStudents = Number(data?.totalStudents ?? 0);
  const eligibleStudents = Number(data?.eligibleStudents ?? 0);
  const ineligibleStudents = Number(data?.ineligibleStudents ?? 0);
  const shortlistedStudents = Number(data?.shortlistedStudents ?? 0);
  const ranked = Array.isArray(data?.rankedStudents) ? data.rankedStudents : [];
  const ineligible = Array.isArray(data?.ineligibleStudentList) ? data.ineligibleStudentList : [];
  const departments = Array.isArray(data?.departmentStats) ? data.departmentStats : [];

  setCount("totalStudents", totalStudents);
  setCount("eligibleCount", eligibleStudents);
  setCount("ineligibleCount", ineligibleStudents);
  setCount("shortlistedCount", shortlistedStudents);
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
    ranked.forEach((student) => {
      const row = document.createElement("tr");

      const rankCell = document.createElement("td");
      const rank = document.createElement("span");
      rank.className = "rank-number";
      rank.textContent = String(student.rank);
      rankCell.appendChild(rank);

      const idCell = document.createElement("td");
      idCell.textContent = String(student.id ?? "");

      const nameCell = document.createElement("td");
      nameCell.className = "student-name";
      nameCell.textContent = String(student.name ?? "");

      const departmentCell = document.createElement("td");
      departmentCell.textContent = String(student.department ?? "");

      const scoreCell = document.createElement("td");
      scoreCell.className = "text-end score-value";
      const numericScore = Number(student.score);
      scoreCell.textContent = Number.isFinite(numericScore) ? numericScore.toFixed(2) : "—";

      row.append(rankCell, idCell, nameCell, departmentCell, scoreCell);
      rankedBody.appendChild(row);
    });
  }

  if (ineligible.length === 0) {
    renderEmptyState(ineligibleBody, "All students meet the company criteria.", 3);
  } else {
    ineligible.forEach((student) => {
      const row = document.createElement("tr");

      const studentCell = document.createElement("td");
      const name = document.createElement("div");
      name.className = "student-name";
      name.textContent = String(student.name ?? "");
      const id = document.createElement("small");
      id.className = "text-muted";
      id.textContent = `ID: ${student.id ?? ""}`;
      studentCell.append(name, id);

      const departmentCell = document.createElement("td");
      departmentCell.textContent = String(student.department ?? "");

      const reasonsCell = document.createElement("td");
      const reasons = Array.isArray(student.reasons) ? student.reasons : [];
      reasons.forEach((reason) => {
        const badge = document.createElement("span");
        badge.className = "status-badge badge-ineligible";
        badge.textContent = String(reason);
        reasonsCell.appendChild(badge);
      });

      row.append(studentCell, departmentCell, reasonsCell);
      ineligibleBody.appendChild(row);
    });
  }

  if (departments.length === 0) {
    renderEmptyState(departmentBody, "No department data available.", 3);
  } else {
    departments.forEach((department) => {
      const row = document.createElement("tr");

      const nameCell = document.createElement("td");
      nameCell.className = "department-name";
      nameCell.textContent = String(department.department ?? "");

      const eligibleCell = document.createElement("td");
      eligibleCell.className = "text-center";
      eligibleCell.textContent = String(department.eligible ?? 0);

      const ineligibleCell = document.createElement("td");
      ineligibleCell.className = "text-center";
      ineligibleCell.textContent = String(department.ineligible ?? 0);

      row.append(nameCell, eligibleCell, ineligibleCell);
      departmentBody.appendChild(row);
    });
  }
}

async function renderDashboard() {
  if (document.body.dataset.page !== "dashboard") return;

  try {
    if (!window.api || typeof window.api.get !== "function") {
      throw new Error("API client is unavailable. Ensure js/api.js is loaded before js/dashboard.js.");
    }

    const dashboardData = await window.api.get("/api/v1/dashboard");
    renderDashboardData(dashboardData);
  } catch (error) {
    renderDashboardError(error.message || "Unable to render dashboard.");
  }
}

/* Shared startup: runs on all pages before page-specific scripts. */
(function startPlacementManager() {
  function mountPage() {
    renderCommonUI();

    if (document.body.dataset.page === "dashboard") {
      renderDashboard();
      window.addEventListener("pageshow", () => {
        renderDashboard();
      });
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mountPage);
  } else {
    mountPage();
  }
})();
