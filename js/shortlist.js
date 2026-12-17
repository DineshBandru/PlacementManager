/* PlacementManager Drives & Multi-Company Priority Shortlisting (Phase 2). */

"use strict";

let currentSearchQuery = "";
let cachedCompanies = [];
let previewCompanyCode = null;
let companyModalInstance = null;

function createIdempotencyKey() {
  if (window.crypto && typeof window.crypto.randomUUID === "function") {
    return window.crypto.randomUUID();
  }
  return `alloc_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function formatScore(value) {
  return value === null || value === undefined || Number.isNaN(Number(value))
    ? "—"
    : Number(value).toFixed(2);
}

function renderCompanyDrivesGrid(companies) {
  const grid = document.getElementById("companyDrivesGrid");
  const countEl = document.getElementById("companyDrivesCount");
  if (!grid) return;
  grid.replaceChildren();
  if (countEl) {
    countEl.textContent = `${companies.length} ${companies.length === 1 ? "drive" : "drives"}`;
  }

  if (!companies || companies.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.textContent = "No company drives configured. Click '+ Add Company Drive' to create one.";
    grid.appendChild(empty);
    return;
  }

  companies.forEach(company => {
    const isActive = previewCompanyCode === company.companyCode;
    const card = document.createElement("div");
    card.className = `drive-item-card${isActive ? " is-active" : ""}`;

    const top = document.createElement("div");
    top.className = "d-flex flex-wrap justify-content-between align-items-start gap-2 mb-1";

    const titleWrap = document.createElement("div");
    const title = document.createElement("div");
    title.className = "fw-bold";
    title.textContent = `#${company.priority} ${company.name}`;
    const roleLine = document.createElement("small");
    roleLine.className = "text-muted";
    roleLine.textContent = `${company.role || "Software Engineer"} · ${company.ctcLpa || 0} LPA`;
    titleWrap.append(title, roleLine);

    const seatBadge = document.createElement("span");
    seatBadge.className = "status-badge badge-eligible";
    seatBadge.textContent = `${company.selectedCount ?? 0} / ${company.seats} seats`;
    top.append(titleWrap, seatBadge);

    const c = company.criteria || {};
    const deptsText = Array.isArray(c.allowedDepartments) && c.allowedDepartments.length > 0
      ? c.allowedDepartments.join(", ")
      : "All Depts";
    const criteriaLine = document.createElement("p");
    criteriaLine.className = "small text-muted mb-2";
    criteriaLine.textContent = `CGPA ≥ ${c.cgpa} · 10th/12th ≥ ${c.minTenth ?? 0}%/${c.minTwelfth ?? 0}% · Backlogs ≤ ${c.maxBacklogs ?? 0} · ${deptsText}`;

    const actions = document.createElement("div");
    actions.className = "d-flex flex-wrap gap-2";

    const previewBtn = document.createElement("button");
    previewBtn.type = "button";
    previewBtn.className = isActive ? "btn btn-sm btn-primary" : "btn btn-sm btn-outline-primary";
    previewBtn.dataset.action = "preview-company";
    previewBtn.dataset.code = company.companyCode;
    previewBtn.textContent = isActive ? "Previewing" : "Preview";

    const editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.className = "btn btn-sm btn-outline-secondary";
    editBtn.dataset.action = "edit-company";
    editBtn.dataset.code = company.companyCode;
    editBtn.textContent = "Edit";

    const deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.className = "btn btn-sm btn-outline-danger";
    deleteBtn.dataset.action = "delete-company";
    deleteBtn.dataset.code = company.companyCode;
    deleteBtn.textContent = "Delete";

    actions.append(previewBtn, editBtn, deleteBtn);
    card.append(top, criteriaLine, actions);
    grid.appendChild(card);
  });
}

function renderAllocatedTables(shortlistsData) {
  const container = document.getElementById("allocatedTablesContainer");
  const counterEl = document.getElementById("shortlistCount");
  const tabBadge = document.getElementById("allocatedTabBadge");
  if (!container) return;
  container.replaceChildren();

  const companies = shortlistsData.companies || [];
  let totalSeats = 0;
  companies.forEach(group => {
    totalSeats += Number(group.company.seats || 0);
  });
  if (counterEl) {
    counterEl.textContent = `${shortlistsData.placedCount} / ${totalSeats} seats`;
  }
  if (tabBadge) {
    tabBadge.textContent = String(shortlistsData.placedCount || 0);
  }

  companies.forEach(({ company, selected }) => {
    const col = document.createElement("div");
    col.className = "col-12 col-lg-6";

    const card = document.createElement("article");
    card.className = "app-card h-100";

    const heading = document.createElement("div");
    heading.className = "d-flex justify-content-between align-items-center mb-3";
    const h2 = document.createElement("h2");
    h2.className = "section-title mb-0";
    h2.textContent = `#${company.priority} ${company.name} — Selected (${selected.length}/${company.seats})`;
    const ctcSpan = document.createElement("span");
    ctcSpan.className = "small text-muted fw-semibold";
    ctcSpan.textContent = `${company.ctcLpa || 0} LPA`;
    heading.append(h2, ctcSpan);

    const wrap = document.createElement("div");
    wrap.className = "table-responsive";
    const table = document.createElement("table");
    table.className = "table table-hover align-middle";

    const thead = document.createElement("thead");
    const tr = document.createElement("tr");
    ["Rank", "ID", "Name", "Dept", "Score", "Action"].forEach(text => {
      const th = document.createElement("th");
      th.textContent = text;
      tr.appendChild(th);
    });
    thead.appendChild(tr);

    const tbody = document.createElement("tbody");
    if (!selected || selected.length === 0) {
      const row = document.createElement("tr");
      const cell = document.createElement("td");
      cell.colSpan = 6;
      cell.className = "empty-state";
      cell.textContent = "No students allocated yet.";
      row.appendChild(cell);
      tbody.appendChild(row);
    } else {
      selected.forEach(item => {
        const row = document.createElement("tr");
        row.className = "row-shortlisted";

        const rankCell = document.createElement("td");
        const rankBadge = document.createElement("span");
        rankBadge.className = "rank-badge";
        rankBadge.textContent = String(item.rank);
        rankCell.appendChild(rankBadge);

        const idCell = document.createElement("td");
        idCell.textContent = item.studentId;

        const nameCell = document.createElement("td");
        nameCell.textContent = item.studentName;

        const deptCell = document.createElement("td");
        deptCell.textContent = item.department;

        const scoreCell = document.createElement("td");
        scoreCell.className = "score-value";
        scoreCell.textContent = formatScore(item.score);

        const actionCell = document.createElement("td");
        const withdrawBtn = document.createElement("button");
        withdrawBtn.type = "button";
        withdrawBtn.className = "btn btn-sm btn-outline-danger";
        withdrawBtn.dataset.action = "withdraw-offer";
        withdrawBtn.dataset.id = item._id;
        withdrawBtn.textContent = "Withdraw";
        actionCell.appendChild(withdrawBtn);

        row.append(rankCell, idCell, nameCell, deptCell, scoreCell, actionCell);
        tbody.appendChild(row);
      });
    }

    table.append(thead, tbody);
    wrap.appendChild(table);
    card.append(heading, wrap);
    col.appendChild(card);
    container.appendChild(col);
  });
}

function filterByQuery(list) {
  if (!currentSearchQuery) return list;
  const q = currentSearchQuery.toLowerCase();
  return list.filter(
    s => String(s.id).toLowerCase().includes(q) || String(s.name).toLowerCase().includes(q)
  );
}

function renderEligiblePreview(previewData) {
  const heading = document.getElementById("eligiblePreviewHeading");
  const subtitle = document.getElementById("eligiblePreviewSubtitle");
  const eligibleBody = document.getElementById("eligibleTableBody");
  const rejectedBody = document.getElementById("rejectedTableBody");
  const eligBadge = document.getElementById("previewEligibleCount");
  const ineligBadge = document.getElementById("previewIneligibleCount");
  if (!eligibleBody || !rejectedBody) return;

  const company = previewData.company;
  if (heading) heading.textContent = `ELIGIBLE STUDENTS — ${company.name.toUpperCase()} (RANKED)`;
  if (subtitle) {
    subtitle.textContent = `Weights: Apt ${company.weights.aptitude}, Cod ${company.weights.coding}, Comm ${company.weights.communication} · Tie-break: higher CGPA, lower ID.`;
  }

  const eligible = filterByQuery(previewData.eligible || []);
  const ineligible = filterByQuery(previewData.ineligible || []);

  if (eligBadge) eligBadge.textContent = `${eligible.length} eligible`;
  if (ineligBadge) ineligBadge.textContent = `${ineligible.length} ineligible`;

  eligibleBody.replaceChildren();
  if (eligible.length === 0) {
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = 7;
    cell.className = "empty-state";
    cell.textContent = currentSearchQuery ? "No eligible students match your search." : "No eligible students for this company.";
    row.appendChild(cell);
    eligibleBody.appendChild(row);
  } else {
    eligible.forEach(student => {
      const row = document.createElement("tr");
      if (student.placedIn === company.companyCode) row.className = "row-shortlisted";

      const rankCell = document.createElement("td");
      const badge = document.createElement("span");
      badge.className = "rank-badge";
      badge.textContent = String(student.rank);
      rankCell.appendChild(badge);

      const idCell = document.createElement("td");
      idCell.textContent = student.id;

      const nameCell = document.createElement("td");
      nameCell.textContent = student.name;

      const deptCell = document.createElement("td");
      deptCell.textContent = student.department;

      const cgpaCell = document.createElement("td");
      cgpaCell.textContent = String(student.cgpa);

      const scoreCell = document.createElement("td");
      scoreCell.className = "score-value";
      scoreCell.textContent = formatScore(student.score);

      const statusCell = document.createElement("td");
      const stBadge = document.createElement("span");
      if (student.placedIn === company.companyCode) {
        stBadge.className = "status-badge badge-eligible";
        stBadge.textContent = `Selected (${company.name})`;
      } else if (student.placedIn) {
        stBadge.className = "status-badge badge-warning";
        stBadge.textContent = `Placed in ${student.placedCompanyName || student.placedIn}`;
      } else {
        stBadge.className = "status-badge badge-eligible";
        stBadge.textContent = "Available";
      }
      statusCell.appendChild(stBadge);

      row.append(rankCell, idCell, nameCell, deptCell, cgpaCell, scoreCell, statusCell);
      eligibleBody.appendChild(row);
    });
  }

  rejectedBody.replaceChildren();
  if (ineligible.length === 0) {
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = 4;
    cell.className = "empty-state";
    cell.textContent = currentSearchQuery ? "No ineligible students match your search." : "All students are eligible!";
    row.appendChild(cell);
    rejectedBody.appendChild(row);
  } else {
    ineligible.forEach(student => {
      const row = document.createElement("tr");
      const idCell = document.createElement("td");
      idCell.textContent = student.id;
      const nameCell = document.createElement("td");
      nameCell.textContent = student.name;
      const deptCell = document.createElement("td");
      deptCell.textContent = student.department;
      const reasonsCell = document.createElement("td");
      (student.reasons || []).forEach(reason => {
        const b = document.createElement("span");
        b.className = "reason-badge";
        b.textContent = reason;
        reasonsCell.appendChild(b);
      });
      row.append(idCell, nameCell, deptCell, reasonsCell);
      rejectedBody.appendChild(row);
    });
  }
}

async function refreshShortlistPage() {
  try {
    const [companies, shortlistsData] = await Promise.all([
      window.api.get("/companies"),
      window.api.get("/shortlists")
    ]);

    cachedCompanies = Array.isArray(companies) ? companies : [];
    if (!previewCompanyCode || !cachedCompanies.some(c => c.companyCode === previewCompanyCode)) {
      previewCompanyCode = cachedCompanies[0]?.companyCode || null;
    }

    renderCompanyDrivesGrid(cachedCompanies);
    renderAllocatedTables(shortlistsData);

    if (previewCompanyCode) {
      const preview = await window.api.get(`/companies/${encodeURIComponent(previewCompanyCode)}/eligible`);
      renderEligiblePreview(preview);
    }
  } catch (err) {
    if (typeof showMessage === "function") {
      showMessage(err.message || "Failed to load drives and shortlist data.", "danger");
    }
  }
}

function openCompanyModal(company = null) {
  document.getElementById("companyModalLabel").textContent = company ? `Edit ${company.name}` : "Add Company Drive";
  document.getElementById("companyEditKey").value = company ? company.companyCode : "";
  document.getElementById("compCode").value = company ? company.companyCode : "";
  document.getElementById("compCode").disabled = Boolean(company);
  document.getElementById("compName").value = company ? company.name : "";
  document.getElementById("compRole").value = company ? (company.role || "") : "Software Engineer";
  document.getElementById("compSeats").value = company ? company.seats : 2;
  document.getElementById("compPriority").value = company ? company.priority : (cachedCompanies.length + 1);
  document.getElementById("compCtc").value = company ? (company.ctcLpa ?? 0) : 10;
  document.getElementById("compDate").value = company ? (company.driveDate || "2026-12-17") : "2026-12-17";

  const c = company?.criteria || {};
  document.getElementById("compMinCgpa").value = c.cgpa ?? 7.0;
  document.getElementById("compMinApt").value = c.aptitude ?? 60;
  document.getElementById("compMinCod").value = c.coding ?? 50;
  document.getElementById("compMinComm").value = c.communication ?? 50;
  document.getElementById("compMaxBacklogs").value = c.maxBacklogs ?? 0;
  document.getElementById("compMinTenth").value = c.minTenth ?? 60;
  document.getElementById("compMinTwelfth").value = c.minTwelfth ?? 60;
  document.getElementById("compAllowedDepts").value = Array.isArray(c.allowedDepartments) ? c.allowedDepartments.join(", ") : "";

  const w = company?.weights || {};
  document.getElementById("compWeightApt").value = w.aptitude ?? 0.3;
  document.getElementById("compWeightCod").value = w.coding ?? 0.4;
  document.getElementById("compWeightComm").value = w.communication ?? 0.3;

  if (!companyModalInstance && window.bootstrap) {
    companyModalInstance = new window.bootstrap.Modal(document.getElementById("companyModal"));
  }
  if (companyModalInstance) companyModalInstance.show();
}

async function handleCompanyFormSubmit(event) {
  event.preventDefault();
  const editKey = document.getElementById("companyEditKey").value;
  const allowedDepts = document
    .getElementById("compAllowedDepts")
    .value.split(",")
    .map(d => d.trim().toUpperCase())
    .filter(Boolean);

  const payload = {
    companyCode: document.getElementById("compCode").value.trim().toUpperCase(),
    name: document.getElementById("compName").value.trim(),
    role: document.getElementById("compRole").value.trim(),
    seats: Number(document.getElementById("compSeats").value),
    priority: Number(document.getElementById("compPriority").value),
    ctcLpa: Number(document.getElementById("compCtc").value),
    driveDate: document.getElementById("compDate").value,
    criteria: {
      cgpa: Number(document.getElementById("compMinCgpa").value),
      aptitude: Number(document.getElementById("compMinApt").value),
      coding: Number(document.getElementById("compMinCod").value),
      communication: Number(document.getElementById("compMinComm").value),
      maxBacklogs: Number(document.getElementById("compMaxBacklogs").value || 0),
      minTenth: Number(document.getElementById("compMinTenth").value || 0),
      minTwelfth: Number(document.getElementById("compMinTwelfth").value || 0),
      allowedDepartments: allowedDepts
    },
    weights: {
      aptitude: Number(document.getElementById("compWeightApt").value),
      coding: Number(document.getElementById("compWeightCod").value),
      communication: Number(document.getElementById("compWeightComm").value)
    }
  };

  try {
    if (editKey) {
      await window.api.patch(`/companies/${encodeURIComponent(editKey)}`, payload);
      showMessage(`Company ${payload.name} updated.`, "success");
    } else {
      await window.api.post("/companies", payload, { idempotencyKey: createIdempotencyKey() });
      showMessage(`Company ${payload.name} created.`, "success");
    }
    if (companyModalInstance) companyModalInstance.hide();
    await refreshShortlistPage();
  } catch (err) {
    showMessage(err.message || "Unable to save company drive.", "danger");
  }
}

function initShortlist() {
  if (document.body.dataset.page !== "shortlist") return;

  const searchInput = document.getElementById("shortlistSearch");
  const allocateBtn = document.getElementById("allocateNowBtn");
  const addCompanyBtn = document.getElementById("addCompanyBtn");
  const companyForm = document.getElementById("companyForm");
  const drivesGrid = document.getElementById("companyDrivesGrid");
  const allocatedContainer = document.getElementById("allocatedTablesContainer");

  if (searchInput) {
    searchInput.addEventListener("input", async event => {
      currentSearchQuery = event.target.value.trim();
      if (previewCompanyCode) {
        const preview = await window.api.get(`/companies/${encodeURIComponent(previewCompanyCode)}/eligible`);
        renderEligiblePreview(preview);
      }
    });
  }

  if (allocateBtn) {
    allocateBtn.addEventListener("click", async () => {
      try {
        allocateBtn.disabled = true;
        await window.api.post("/shortlists/allocate", {}, { idempotencyKey: createIdempotencyKey() });
        await refreshShortlistPage();
        const allocTabEl = document.getElementById("allocations-tab");
        if (allocTabEl && window.bootstrap) {
          window.bootstrap.Tab.getOrCreateInstance(allocTabEl).show();
        }
        showMessage("Priority allocation finished cleanly. Review allocated offers below.", "success");
      } catch (err) {
        showMessage(err.message || "Allocation failed.", "danger");
      } finally {
        allocateBtn.disabled = false;
      }
    });
  }

  if (addCompanyBtn) {
    addCompanyBtn.addEventListener("click", () => openCompanyModal(null));
  }
  if (companyForm) {
    companyForm.addEventListener("submit", handleCompanyFormSubmit);
  }
  if (drivesGrid) {
    drivesGrid.addEventListener("click", async event => {
      const btn = event.target.closest("button[data-action]");
      if (!btn) return;
      const { action, code } = btn.dataset;

      if (action === "preview-company") {
        previewCompanyCode = code;
        await refreshShortlistPage();
      } else if (action === "edit-company") {
        const comp = cachedCompanies.find(c => c.companyCode === code);
        if (comp) openCompanyModal(comp);
      } else if (action === "delete-company") {
        if (!window.confirm(`Soft-delete company '${code}'?`)) return;
        try {
          await window.api.delete(`/companies/${encodeURIComponent(code)}`);
          await refreshShortlistPage();
          showMessage(`Company ${code} soft-deleted.`, "success");
        } catch (err) {
          showMessage(err.message || "Failed to delete company.", "danger");
        }
      }
    });
  }
  if (allocatedContainer) {
    allocatedContainer.addEventListener("click", async event => {
      const btn = event.target.closest("button[data-action='withdraw-offer']");
      if (!btn) return;
      if (!window.confirm("Withdraw this student's offer and free up the seat?")) return;
      try {
        await window.api.patch(`/shortlists/${encodeURIComponent(btn.dataset.id)}/withdraw`, {});
        await refreshShortlistPage();
        showMessage("Offer withdrawn and seat freed.", "info");
      } catch (err) {
        showMessage(err.message || "Failed to withdraw offer.", "danger");
      }
    });
  }

  window.addEventListener("pageshow", refreshShortlistPage);
  refreshShortlistPage();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initShortlist);
} else {
  initShortlist();
}
