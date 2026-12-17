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

let selectedDashboardCompanyCode = null;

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
    ["departmentTableBody", "Unable to load department data.", 4]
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

function renderCompanyCriteriaBanner(company) {
  const list = document.getElementById("companyCriteriaList");
  const note = document.getElementById("companyCriteriaNote");
  if (!list) return;
  list.replaceChildren();

  if (!company) {
    const chip = document.createElement("span");
    chip.className = "criteria-chip";
    chip.textContent = "No companies configured";
    list.appendChild(chip);
    return;
  }

  const c = company.criteria || {};
  const w = company.weights || {};
  const depts = Array.isArray(c.allowedDepartments) && c.allowedDepartments.length > 0
    ? c.allowedDepartments.join(", ")
    : "All Departments";

  const chips = [
    `Priority #${company.priority} (${company.seats} seats)`,
    `CGPA ≥ ${c.cgpa}`,
    `Aptitude ≥ ${c.aptitude}`,
    `Coding ≥ ${c.coding}`,
    `Communication ≥ ${c.communication}`,
    `Max Backlogs ≤ ${c.maxBacklogs ?? 0}`,
    `10th ≥ ${c.minTenth ?? 0}%`,
    `12th ≥ ${c.minTwelfth ?? 0}%`,
    `Depts: ${depts}`
  ];

  chips.forEach((label) => {
    const span = document.createElement("span");
    span.className = "criteria-chip";
    span.textContent = label;
    list.appendChild(span);
  });

  if (note) {
    note.textContent = `${company.name} (${company.role || "Role"} · ${company.location || "Hyderabad"} · ${company.workMode || "HYBRID"} · ${company.ctcLpa || 0} LPA) — Score weights: Aptitude ${w.aptitude ?? 0.3}, Coding ${w.coding ?? 0.4}, Communication ${w.communication ?? 0.3}.`;
  }
}

function renderAllocationCards(shortlistsData) {
  const container = document.getElementById("companyAllocationsContainer");
  if (!container) return;
  container.replaceChildren();

  const groups = Array.isArray(shortlistsData?.companies) ? shortlistsData.companies : [];
  if (groups.length === 0) return;

  groups.forEach(({ company, selected }) => {
    const col = document.createElement("div");
    col.className = "col-12 col-lg-6";

    const card = document.createElement("article");
    card.className = "app-card h-100";

    const heading = document.createElement("div");
    heading.className = "section-heading";

    const left = document.createElement("div");
    const title = document.createElement("h2");
    title.className = "section-title mb-1";
    title.textContent = `${company.name} (${selected.length} / ${company.seats} seats)`;
    const sub = document.createElement("p");
    sub.className = "section-subtitle mb-0";
    sub.textContent = `Priority #${company.priority} · ${company.role || "Software Engineer"} · ${company.location || "Hyderabad"} (${company.workMode || "HYBRID"}) · ${company.ctcLpa || 0} LPA`;
    left.append(title, sub);

    const badge = document.createElement("span");
    badge.className = "section-count";
    badge.textContent = selected.length >= company.seats ? "Filled" : "Open";

    const exportBtn = document.createElement("button");
    exportBtn.type = "button";
    exportBtn.className = "btn btn-sm btn-outline-primary";
    exportBtn.dataset.action = "export-alloc-csv";
    exportBtn.dataset.code = company.companyCode;
    exportBtn.textContent = "Export CSV";

    const rightControls = document.createElement("div");
    rightControls.className = "d-flex align-items-center gap-2";
    rightControls.append(badge, exportBtn);

    heading.append(left, rightControls);
    card.appendChild(heading);

    const wrap = document.createElement("div");
    wrap.className = "table-responsive";
    const table = document.createElement("table");
    table.className = "table table-hover align-middle";

    const thead = document.createElement("thead");
    const headRow = document.createElement("tr");
    ["Rank", "ID", "Name", "Dept", "Score", "Status"].forEach((colLabel) => {
      const th = document.createElement("th");
      th.textContent = colLabel;
      headRow.appendChild(th);
    });
    thead.appendChild(headRow);

    const tbody = document.createElement("tbody");
    if (!selected || selected.length === 0) {
      renderEmptyState(tbody, "Not allocated yet. Click 'Run Priority Allocation'.", 6);
    } else {
      selected.forEach((item) => {
        const row = document.createElement("tr");

        const rankCell = document.createElement("td");
        const rankSpan = document.createElement("span");
        rankSpan.className = "rank-number";
        rankSpan.textContent = String(item.rank);
        rankCell.appendChild(rankSpan);

        const idCell = document.createElement("td");
        idCell.textContent = String(item.studentId);

        const nameCell = document.createElement("td");
        nameCell.className = "student-name";
        nameCell.textContent = String(item.studentName);

        const deptCell = document.createElement("td");
        deptCell.textContent = String(item.department);

        const scoreCell = document.createElement("td");
        scoreCell.className = "score-value";
        scoreCell.textContent = Number.isFinite(Number(item.score)) ? Number(item.score).toFixed(2) : "—";

        const statusCell = document.createElement("td");
        const statusBadge = document.createElement("span");
        const rawStatus = item.status || "SELECTED";
        statusBadge.className =
          rawStatus === "ACCEPTED" || rawStatus === "SELECTED"
            ? "status-badge badge-eligible"
            : "status-badge badge-warning";
        statusBadge.textContent = rawStatus;
        statusCell.appendChild(statusBadge);

        row.append(rankCell, idCell, nameCell, deptCell, scoreCell, statusCell);
        tbody.appendChild(row);
      });
    }

    table.append(thead, tbody);
    wrap.appendChild(table);
    card.appendChild(wrap);
    col.appendChild(card);
    container.appendChild(col);
  });
}

function renderRankedAndIneligibleTables(ranked, ineligible, companyName = "Company") {
  const rankedHeading = document.getElementById("rankedHeading");
  const eligibleLabel = document.getElementById("eligibleCardLabel");
  if (rankedHeading) rankedHeading.textContent = `Eligible Students — ${companyName} (Ranked)`;
  if (eligibleLabel) eligibleLabel.textContent = `Eligible (${companyName})`;

  setCount("eligibleCount", ranked.length);
  setCount("ineligibleCount", ineligible.length);
  setCount("rankedStudentCount", `${ranked.length} ${ranked.length === 1 ? "student" : "students"}`);
  setCount("ineligibleStudentCount", `${ineligible.length} ${ineligible.length === 1 ? "student" : "students"}`);

  const rankedBody = document.getElementById("rankedTableBody");
  const ineligibleBody = document.getElementById("ineligibleTableBody");
  if (!rankedBody || !ineligibleBody) return;

  rankedBody.replaceChildren();
  ineligibleBody.replaceChildren();

  if (ranked.length === 0) {
    renderEmptyState(rankedBody, `No eligible students found for ${companyName}.`, 5);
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
    renderEmptyState(ineligibleBody, `All students meet ${companyName} criteria.`, 3);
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
}

function renderDepartmentTable(departments) {
  const departmentBody = document.getElementById("departmentTableBody");
  if (!departmentBody) return;

  departmentBody.replaceChildren();
  if (!departments || departments.length === 0) {
    renderEmptyState(departmentBody, "No department data available.", 4);
    return;
  }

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

    const avgCell = document.createElement("td");
    avgCell.className = "text-end score-value";
    const avg = department.averageScore;
    avgCell.textContent = avg !== null && avg !== undefined && Number.isFinite(Number(avg))
      ? Number(avg).toFixed(2)
      : "—";

    row.append(nameCell, eligibleCell, ineligibleCell, avgCell);
    departmentBody.appendChild(row);
  });
}

async function renderSelectedCompanyView(companyCode) {
  const preview = await window.api.get(`/api/v1/companies/${encodeURIComponent(companyCode)}/eligible`);
  renderCompanyCriteriaBanner(preview.company);
  renderRankedAndIneligibleTables(
    preview.eligible || [],
    preview.ineligible || [],
    preview.company?.name || companyCode
  );
}

async function renderDashboard() {
  if (document.body.dataset.page !== "dashboard") return;

  try {
    if (!window.api || typeof window.api.get !== "function") {
      throw new Error("API client is unavailable. Ensure js/api.js is loaded before js/dashboard.js.");
    }

    const [dashboardData, companies, shortlistsData] = await Promise.all([
      window.api.get("/api/v1/dashboard"),
      window.api.get("/api/v1/companies").catch(() => []),
      window.api.get("/api/v1/shortlists").catch(() => null)
    ]);

    setCount("totalStudents", Number(dashboardData?.totalStudents ?? 0));
    setCount(
      "shortlistedCount",
      shortlistsData ? Number(shortlistsData.placedCount ?? 0) : Number(dashboardData?.shortlistedStudents ?? 0)
    );

    renderDepartmentTable(Array.isArray(dashboardData?.departmentStats) ? dashboardData.departmentStats : []);
    if (shortlistsData) {
      renderAllocationCards(shortlistsData);
    }

    const selector = document.getElementById("companySelector");
    const activeCompanies = Array.isArray(companies) ? companies : [];

    if (selector) {
      selector.replaceChildren();
      if (activeCompanies.length === 0) {
        const opt = document.createElement("option");
        opt.value = "";
        opt.textContent = "Base Company Criteria";
        selector.appendChild(opt);
      } else {
        activeCompanies.forEach((company) => {
          const opt = document.createElement("option");
          opt.value = company.companyCode;
          opt.textContent = `${company.name} (Priority #${company.priority}, ${company.seats} seats)`;
          selector.appendChild(opt);
        });

        if (!selectedDashboardCompanyCode || !activeCompanies.some((c) => c.companyCode === selectedDashboardCompanyCode)) {
          selectedDashboardCompanyCode = activeCompanies[0].companyCode;
        }
        selector.value = selectedDashboardCompanyCode;
      }
    }

    if (activeCompanies.length > 0 && selectedDashboardCompanyCode) {
      await renderSelectedCompanyView(selectedDashboardCompanyCode);
    } else {
      renderCompanyCriteriaBanner(null);
      renderRankedAndIneligibleTables(
        Array.isArray(dashboardData?.rankedStudents) ? dashboardData.rankedStudents : [],
        Array.isArray(dashboardData?.ineligibleStudentList) ? dashboardData.ineligibleStudentList : [],
        "Base Criteria"
      );
    }
  } catch (error) {
    renderDashboardError(error.message || "Unable to render dashboard.");
  }
}

/* Shared startup: runs on all pages before page-specific scripts. */
(function startPlacementManager() {
  function mountPage() {
    renderCommonUI();

    if (document.body.dataset.page === "dashboard") {
      const selector = document.getElementById("companySelector");
      if (selector) {
        selector.addEventListener("change", async (event) => {
          selectedDashboardCompanyCode = event.target.value;
          if (selectedDashboardCompanyCode) {
            try {
              await renderSelectedCompanyView(selectedDashboardCompanyCode);
            } catch (err) {
              showMessage(err.message || "Failed to load company eligibility.", "danger");
            }
          }
        });
      }

      const allocateBtn = document.getElementById("runDashboardAllocationBtn");
      if (allocateBtn) {
        allocateBtn.addEventListener("click", async () => {
          try {
            allocateBtn.disabled = true;
            const key = window.crypto?.randomUUID ? window.crypto.randomUUID() : `alloc_${Date.now()}`;
            const result = await window.api.post("/api/v1/shortlists/allocate", {}, { idempotencyKey: key });
            await renderDashboard();
            const summary = Object.entries(result)
              .map(([k, ids]) => `${k}: ${Array.isArray(ids) ? ids.join(", ") || "none" : ""}`)
              .join(" | ");
            showMessage(`Priority allocation complete (${summary}).`, "success");
          } catch (err) {
            showMessage(err.message || "Allocation failed.", "danger");
          } finally {
            allocateBtn.disabled = false;
          }
        });
      }

      const exportRankedBtn = document.getElementById("exportRankedCsvBtn");
      if (exportRankedBtn) {
        exportRankedBtn.addEventListener("click", async () => {
          if (!selectedDashboardCompanyCode) {
            showMessage("Select a company drive first to export its ranked list.", "warning");
            return;
          }
          try {
            const filename = await window.api.download(
              `/api/v1/companies/${encodeURIComponent(selectedDashboardCompanyCode)}/export?type=eligible`,
              `${selectedDashboardCompanyCode.toLowerCase()}-eligible-candidates.csv`
            );
            showMessage(`Downloaded ${filename}.`, "success");
          } catch (err) {
            showMessage(err.message || "Unable to export ranked candidates.", "danger");
          }
        });
      }

      const exportDeptBtn = document.getElementById("exportDeptCsvBtn");
      if (exportDeptBtn) {
        exportDeptBtn.addEventListener("click", async () => {
          try {
            const filename = await window.api.download(
              "/api/v1/reports/departments/export",
              "department-eligibility-report.csv"
            );
            showMessage(`Downloaded ${filename}.`, "success");
          } catch (err) {
            showMessage(err.message || "Unable to export department report.", "danger");
          }
        });
      }

      const allocContainer = document.getElementById("companyAllocationsContainer");
      if (allocContainer) {
        allocContainer.addEventListener("click", async (event) => {
          const btn = event.target.closest('button[data-action="export-alloc-csv"]');
          if (!btn) return;
          const code = btn.dataset.code;
          try {
            const filename = await window.api.download(
              `/api/v1/companies/${encodeURIComponent(code)}/export?type=shortlisted`,
              `${code.toLowerCase()}-shortlist.csv`
            );
            showMessage(`Downloaded ${filename}.`, "success");
          } catch (err) {
            showMessage(err.message || "Unable to export company shortlist.", "danger");
          }
        });
      }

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
