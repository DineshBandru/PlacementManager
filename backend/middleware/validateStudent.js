"use strict";

const AppError = require("../utils/AppError");

const PLACEMENT_STATUSES = ["ELIGIBLE_POOL", "OPTED_OUT", "DEBARRED"];

const ALLOWED_CREATE_FIELDS = [
  "id",
  "name",
  "department",
  "currentSemester",
  "cgpa",
  "activeBacklogs",
  "aptitude",
  "coding",
  "communication",
  "tenthPercent",
  "twelfthPercent",
  "placementStatus",
  "preferredLocations"
];

const ALLOWED_UPDATE_FIELDS = [
  "name",
  "department",
  "currentSemester",
  "cgpa",
  "activeBacklogs",
  "aptitude",
  "coding",
  "communication",
  "tenthPercent",
  "twelfthPercent",
  "placementStatus",
  "preferredLocations"
];

function parseFiniteNumber(value) {
  if (value === null || value === undefined || value === "" || typeof value === "boolean") {
    return NaN;
  }
  const num = Number(value);
  return Number.isFinite(num) ? num : NaN;
}

/**
 * Normalize and validate a student payload (static 10th/12th + dynamic sem-to-sem B.Tech fields).
 * Returns { error: string | null, data?: object }.
 */
function normalizeStudentPayload(raw, { partial = false, importMode = false } = {}) {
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
      return { error: importMode ? "CGPA must be 0 to 10" : "CGPA must be between 0 and 10." };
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

  if (raw.activeBacklogs !== undefined) {
    const backlogs = parseFiniteNumber(raw.activeBacklogs);
    if (!Number.isInteger(backlogs) || backlogs < 0) {
      return { error: "Active backlogs must be a whole number of 0 or more." };
    }
    normalized.activeBacklogs = backlogs;
  } else if (!partial) {
    normalized.activeBacklogs = 0;
  }

  if (raw.currentSemester !== undefined) {
    if (raw.currentSemester === null || raw.currentSemester === "") {
      normalized.currentSemester = null;
    } else {
      const sem = parseFiniteNumber(raw.currentSemester);
      if (!Number.isInteger(sem) || sem < 1 || sem > 8) {
        return { error: "Current semester must be a whole number between 1 and 8." };
      }
      normalized.currentSemester = sem;
    }
  }

  for (const pctField of ["tenthPercent", "twelfthPercent"]) {
    if (raw[pctField] !== undefined) {
      if (raw[pctField] === null || raw[pctField] === "") {
        normalized[pctField] = null;
      } else {
        const pct = parseFiniteNumber(raw[pctField]);
        if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
          return { error: `${pctField} must be between 0 and 100.` };
        }
        normalized[pctField] = pct;
      }
    }
  }

  if (raw.placementStatus !== undefined) {
    const status = String(raw.placementStatus).trim().toUpperCase();
    if (!PLACEMENT_STATUSES.includes(status)) {
      return { error: `placementStatus must be one of: ${PLACEMENT_STATUSES.join(", ")}` };
    }
    normalized.placementStatus = status;
  } else if (!partial) {
    normalized.placementStatus = "ELIGIBLE_POOL";
  }

  if (raw.preferredLocations !== undefined) {
    const list = Array.isArray(raw.preferredLocations)
      ? raw.preferredLocations
      : String(raw.preferredLocations).split(",");
    normalized.preferredLocations = list.map(loc => String(loc).trim()).filter(Boolean);
  } else if (!partial) {
    normalized.preferredLocations = [];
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
    return next(new AppError(error, 400, "VALIDATION_ERROR"));
  }
  req.validatedStudent = data;
  return next();
}

function validateUpdateStudent(req, res, next) {
  if (req.body && Object.prototype.hasOwnProperty.call(req.body, "id")) {
    return next(new AppError("Student ID is immutable and cannot be updated.", 400, "VALIDATION_ERROR"));
  }
  const candidate = pickFields(req.body, ALLOWED_UPDATE_FIELDS);
  const { error, data } = normalizeStudentPayload(candidate, { partial: true });
  if (error) {
    return next(new AppError(error, 400, "VALIDATION_ERROR"));
  }
  req.validatedStudentUpdate = data;
  return next();
}

module.exports = {
  PLACEMENT_STATUSES,
  normalizeStudentPayload,
  validateCreateStudent,
  validateUpdateStudent
};
