/* Student Management frontend controller (Developer 2, Phase 2).
   All data is fetched from and persisted to MongoDB via window.api. */

"use strict";

let currentStudents = [];
let editModalInstance = null;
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
    cgpa: Number(value("cgpa")),
    aptitude: Number(value("aptitude")),
    coding: Number(value("coding")),
    communication: Number(value("communication"))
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
    cgpa: Number(value("editCgpa")),
    aptitude: Number(value("editAptitude")),
    coding: Number(value("editCoding")),
    communication: Number(value("editCommunication"))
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
  for (const key of ["aptitude", "coding", "communication"]) {
    if (!Number.isInteger(student[key]) || student[key] < 0 || student[key] > 100) {
      const label = key.charAt(0).toUpperCase() + key.slice(1);
      return `${label} must be a whole number between 0 and 100.`;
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
    emptyCell.colSpan = 9;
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
    row.appendChild(createStudentCell(student.id));
    row.appendChild(createStudentCell(student.name));
    row.appendChild(createStudentCell(student.department));
    row.appendChild(createStudentCell(student.cgpa));
    row.appendChild(createStudentCell(student.aptitude));
    row.appendChild(createStudentCell(student.coding));
    row.appendChild(createStudentCell(student.communication));

    const statusCell = document.createElement("td");
    const badge = document.createElement("span");
    const isEligible = Boolean(student.eligible);
    badge.className = isEligible ? "status-badge badge-eligible" : "status-badge badge-ineligible";
    badge.textContent = isEligible ? "Eligible" : "Not Eligible";
    if (!isEligible && Array.isArray(student.reasons) && student.reasons.length > 0) {
      badge.title = student.reasons.join(", ");
    }
    statusCell.appendChild(badge);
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

    const deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.className = "btn btn-sm btn-outline-danger btn-table-action";
    deleteBtn.dataset.action = "delete";
    deleteBtn.dataset.id = student.id;
    deleteBtn.textContent = "Delete";

    group.append(editBtn, deleteBtn);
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
    const students = typeof api.getStudents === "function"
      ? await api.getStudents(query)
      : await api.get(`/students${query ? `?search=${encodeURIComponent(query)}` : ""}`);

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
    const idempotencyKey = createIdempotencyKey();
    if (typeof api.createStudent === "function") {
      await api.createStudent(newStudent, idempotencyKey);
    } else {
      await api.post("/students", newStudent, { headers: { "Idempotency-Key": idempotencyKey } });
    }

    form.reset();
    if (searchInput) {
      searchInput.value = "";
    }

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
  document.getElementById("editCgpa").value = student.cgpa;
  document.getElementById("editAptitude").value = student.aptitude;
  document.getElementById("editCoding").value = student.coding;
  document.getElementById("editCommunication").value = student.communication;

  if (!editModalInstance && window.bootstrap) {
    editModalInstance = new window.bootstrap.Modal(document.getElementById("editStudentModal"));
  }
  if (editModalInstance) {
    editModalInstance.show();
  }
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
    if (typeof api.updateStudent === "function") {
      await api.updateStudent(id, updates);
    } else {
      await api.patch(`/students/${encodeURIComponent(id)}`, updates);
    }

    if (editModalInstance) {
      editModalInstance.hide();
    }
    await fetchAndRenderStudents();
    showMessage(`Student "${updates.name}" (ID: ${id}) updated successfully.`, "success");
  } catch (error) {
    showMessage(error.message || "Unable to update student record.", "danger");
  } finally {
    if (saveBtn) {
      saveBtn.disabled = false;
      saveBtn.textContent = "Save Changes";
    }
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

  if (action === "delete") {
    const confirmed = window.confirm(`Are you sure you want to delete student ID ${id}?`);
    if (!confirmed) return;

    try {
      button.disabled = true;
      const api = getApiClient();
      if (typeof api.deleteStudent === "function") {
        await api.deleteStudent(id);
      } else {
        await api.delete(`/students/${encodeURIComponent(id)}`);
      }
      await fetchAndRenderStudents();
      showMessage(`Student ID ${id} deleted.`, "success");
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

  if (studentForm) {
    studentForm.addEventListener("submit", handleStudentSubmit);
  }
  if (editStudentForm) {
    editStudentForm.addEventListener("submit", handleEditStudentSubmit);
  }
  if (studentSearch) {
    studentSearch.addEventListener("input", () => {
      clearTimeout(searchDebounceTimer);
      searchDebounceTimer = setTimeout(fetchAndRenderStudents, 200);
    });
  }
  if (tbody) {
    tbody.addEventListener("click", handleTableActionClick);
  }

  if (window.StudentMigration && typeof window.StudentMigration.initMigrationUI === "function") {
    window.StudentMigration.initMigrationUI(fetchAndRenderStudents);
  }

  window.addEventListener("pageshow", fetchAndRenderStudents);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      fetchAndRenderStudents();
    }
  });

  fetchAndRenderStudents();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initStudentsPage);
} else {
  initStudentsPage();
}
