/* PlacementManager Drives, Multi-Stage Offer Choice & Waitlist Cascade (Phase 2). */

"use strict";

let currentSearchQuery = "";
let cachedCompanies = [];
let cachedShortlistsData = null;
let cachedPreviewData = null;
let previewCompanyCode = null;
let companyModalInstance = null;
let shareModalInstance = null;
let activeShareCompanyCode = null;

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

function getStatusBadgeClass(status) {
  if (status === "ACCEPTED" || status === "SELECTED") return "badge-eligible";
  if (status === "OFFERED" || status === "SHORTLISTED") return "badge-warning";
  return "badge-ineligible";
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
    roleLine.textContent = `${company.role || "Software Engineer"} · ${company.ctcLpa || 0} LPA · ${company.location || "Hyderabad"} (${company.workMode || "HYBRID"}) · ${company.driveDate || "2026-12-17"} ${company.timeSlot || "10:00-13:00"}`;
    titleWrap.append(title, roleLine);

    const seatBadge = document.createElement("span");
    seatBadge.className = "status-badge badge-eligible";
    const offeredText = company.offeredCount > 0 ? ` · ${company.offeredCount} offered` : "";
    seatBadge.textContent = `${company.selectedCount ?? 0} / ${company.seats} filled${offeredText}`;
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

    const shortlistDriveBtn = document.createElement("button");
    shortlistDriveBtn.type = "button";
    shortlistDriveBtn.className = "btn btn-sm btn-outline-success";
    shortlistDriveBtn.dataset.action = "shortlist-drive";
    shortlistDriveBtn.dataset.code = company.companyCode;
    shortlistDriveBtn.textContent = "Shortlist for Interview";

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

    actions.append(previewBtn, shortlistDriveBtn, editBtn, deleteBtn);
    card.append(top, criteriaLine, actions);
    grid.appendChild(card);
  });
}

function buildOfferActionButtons(item) {
  const wrap = document.createElement("div");
  wrap.className = "d-flex flex-wrap gap-1";

  const makeBtn = (label, action, cls) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = `btn btn-sm ${cls}`;
    b.dataset.action = action;
    b.dataset.id = item._id;
    b.textContent = label;
    return b;
  };

  if (item.status === "SHORTLISTED") {
    wrap.append(
      makeBtn("Offer", "mark-offer", "btn-outline-success"),
      makeBtn("Reject", "reject-candidate", "btn-outline-danger")
    );
  } else if (item.status === "OFFERED" || item.status === "SELECTED") {
    wrap.append(
      makeBtn("Accept", "accept-offer", "btn-success"),
      makeBtn("Decline", "decline-offer", "btn-outline-warning")
    );
  } else if (item.status === "ACCEPTED") {
    wrap.append(makeBtn("Withdraw", "withdraw-offer", "btn-outline-danger"));
  }
  return wrap;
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

  const timeClashes = Array.isArray(shortlistsData.timeClashes) ? shortlistsData.timeClashes : [];
  if (timeClashes.length > 0) {
    const clashCol = document.createElement("div");
    clashCol.className = "col-12";
    const alert = document.createElement("div");
    alert.className = "alert alert-warning mb-0";
    alert.setAttribute("role", "alert");
    alert.textContent = `Interview Time Clash Warning: ${timeClashes
      .map(c => `Student ${c.studentId} (${c.companyAName} ${c.timeSlotA} vs ${c.companyBName} ${c.timeSlotB} on ${c.driveDate})`)
      .join("; ")}`;
    clashCol.appendChild(alert);
    container.appendChild(clashCol);
  }

  companies.forEach(({ company, selected, waitlisted = [], history = [] }) => {
    const col = document.createElement("div");
    col.className = "col-12 col-lg-6";

    const card = document.createElement("article");
    card.className = "app-card h-100";

    const heading = document.createElement("div");
    heading.className = "d-flex justify-content-between align-items-start gap-2 mb-3";
    const titleBlock = document.createElement("div");
    const filledCount = (selected || []).filter(i => ["SELECTED", "ACCEPTED"].includes(i.status)).length;
    const offeredCount = (selected || []).filter(i => i.status === "OFFERED").length;
    const interviewCount = (selected || []).filter(i => i.status === "SHORTLISTED").length;
    const pipelineBits = [];
    if (offeredCount > 0) pipelineBits.push(`${offeredCount} offered`);
    if (interviewCount > 0) pipelineBits.push(`${interviewCount} shortlisted`);
    const pipelineSuffix = pipelineBits.length > 0 ? ` · ${pipelineBits.join(" · ")}` : "";

    const h2 = document.createElement("h2");
    h2.className = "section-title mb-0";
    h2.textContent = `#${company.priority} ${company.name} (${filledCount}/${company.seats} filled)`;
    const locLine = document.createElement("small");
    locLine.className = "text-muted";
    locLine.textContent = `${company.location || "Hyderabad"} (${company.workMode || "HYBRID"}) · ${company.ctcLpa || 0} LPA${pipelineSuffix}`;
    titleBlock.append(h2, locLine);

    const cardActions = document.createElement("div");
    cardActions.className = "d-flex flex-wrap gap-1";
    const csvBtn = document.createElement("button");
    csvBtn.type = "button";
    csvBtn.className = "btn btn-sm btn-outline-primary";
    csvBtn.dataset.action = "export-company-shortlist";
    csvBtn.dataset.code = company.companyCode;
    csvBtn.textContent = "Export CSV";

    const sendBtn = document.createElement("button");
    sendBtn.type = "button";
    sendBtn.className = "btn btn-sm btn-outline-dark";
    sendBtn.dataset.action = "send-company-packet";
    sendBtn.dataset.code = company.companyCode;
    sendBtn.textContent = "Send to Company";

    cardActions.append(csvBtn, sendBtn);
    heading.append(titleBlock, cardActions);

    const wrap = document.createElement("div");
    wrap.className = "table-responsive";
    const table = document.createElement("table");
    table.className = "table table-hover align-middle";

    const thead = document.createElement("thead");
    const tr = document.createElement("tr");
    ["Rank", "Student", "Dept", "Score", "State", "Action"].forEach(text => {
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
      cell.textContent = "No candidates allocated or shortlisted yet.";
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

        const nameCell = document.createElement("td");
        const nameDiv = document.createElement("div");
        nameDiv.className = "fw-semibold";
        nameDiv.textContent = `${item.studentName} (${item.studentId})`;
        const prefSmall = document.createElement("small");
        prefSmall.className = "text-muted d-block";
        const declineText = item.declineCount > 0 ? ` · Declines: ${item.declineCount}` : "";
        prefSmall.textContent = `${Array.isArray(item.preferredLocations) && item.preferredLocations.length > 0
          ? `Prefers: ${item.preferredLocations.join(", ")}`
          : "Prefers: Any"}${declineText}`;
        nameCell.append(nameDiv, prefSmall);

        if (item.timeClashWarning) {
          const clashBadge = document.createElement("span");
          clashBadge.className = "status-badge badge-warning mt-1";
          clashBadge.textContent = item.timeClashWarning;
          nameCell.appendChild(clashBadge);
        }

        const deptCell = document.createElement("td");
        deptCell.textContent = item.department;

        const scoreCell = document.createElement("td");
        scoreCell.className = "score-value";
        scoreCell.textContent = formatScore(item.score);

        const stateCell = document.createElement("td");
        const stBadge = document.createElement("span");
        stBadge.className = `status-badge ${getStatusBadgeClass(item.status)}`;
        stBadge.textContent = item.status;
        stateCell.appendChild(stBadge);

        const actionCell = document.createElement("td");
        actionCell.appendChild(buildOfferActionButtons(item));

        row.append(rankCell, nameCell, deptCell, scoreCell, stateCell, actionCell);
        tbody.appendChild(row);
      });
    }

    table.append(thead, tbody);
    wrap.appendChild(table);
    card.append(heading, wrap);

    if (waitlisted.length > 0) {
      const wlBox = document.createElement("div");
      wlBox.className = "mt-3 pt-2 border-top small text-muted";
      wlBox.textContent = `Waitlist Queue (${waitlisted.length}): ${waitlisted
        .map((w, idx) => `#${w.waitlistPosition || idx + 1} ${w.studentName} (${w.studentId})`)
        .join(", ")}`;
      card.appendChild(wlBox);
    }

    if (history.length > 0) {
      const histBox = document.createElement("div");
      histBox.className = "mt-2 pt-2 border-top small text-muted";
      histBox.textContent = `Decisions / History: ${history
        .map(h => `${h.studentName} (${h.studentId}) — ${h.status}${h.reason ? ` [${h.reason}]` : ""}`)
        .join(" · ")}`;
      card.appendChild(histBox);
    }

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
  if (heading) heading.textContent = `ELIGIBLE STUDENTS — ${company.name.toUpperCase()} (${company.location || "Hyderabad"})`;
  if (subtitle) {
    subtitle.textContent = `${company.workMode || "HYBRID"} · Weights: Apt ${company.weights.aptitude}, Cod ${company.weights.coding}, Comm ${company.weights.communication} · Tie-break: higher CGPA, lower ID.`;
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
    cachedShortlistsData = shortlistsData || null;
    if (!previewCompanyCode || !cachedCompanies.some(c => c.companyCode === previewCompanyCode)) {
      previewCompanyCode = cachedCompanies[0]?.companyCode || null;
    }

    renderCompanyDrivesGrid(cachedCompanies);
    renderAllocatedTables(shortlistsData);

    if (previewCompanyCode) {
      const preview = await window.api.get(`/companies/${encodeURIComponent(previewCompanyCode)}/eligible`);
      cachedPreviewData = preview;
      renderEligiblePreview(preview);
    } else {
      cachedPreviewData = null;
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
  document.getElementById("compLocation").value = company ? (company.location || "Hyderabad") : "Hyderabad";
  document.getElementById("compWorkMode").value = company ? (company.workMode || "HYBRID") : "HYBRID";
  document.getElementById("compDate").value = company ? (company.driveDate || "2026-12-17") : "2026-12-17";
  const timeSlotEl = document.getElementById("compTimeSlot");
  if (timeSlotEl) {
    timeSlotEl.value = company ? (company.timeSlot || "10:00-13:00") : "10:00-13:00";
  }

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
    location: document.getElementById("compLocation").value.trim() || "Hyderabad",
    workMode: document.getElementById("compWorkMode").value,
    driveDate: document.getElementById("compDate").value,
    timeSlot: (document.getElementById("compTimeSlot")?.value || "10:00-13:00").trim(),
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

async function downloadCsvWithFeedback(apiPath, fallbackFilename) {
  try {
    const filename = await window.api.download(apiPath, fallbackFilename);
    showMessage(`Downloaded ${filename}.`, "success");
  } catch (err) {
    showMessage(err.message || "Unable to export CSV.", "danger");
  }
}

async function buildCompanyShareSummary(companyCode, listType) {
  const company = cachedCompanies.find(c => c.companyCode === companyCode) || { companyCode, name: companyCode };
  const metaEl = document.getElementById("shareCompanyMeta");
  const subjectEl = document.getElementById("shareEmailSubject");
  const previewEl = document.getElementById("shareSummaryPreview");

  if (metaEl) {
    metaEl.textContent = `${company.name} · ${company.role || "Software Engineer"} · ${company.location || "Hyderabad"} (${company.workMode || "HYBRID"}) · ${company.ctcLpa || 0} LPA · Drive: ${company.driveDate || "2026-12-17"} ${company.timeSlot || "10:00-13:00"}`;
  }
  if (subjectEl) {
    subjectEl.value = `PlacementManager Candidate List — ${company.name} (${listType === "eligible" ? "Eligible Ranked" : "Shortlisted / Offered"})`;
  }

  let lines = [];
  if (listType === "eligible") {
    const data =
      cachedPreviewData && cachedPreviewData.company?.companyCode === companyCode
        ? cachedPreviewData
        : await window.api.get(`/companies/${encodeURIComponent(companyCode)}/eligible`);
    const list = data?.eligible || [];
    lines = list.map(
      s => `${s.rank}. ${s.name} (ID: ${s.id}, ${s.department}, CGPA: ${s.cgpa}, Score: ${formatScore(s.score)})`
    );
  } else {
    const group = (cachedShortlistsData?.companies || []).find(g => g.company.companyCode === companyCode);
    const list = [...(group?.selected || []), ...(group?.waitlisted || [])];
    lines = list.map(
      s => `${s.rank}. ${s.studentName} (ID: ${s.studentId}, ${s.department}, CGPA: ${s.cgpa ?? "—"}, Score: ${formatScore(s.score)}, Status: ${s.status})`
    );
  }

  const bodyText = [
    `Dear ${company.name} Hiring Team,`,
    "",
    `Please find the ${listType === "eligible" ? "eligible ranked" : "shortlisted / offered"} candidate list for ${company.name} (${company.role || "Software Engineer"}, ${company.location || "Hyderabad"}):`,
    "",
    ...(lines.length > 0 ? lines : ["(No candidates currently in this list)"]),
    "",
    "Note: Attach the downloaded CSV file for full academic scores and details.",
    "Regards,",
    "Campus Placement Cell"
  ].join("\n");

  if (previewEl) previewEl.value = bodyText;
}

async function openShareCompanyModal(companyCode, defaultType = "eligible") {
  activeShareCompanyCode = companyCode;
  const typeSelect = document.getElementById("shareListType");
  if (typeSelect) typeSelect.value = defaultType;

  await buildCompanyShareSummary(companyCode, defaultType);

  if (!shareModalInstance && window.bootstrap) {
    shareModalInstance = new window.bootstrap.Modal(document.getElementById("shareCompanyModal"));
  }
  if (shareModalInstance) shareModalInstance.show();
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
        showMessage("Priority allocation finished. You can Accept, Decline (e.g. location), or Withdraw offers below.", "success");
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
      } else if (action === "shortlist-drive") {
        try {
          const res = await window.api.post("/shortlists/drive-shortlist", { companyCode: code }, { idempotencyKey: createIdempotencyKey() });
          await refreshShortlistPage();
          const allocTabEl = document.getElementById("allocations-tab");
          if (allocTabEl && window.bootstrap) {
            window.bootstrap.Tab.getOrCreateInstance(allocTabEl).show();
          }
          const clashNote = res.timeClashes?.length
            ? ` Warning: ${res.timeClashes.length} interview time clash(es) detected.`
            : "";
          showMessage(
            `Shortlisted ${res.shortlistedCount} eligible candidate(s) for ${code} interview.${clashNote}`,
            res.timeClashes?.length ? "warning" : "success"
          );
        } catch (err) {
          showMessage(err.message || "Failed to shortlist for drive.", "danger");
        }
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
      const btn = event.target.closest("button[data-action]");
      if (!btn) return;
      const { action, id } = btn.dataset;

      try {
        if (action === "mark-offer") {
          await window.api.patch(`/shortlists/${encodeURIComponent(id)}/offer`, {});
          await refreshShortlistPage();
          showMessage("Candidate marked OFFERED.", "success");
        } else if (action === "export-company-shortlist") {
          const code = btn.dataset.code;
          await downloadCsvWithFeedback(
            `/companies/${encodeURIComponent(code)}/export?type=shortlisted`,
            `${code.toLowerCase()}-shortlist.csv`
          );
        } else if (action === "send-company-packet") {
          await openShareCompanyModal(btn.dataset.code, "shortlisted");
        } else if (action === "accept-offer") {
          const res = await window.api.patch(`/shortlists/${encodeURIComponent(id)}/accept`, {});
          await refreshShortlistPage();
          const promotedMsg = res.autoPromoted?.length ? ` Waitlist auto-promoted ${res.autoPromoted.length} candidate(s).` : "";
          showMessage(`Offer ACCEPTED! All other drives released.${promotedMsg}`, "success");
        } else if (action === "decline-offer") {
          const reason = window.prompt("Reason for declining offer (e.g., Location preference: Chennai):", "Location preference");
          if (reason === null) return;
          const res = await window.api.patch(`/shortlists/${encodeURIComponent(id)}/decline`, { reason });
          await refreshShortlistPage();
          const promotedMsg = res.autoPromoted ? ` Auto-promoted ${res.autoPromoted.studentId} from waitlist!` : "";
          const policyMsg = res.policyStatus === "DEBARRED"
            ? " Student reached max declines and is now DEBARRED."
            : res.policyStatus === "WARNING_FINAL_DECLINE"
              ? " Warning: 1 decline remaining before debarment."
              : "";
          showMessage(`Offer DECLINED (${reason}).${promotedMsg}${policyMsg}`, res.policyStatus === "DEBARRED" ? "warning" : "info");
        } else if (action === "reject-candidate") {
          await window.api.patch(`/shortlists/${encodeURIComponent(id)}/reject`, { reason: "Did not clear interview" });
          await refreshShortlistPage();
          showMessage("Candidate marked REJECTED; other drives remain open.", "info");
        } else if (action === "withdraw-offer") {
          if (!window.confirm("Withdraw this student's offer and promote next waitlisted candidate?")) return;
          const res = await window.api.patch(`/shortlists/${encodeURIComponent(id)}/withdraw`, {});
          await refreshShortlistPage();
          const promotedMsg = res.autoPromoted ? ` Auto-promoted ${res.autoPromoted.studentId} from waitlist!` : "";
          showMessage(`Offer withdrawn.${promotedMsg}`, "info");
        }
      } catch (err) {
        showMessage(err.message || "Action failed.", "danger");
      }
    });
  }

  const exportEligibleBtn = document.getElementById("exportEligibleCsvBtn");
  const sendEligibleBtn = document.getElementById("sendEligibleToHrBtn");
  const exportAllBtn = document.getElementById("exportAllShortlistsBtn");
  const shareListType = document.getElementById("shareListType");
  const shareCopyBtn = document.getElementById("shareCopySummaryBtn");
  const shareDownloadBtn = document.getElementById("shareDownloadCsvBtn");
  const shareMailtoBtn = document.getElementById("shareMailtoBtn");

  if (exportEligibleBtn) {
    exportEligibleBtn.addEventListener("click", async () => {
      if (!previewCompanyCode) {
        showMessage("Select a company drive first.", "warning");
        return;
      }
      await downloadCsvWithFeedback(
        `/companies/${encodeURIComponent(previewCompanyCode)}/export?type=eligible`,
        `${previewCompanyCode.toLowerCase()}-eligible-candidates.csv`
      );
    });
  }

  if (sendEligibleBtn) {
    sendEligibleBtn.addEventListener("click", async () => {
      if (!previewCompanyCode) {
        showMessage("Select a company drive first.", "warning");
        return;
      }
      await openShareCompanyModal(previewCompanyCode, "eligible");
    });
  }

  if (exportAllBtn) {
    exportAllBtn.addEventListener("click", async () => {
      await downloadCsvWithFeedback("/shortlists/export", "all-drives-shortlists.csv");
    });
  }

  if (shareListType) {
    shareListType.addEventListener("change", async () => {
      if (activeShareCompanyCode) {
        await buildCompanyShareSummary(activeShareCompanyCode, shareListType.value);
      }
    });
  }

  if (shareCopyBtn) {
    shareCopyBtn.addEventListener("click", async () => {
      const text = document.getElementById("shareSummaryPreview")?.value || "";
      try {
        await navigator.clipboard.writeText(text);
        showMessage("Candidate summary copied to clipboard.", "success");
      } catch {
        showMessage("Clipboard access unavailable — select and copy text from preview.", "warning");
      }
    });
  }

  if (shareDownloadBtn) {
    shareDownloadBtn.addEventListener("click", async () => {
      if (!activeShareCompanyCode) return;
      const type = document.getElementById("shareListType")?.value || "eligible";
      await downloadCsvWithFeedback(
        `/companies/${encodeURIComponent(activeShareCompanyCode)}/export?type=${encodeURIComponent(type)}`,
        `${activeShareCompanyCode.toLowerCase()}-${type}.csv`
      );
    });
  }

  if (shareMailtoBtn) {
    shareMailtoBtn.addEventListener("click", async () => {
      if (!activeShareCompanyCode) return;
      const type = document.getElementById("shareListType")?.value || "eligible";
      await downloadCsvWithFeedback(
        `/companies/${encodeURIComponent(activeShareCompanyCode)}/export?type=${encodeURIComponent(type)}`,
        `${activeShareCompanyCode.toLowerCase()}-${type}.csv`
      );
      const hrEmail = encodeURIComponent((document.getElementById("shareHrEmail")?.value || "").trim());
      const subject = encodeURIComponent(document.getElementById("shareEmailSubject")?.value || "Candidate List");
      const body = encodeURIComponent(document.getElementById("shareSummaryPreview")?.value || "");
      window.location.href = `mailto:${hrEmail}?subject=${subject}&body=${body}`;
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
