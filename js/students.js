/* Student Management frontend controller (Phase 2 + Superset-grade fields).
   All data is fetched from and persisted to MongoDB via window.api. */

"use strict";

let currentStudents = [];
let editModalInstance = null;
let auditModalInstance = null;
let searchDebounceTimer = null;

function createIdempotencyKey() {
  if (window.crypto && typeof window.crypto.randomUUID === "function") {
    return window.crypto.randomUUID();
  }
  return `stu_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function getApiClient() {
  if (!window.api) {
    throw new Error("Shared API client (window.api) is not loaded.");
  }
  return window.api;
}

function setLoadingState(isLoading) {
  const indicator = document.getElementById("studentsLoadingIndicator");
  if (indicator) {
    indicator.classList.toggle("d-none", !isLoading);
  }
}

function optionalNumber(id) {
  const el = document.getElementById(id);
  if (!el) return null;
  const raw = el.value.trim();
  return raw === "" ? null : Number(raw);
}

function readStudentForm() {
  const value = id => document.getElementById(id).value.trim();
  const numericIds = ["cgpa", "aptitude", "coding", "communication"];
  if (numericIds.some(id => value(id) === "")) {
    throw new Error("All marks and CGPA are required.");
  }

  return {
    id: value("studentId"),
    name: value("studentName"),
    department: value("department").toUpperCase(),
    currentSemester: optionalNumber("currentSemester"),
    cgpa: Number(value("cgpa")),
    activeBacklogs: value("activeBacklogs") === "" ? 0 : Number(value("activeBacklogs")),
    aptitude: Number(value("aptitude")),
    coding: Number(value("coding")),
    communication: Number(value("communication")),
    tenthPercent: optionalNumber("tenthPercent"),
    twelfthPercent: optionalNumber("twelfthPercent"),
    placementStatus: value("placementStatus") || "ELIGIBLE_POOL",
    preferredLocations: value("preferredLocations")
      ? value("preferredLocations").split(",").map(s => s.trim()).filter(Boolean)
      : []
  };
}

function readEditForm() {
  const value = id => document.getElementById(id).value.trim();
  const numericIds = ["editCgpa", "editAptitude", "editCoding", "editCommunication"];
  if (numericIds.some(id => value(id) === "")) {
    throw new Error("All marks and CGPA are required.");
  }

  return {
    name: value("editStudentName"),
    department: value("editDepartment").toUpperCase(),
    currentSemester: optionalNumber("editCurrentSemester"),
    cgpa: Number(value("editCgpa")),
    activeBacklogs: value("editActiveBacklogs") === "" ? 0 : Number(value("editActiveBacklogs")),
    aptitude: Number(value("editAptitude")),
    coding: Number(value("editCoding")),
    communication: Number(value("editCommunication")),
    tenthPercent: optionalNumber("editTenthPercent"),
    twelfthPercent: optionalNumber("editTwelfthPercent"),
    placementStatus: value("editPlacementStatus") || "ELIGIBLE_POOL",
    preferredLocations: value("editPreferredLocations")
      ? value("editPreferredLocations").split(",").map(s => s.trim()).filter(Boolean)
      : []
  };
}

function validateStudentInput(student, { partial = false } = {}) {
  if (!partial && !/^\d+$/.test(student.id)) {
    return "Student ID must contain only digits.";
  }
  if (!student.name || !student.department) {
    return "Name and department are required.";
  }
  if (!Number.isFinite(student.cgpa) || student.cgpa < 0 || student.cgpa > 10) {
    return "CGPA must be between 0 and 10.";
  }
  if (!Number.isInteger(student.activeBacklogs) || student.activeBacklogs < 0) {
    return "Active backlogs must be a whole number of 0 or more.";
  }
  if (student.currentSemester !== null && (!Number.isInteger(student.currentSemester) || student.currentSemester < 1 || student.currentSemester > 8)) {
    return "Current semester must be between 1 and 8.";
  }
  for (const key of ["aptitude", "coding", "communication"]) {
    if (!Number.isInteger(student[key]) || student[key] < 0 || student[key] > 100) {
      const label = key.charAt(0).toUpperCase() + key.slice(1);
      return `${label} must be a whole number between 0 and 100.`;
    }
  }
  for (const [label, val] of [["10th %", student.tenthPercent], ["12th %", student.twelfthPercent]]) {
    if (val !== null && (!Number.isFinite(val) || val < 0 || val > 100)) {
      return `${label} must be between 0 and 100.`;
    }
  }
  return "";
}

function createStudentCell(value) {
  const cell = document.createElement("td");
  cell.textContent = String(value);
  return cell;
}

function renderStudentsTable(students, query = "") {
  const tbody = document.getElementById("studentTableBody");
  if (!tbody) return;

  tbody.replaceChildren();

  if (!Array.isArray(students) || students.length === 0) {
    const emptyRow = document.createElement("tr");
    const emptyCell = document.createElement("td");
    emptyCell.colSpan = 11;
    emptyCell.className = "text-center text-muted py-4";
    emptyCell.textContent = query.trim()
      ? "No matching students found."
      : "No student records available.";
    emptyRow.appendChild(emptyCell);
    tbody.appendChild(emptyRow);
    return;
  }

  students.forEach(student => {
    const row = document.createElement("tr");
    const schoolSummary = `${student.tenthPercent ?? "—"} / ${student.twelfthPercent ?? "—"}`;
    row.append(
      createStudentCell(student.id),
      createStudentCell(student.name),
      createStudentCell(student.department),
      createStudentCell(student.cgpa),
      createStudentCell(student.activeBacklogs ?? 0),
      createStudentCell(student.aptitude),
      createStudentCell(student.coding),
      createStudentCell(student.communication),
      createStudentCell(schoolSummary)
    );

    const statusCell = document.createElement("td");
    if (student.placementStatus === "DEBARRED") {
      const debBadge = document.createElement("span");
      debBadge.className = "status-badge badge-ineligible";
      debBadge.textContent = `DEBARRED (${student.declineCount ?? 0} declines)`;
      statusCell.appendChild(debBadge);
    } else if (student.placementStatus === "OPTED_OUT") {
      const optBadge = document.createElement("span");
      optBadge.className = "status-badge badge-warning";
      optBadge.textContent = "OPTED OUT";
      statusCell.appendChild(optBadge);
    } else if (student.offer) {
      const offerBadge = document.createElement("span");
      const isPlaced = student.offer.status === "ACCEPTED" || student.offer.status === "SELECTED";
      offerBadge.className = isPlaced ? "status-badge badge-eligible" : "status-badge badge-warning";
      const extraOffers = Array.isArray(student.activeOffers) && student.activeOffers.length > 1
        ? ` (+${student.activeOffers.length - 1})`
        : "";
      offerBadge.textContent = isPlaced
        ? `Placed: ${student.offer.companyName}`
        : `Offered: ${student.offer.companyName}${extraOffers}`;
      statusCell.appendChild(offerBadge);
    } else {
      const badge = document.createElement("span");
      const isEligible = Boolean(student.eligible);
      badge.className = isEligible ? "status-badge badge-eligible" : "status-badge badge-ineligible";
      badge.textContent = isEligible ? "Eligible" : "Not Eligible";
      if (!isEligible && Array.isArray(student.reasons) && student.reasons.length > 0) {
        badge.title = student.reasons.join(", ");
      }
      statusCell.appendChild(badge);
    }
    if (student.shortlistedCount > 0 && (!student.offer || student.offer.status === "OFFERED")) {
      const slBadge = document.createElement("span");
      slBadge.className = "status-badge badge-warning";
      slBadge.textContent = `Shortlisted (${student.shortlistedCount})`;
      statusCell.appendChild(slBadge);
    }
    row.appendChild(statusCell);

    const actionCell = document.createElement("td");
    actionCell.className = "text-end";
    const group = document.createElement("div");
    group.className = "student-actions-group";

    const editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.className = "btn btn-sm btn-outline-primary btn-table-action";
    editBtn.dataset.action = "edit";
    editBtn.dataset.id = student.id;
    editBtn.textContent = "Edit";

    const auditBtn = document.createElement("button");
    auditBtn.type = "button";
    auditBtn.className = "btn btn-sm btn-outline-secondary btn-table-action";
    auditBtn.dataset.action = "audit";
    auditBtn.dataset.id = student.id;
    auditBtn.textContent = "Audit";

    const deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.className = "btn btn-sm btn-outline-danger btn-table-action";
    deleteBtn.dataset.action = "delete";
    deleteBtn.dataset.id = student.id;
    deleteBtn.textContent = "Delete";

    group.append(editBtn, auditBtn, deleteBtn);
    actionCell.appendChild(group);
    row.appendChild(actionCell);

    tbody.appendChild(row);
  });
}

async function fetchAndRenderStudents() {
  const searchInput = document.getElementById("studentSearch");
  const query = searchInput ? searchInput.value.trim() : "";

  try {
    setLoadingState(true);
    const api = getApiClient();
    const students = await api.get(`/students${query ? `?search=${encodeURIComponent(query)}` : ""}`);
    currentStudents = Array.isArray(students) ? students : [];
    renderStudentsTable(currentStudents, query);
    return true;
  } catch (error) {
    renderStudentsTable([], query);
    if (typeof showMessage === "function") {
      showMessage(error.message || "Unable to load student records.", "danger");
    }
    return false;
  } finally {
    setLoadingState(false);
  }
}

async function handleStudentSubmit(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const submitBtn = document.getElementById("addStudentBtn");
  const searchInput = document.getElementById("studentSearch");

  try {
    const newStudent = readStudentForm();
    const validationError = validateStudentInput(newStudent, { partial: false });
    if (validationError) {
      showMessage(validationError, "danger");
      return;
    }

    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = "Saving...";
    }

    const api = getApiClient();
    await api.post("/students", newStudent, { idempotencyKey: createIdempotencyKey() });

    form.reset();
    document.getElementById("activeBacklogs").value = "0";
    if (searchInput) searchInput.value = "";

    await fetchAndRenderStudents();
    showMessage(`Student "${newStudent.name}" (ID: ${newStudent.id}) added successfully.`, "success");
  } catch (error) {
    showMessage(error.message || "Unable to save student record.", "danger");
  } finally {
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = "Add Student";
    }
  }
}

function openEditStudentModal(studentId) {
  const student = currentStudents.find(item => item.id === studentId);
  if (!student) return;

  document.getElementById("editStudentId").value = student.id;
  document.getElementById("editStudentName").value = student.name;
  document.getElementById("editDepartment").value = student.department;
  document.getElementById("editCurrentSemester").value = student.currentSemester ?? "";
  document.getElementById("editCgpa").value = student.cgpa;
  document.getElementById("editActiveBacklogs").value = student.activeBacklogs ?? 0;
  document.getElementById("editPlacementStatus").value = student.placementStatus || "ELIGIBLE_POOL";
  document.getElementById("editAptitude").value = student.aptitude;
  document.getElementById("editCoding").value = student.coding;
  document.getElementById("editCommunication").value = student.communication;
  document.getElementById("editTenthPercent").value = student.tenthPercent ?? "";
  document.getElementById("editTwelfthPercent").value = student.twelfthPercent ?? "";
  const prefEl = document.getElementById("editPreferredLocations");
  if (prefEl) {
    prefEl.value = Array.isArray(student.preferredLocations) ? student.preferredLocations.join(", ") : "";
  }

  if (!editModalInstance && window.bootstrap) {
    editModalInstance = new window.bootstrap.Modal(document.getElementById("editStudentModal"));
  }
  if (editModalInstance) editModalInstance.show();
}

async function handleEditStudentSubmit(event) {
  event.preventDefault();
  const id = document.getElementById("editStudentId").value.trim();
  const saveBtn = document.getElementById("saveEditStudentBtn");

  try {
    const updates = readEditForm();
    const validationError = validateStudentInput(updates, { partial: true });
    if (validationError) {
      showMessage(validationError, "danger");
      return;
    }

    if (saveBtn) {
      saveBtn.disabled = true;
      saveBtn.textContent = "Saving...";
    }

    const api = getApiClient();
    await api.patch(`/students/${encodeURIComponent(id)}`, updates);

    if (editModalInstance) editModalInstance.hide();
    await fetchAndRenderStudents();
    showMessage(`Student "${updates.name}" (ID: ${id}) updated and re-evaluated.`, "success");
  } catch (error) {
    showMessage(error.message || "Unable to update student record.", "danger");
  } finally {
    if (saveBtn) {
      saveBtn.disabled = false;
      saveBtn.textContent = "Save Changes";
    }
  }
}

async function openAuditModal(studentId) {
  try {
    const api = getApiClient();
    const logs = await api.get(`/auditlogs?recordId=${encodeURIComponent(studentId)}`);
    document.getElementById("auditModalLabel").textContent = `Audit Trail — Student ${studentId}`;

    const tbody = document.getElementById("auditTableBody");
    tbody.replaceChildren();

    if (!Array.isArray(logs) || logs.length === 0) {
      const tr = document.createElement("tr");
      const td = document.createElement("td");
      td.colSpan = 3;
      td.className = "text-center text-muted py-3";
      td.textContent = "No audit records found.";
      tr.appendChild(td);
      tbody.appendChild(tr);
    } else {
      logs.forEach(entry => {
        const row = document.createElement("tr");
        const timeCell = createStudentCell(new Date(entry.time).toLocaleString());
        const actionCell = document.createElement("td");
        const badge = document.createElement("span");
        badge.className = "status-badge badge-eligible";
        badge.textContent = entry.action;
        actionCell.appendChild(badge);
        const detailCell = createStudentCell(
          entry.action === "UPDATE"
            ? `CGPA: ${entry.oldValue?.cgpa ?? "—"} -> ${entry.newValue?.cgpa ?? "—"}, Backlogs: ${entry.oldValue?.activeBacklogs ?? 0} -> ${entry.newValue?.activeBacklogs ?? 0}`
            : `${entry.action} (${entry.collection})`
        );
        row.append(timeCell, actionCell, detailCell);
        tbody.appendChild(row);
      });
    }

    if (!auditModalInstance && window.bootstrap) {
      auditModalInstance = new window.bootstrap.Modal(document.getElementById("auditModal"));
    }
    if (auditModalInstance) auditModalInstance.show();
  } catch (error) {
    showMessage(error.message || "Unable to fetch audit logs.", "danger");
  }
}

function parseBulkRows(rawText) {
  const trimmed = rawText.trim();
  if (!trimmed) throw new Error("Enter JSON or CSV student rows first.");
  if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
    const parsed = JSON.parse(trimmed);
    const list = Array.isArray(parsed) ? parsed : parsed && parsed.students;
    if (!Array.isArray(list)) throw new Error("JSON bulk import must be an array or { students: [...] }.");
    return list;
  }
  const lines = trimmed.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const rows = [];
  for (let i = 0; i < lines.length; i++) {
    const cols = lines[i].split(",").map(c => c.trim());
    if (i === 0 && /^(id|studentid)$/i.test(cols[0])) continue;
    if (cols.length < 7) {
      throw new Error(`CSV row ${i + 1} needs 7 columns: id,name,department,cgpa,aptitude,coding,communication`);
    }
    rows.push({
      id: cols[0],
      name: cols[1],
      department: cols[2],
      cgpa: Number(cols[3]),
      aptitude: Number(cols[4]),
      coding: Number(cols[5]),
      communication: Number(cols[6]),
      activeBacklogs: cols[7] !== undefined && cols[7] !== "" ? Number(cols[7]) : 0
    });
  }
  return rows;
}

async function handleBulkImport() {
  const input = document.getElementById("bulkImportInput");
  const wrap = document.getElementById("bulkImportResultWrap");
  const summary = document.getElementById("bulkImportSummary");
  const rejectedBody = document.getElementById("bulkRejectedTableBody");

  try {
    const rows = parseBulkRows(input.value);
    const api = getApiClient();
    const result = await api.post("/students/import", { students: rows }, { idempotencyKey: createIdempotencyKey() });

    wrap.classList.remove("d-none");
    summary.textContent = `Bulk Import Result: ${result.added} added, ${result.rejected.length} rejected`;
    rejectedBody.replaceChildren();

    if (result.rejected.length === 0) {
      const tr = document.createElement("tr");
      const td = document.createElement("td");
      td.colSpan = 2;
      td.className = "text-center text-muted";
      td.textContent = "All rows imported cleanly!";
      tr.appendChild(td);
      rejectedBody.appendChild(tr);
    } else {
      result.rejected.forEach(item => {
        const row = document.createElement("tr");
        const idCell = createStudentCell(item.id);
        const reasonCell = document.createElement("td");
        const badge = document.createElement("span");
        badge.className = "status-badge badge-ineligible";
        badge.textContent = item.reason;
        reasonCell.appendChild(badge);
        row.append(idCell, reasonCell);
        rejectedBody.appendChild(row);
      });
    }

    await fetchAndRenderStudents();
    showMessage(`Bulk import finished: ${result.added} added, ${result.rejected.length} rejected.`, result.added > 0 ? "success" : "warning");
  } catch (error) {
    showMessage(error.message || "Bulk import failed.", "danger");
  }
}

async function handleTableActionClick(event) {
  const button = event.target.closest("button[data-action]");
  if (!button) return;

  const { action, id } = button.dataset;
  if (action === "edit") {
    openEditStudentModal(id);
    return;
  }
  if (action === "audit") {
    await openAuditModal(id);
    return;
  }
  if (action === "delete") {
    if (!window.confirm(`Are you sure you want to soft-delete student ID ${id}?`)) return;
    try {
      button.disabled = true;
      const api = getApiClient();
      await api.delete(`/students/${encodeURIComponent(id)}`);
      await fetchAndRenderStudents();
      showMessage(`Student ID ${id} soft-deleted.`, "success");
    } catch (error) {
      button.disabled = false;
      showMessage(error.message || "Unable to delete student record.", "danger");
    }
  }
}

function initStudentsPage() {
  if (document.body.dataset.page !== "students") return;

  const studentForm = document.getElementById("studentForm");
  const editStudentForm = document.getElementById("editStudentForm");
  const studentSearch = document.getElementById("studentSearch");
  const tbody = document.getElementById("studentTableBody");
  const loadSampleBtn = document.getElementById("loadSampleImportBtn");
  const runBulkBtn = document.getElementById("runBulkImportBtn");

  if (studentForm) studentForm.addEventListener("submit", handleStudentSubmit);
  if (editStudentForm) editStudentForm.addEventListener("submit", handleEditStudentSubmit);
  if (studentSearch) {
    studentSearch.addEventListener("input", () => {
      clearTimeout(searchDebounceTimer);
      searchDebounceTimer = setTimeout(fetchAndRenderStudents, 200);
    });
  }
  if (tbody) tbody.addEventListener("click", handleTableActionClick);

  if (loadSampleBtn) {
    loadSampleBtn.addEventListener("click", () => {
      document.getElementById("bulkImportInput").value = JSON.stringify(
        [
          { id: "107", name: "Vikram", department: "CSE", cgpa: 11, aptitude: 70, coding: 70, communication: 70 },
          { id: "101", name: "Anil", department: "ECE", cgpa: 8.0, aptitude: 70, coding: 70, communication: 70 }
        ],
        null,
        2
      );
    });
  }
  if (runBulkBtn) {
    runBulkBtn.addEventListener("click", handleBulkImport);
  }

  if (window.StudentMigration && typeof window.StudentMigration.initMigrationUI === "function") {
    window.StudentMigration.initMigrationUI(fetchAndRenderStudents);
  }

  window.addEventListener("pageshow", fetchAndRenderStudents);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") fetchAndRenderStudents();
  });

  fetchAndRenderStudents();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initStudentsPage);
} else {
  initStudentsPage();
}
