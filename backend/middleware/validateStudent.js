const AppError = require("../utils/AppError");

const ALLOWED_CREATE_FIELDS = [
  "id",
  "name",
  "department",
  "cgpa",
  "aptitude",
  "coding",
  "communication"
];

const ALLOWED_UPDATE_FIELDS = [
  "name",
  "department",
  "cgpa",
  "aptitude",
  "coding",
  "communication"
];

function parseFiniteNumber(value) {
  if (value === null || value === undefined || value === "" || typeof value === "boolean") {
    return NaN;
  }
  const num = Number(value);
  return Number.isFinite(num) ? num : NaN;
}

/**
 * Normalize and validate a student payload.
 * Returns { error: string | null, data?: object }.
 */
function normalizeStudentPayload(raw, { partial = false } = {}) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { error: "Request body must be a JSON object." };
  }

  if (partial && raw.id !== undefined) {
    return { error: "Student ID cannot be modified." };
  }

  const normalized = {};

  if (!partial) {
    const id = String(raw.id ?? "").trim();
    if (!/^\d+$/.test(id)) {
      return { error: "Student ID must contain only digits." };
    }
    normalized.id = id;
  }

  if (!partial || raw.name !== undefined) {
    const name = typeof raw.name === "string" ? raw.name.trim() : "";
    if (!name) {
      return { error: "Name is required." };
    }
    normalized.name = name;
  }

  if (!partial || raw.department !== undefined) {
    const department = typeof raw.department === "string" ? raw.department.trim().toUpperCase() : "";
    if (!department) {
      return { error: "Department is required." };
    }
    normalized.department = department;
  }

  if (!partial || raw.cgpa !== undefined) {
    const cgpa = parseFiniteNumber(raw.cgpa);
    if (!Number.isFinite(cgpa) || cgpa < 0 || cgpa > 10) {
      return { error: "CGPA must be between 0 and 10." };
    }
    normalized.cgpa = cgpa;
  }

  for (const field of ["aptitude", "coding", "communication"]) {
    if (!partial || raw[field] !== undefined) {
      const score = parseFiniteNumber(raw[field]);
      if (!Number.isInteger(score) || score < 0 || score > 100) {
        const label = field.charAt(0).toUpperCase() + field.slice(1);
        return { error: `${label} must be a whole number between 0 and 100.` };
      }
      normalized[field] = score;
    }
  }

  if (partial && Object.keys(normalized).length === 0) {
    return { error: `Provide at least one updatable field (${ALLOWED_UPDATE_FIELDS.join(", ")}).` };
  }

  return { error: null, data: normalized };
}

function pickFields(obj, allowedKeys) {
  const picked = {};
  for (const key of allowedKeys) {
    if (obj && Object.prototype.hasOwnProperty.call(obj, key)) {
      picked[key] = obj[key];
    }
  }
  return picked;
}

function validateCreateStudent(req, res, next) {
  const candidate = pickFields(req.body, ALLOWED_CREATE_FIELDS);
  const { error, data } = normalizeStudentPayload(candidate, { partial: false });
  if (error) {
    return next(new AppError(400, "VALIDATION_ERROR", error));
  }
  req.validatedStudent = data;
  return next();
}

function validateUpdateStudent(req, res, next) {
  if (req.body && Object.prototype.hasOwnProperty.call(req.body, "id")) {
    return next(new AppError(400, "VALIDATION_ERROR", "Student ID is immutable and cannot be updated."));
  }
  const candidate = pickFields(req.body, ALLOWED_UPDATE_FIELDS);
  const { error, data } = normalizeStudentPayload(candidate, { partial: true });
  if (error) {
    return next(new AppError(400, "VALIDATION_ERROR", error));
  }
  req.validatedStudentUpdate = data;
  return next();
}

module.exports = {
  normalizeStudentPayload,
  validateCreateStudent,
  validateUpdateStudent
};
