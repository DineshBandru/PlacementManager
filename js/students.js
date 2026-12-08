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

function validateStudent(student, students) {
  if (!/^\d+$/.test(student.id)) {
    return "Student ID must contain only digits.";
  }
  if (students.some(existing => existing.id === student.id)) {
    return "Student ID already exists.";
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

function renderStudents() {
  const tbody = document.getElementById("studentTableBody");
  if (!tbody) return false;

  try {
    const searchInput = document.getElementById("studentSearch");
    const query = searchInput ? searchInput.value : "";
    const students = getStudents();
    const filteredStudents = searchStudents(students, query);

    tbody.replaceChildren();

    if (filteredStudents.length === 0) {
      const emptyRow = document.createElement("tr");
      const emptyCell = document.createElement("td");
      emptyCell.colSpan = 8;
      emptyCell.className = "text-center text-muted py-4";
      emptyCell.textContent = query.trim()
        ? "No matching students found."
        : "No student records available.";
      emptyRow.appendChild(emptyCell);
      tbody.appendChild(emptyRow);
      return true;
    }

    filteredStudents.forEach(student => {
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
      const { eligible } = getEligibility(student);
      badge.className = eligible ? "status-badge badge-eligible" : "status-badge badge-ineligible";
      badge.textContent = eligible ? "Eligible" : "Not Eligible";
      statusCell.appendChild(badge);
      row.appendChild(statusCell);

      tbody.appendChild(row);
    });

    return true;
  } catch (error) {
    tbody.replaceChildren();
    if (typeof showMessage === "function") {
      showMessage(error.message || "Unable to load student records.", "danger");
    }
    return false;
  }
}

function handleStudentSubmit(event) {
  event.preventDefault();

  const form = event.currentTarget;
  const searchInput = document.getElementById("studentSearch");

  try {
    const newStudent = readStudentForm();
    const students = getStudents();
    const validationError = validateStudent(newStudent, students);

    if (validationError) {
      showMessage(validationError, "danger");
      return;
    }

    saveStudents([...students, newStudent]);
    form.reset();
    if (searchInput) {
      searchInput.value = "";
    }

    const rendered = renderStudents();
    if (rendered) {
      showMessage(`Student "${newStudent.name}" (ID: ${newStudent.id}) added successfully.`, "success");
    }
  } catch (error) {
    showMessage(error.message || "Unable to save student record.", "danger");
  }
}

if (document.body.dataset.page === "students") {
  const studentForm = document.getElementById("studentForm");
  const studentSearch = document.getElementById("studentSearch");

  if (studentForm) {
    studentForm.addEventListener("submit", handleStudentSubmit);
  }
  if (studentSearch) {
    studentSearch.addEventListener("input", renderStudents);
  }

  window.addEventListener("pageshow", renderStudents);
  window.addEventListener("storage", renderStudents);

  renderStudents();
}
