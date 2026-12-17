// backend/services/eligibilityService.js
// Centralized eligibility and ranking business logic (Phase 2 Part B + Superset rules)

const CRITERIA = Object.freeze({
  cgpa: 7.0,
  aptitude: 60,
  coding: 50,
  communication: 50
});

const SUPERSET_DEFAULTS = Object.freeze({
  maxBacklogs: 0,
  minTenth: 0,
  minTwelfth: 0
});

const DEFAULT_WEIGHTS = Object.freeze({
  aptitude: 0.30,
  coding: 0.40,
  communication: 0.30
});

/**
 * Evaluate a student against base criteria or a specific company's criteria.
 * Checks static (10th/12th) and dynamic sem-to-sem (CGPA, backlogs, test scores) fields.
 */
function getEligibility(student, company = null) {
  const reasons = [];
  const criteria = (company && company.criteria) || CRITERIA;

  if (student.placementStatus && student.placementStatus !== "ELIGIBLE_POOL") {
    reasons.push(`Placement status: ${student.placementStatus}`);
  }

  const minCgpa = Number(criteria.cgpa ?? CRITERIA.cgpa);
  if (Number(student.cgpa) < minCgpa) {
    reasons.push(`CGPA below ${minCgpa.toFixed(1)}`);
  }

  const minApt = Number(criteria.aptitude ?? CRITERIA.aptitude);
  if (Number(student.aptitude) < minApt) {
    reasons.push(`Aptitude below ${minApt}`);
  }

  const minCod = Number(criteria.coding ?? CRITERIA.coding);
  if (Number(student.coding) < minCod) {
    reasons.push(`Coding below ${minCod}`);
  }

  const minComm = Number(criteria.communication ?? CRITERIA.communication);
  if (Number(student.communication) < minComm) {
    reasons.push(`Communication below ${minComm}`);
  }

  const maxBacklogs = Number(criteria.maxBacklogs ?? SUPERSET_DEFAULTS.maxBacklogs);
  const studentBacklogs = Number(student.activeBacklogs ?? 0);
  if (studentBacklogs > maxBacklogs) {
    reasons.push(`Active backlogs (${studentBacklogs}) exceed max (${maxBacklogs})`);
  }

  const allowedDepartments = Array.isArray(criteria.allowedDepartments)
    ? criteria.allowedDepartments.map(d => String(d).trim().toUpperCase()).filter(Boolean)
    : [];
  if (allowedDepartments.length > 0 && !allowedDepartments.includes(String(student.department || "").toUpperCase())) {
    reasons.push(`Department ${student.department} not eligible`);
  }

  const minTenth = Number(criteria.minTenth ?? 0);
  if (minTenth > 0 && (student.tenthPercent === null || student.tenthPercent === undefined || Number(student.tenthPercent) < minTenth)) {
    reasons.push(`10th percentage below ${minTenth}%`);
  }

  const minTwelfth = Number(criteria.minTwelfth ?? 0);
  if (minTwelfth > 0 && (student.twelfthPercent === null || student.twelfthPercent === undefined || Number(student.twelfthPercent) < minTwelfth)) {
    reasons.push(`12th percentage below ${minTwelfth}%`);
  }

  return {
    eligible: reasons.length === 0,
    reasons
  };
}

/**
 * Calculate performance score for an eligible student (rounded cleanly to 2 decimals).
 */
function calculateScore(student, company = null) {
  if (!getEligibility(student, company).eligible) {
    return null;
  }

  const weights = (company && company.weights) || DEFAULT_WEIGHTS;
  const raw =
    Number(student.aptitude) * Number(weights.aptitude) +
    Number(student.coding) * Number(weights.coding) +
    Number(student.communication) * Number(weights.communication);

  return Math.round(raw * 100) / 100;
}

/**
 * Phase 2 tie-breaker: score DESC, cgpa DESC, student id ASC.
 */
function compareCandidates(a, b) {
  if (b.score !== a.score) return b.score - a.score;
  if (Number(b.cgpa) !== Number(a.cgpa)) return Number(b.cgpa) - Number(a.cgpa);

  const aId = String(a.id ?? "");
  const bId = String(b.id ?? "");
  const aNum = Number(aId);
  const bNum = Number(bId);
  if (Number.isFinite(aNum) && Number.isFinite(bNum) && aNum !== bNum) {
    return aNum - bNum;
  }
  return aId.localeCompare(bId);
}

/**
 * Get ranked eligible students (against base criteria or a specific company).
 */
function getRankedStudents(students, company = null) {
  return students
    .filter(s => !s.isDeleted && getEligibility(s, company).eligible)
    .map(s => {
      const plainStudent = s.toObject ? s.toObject() : { ...s };
      return {
        ...plainStudent,
        score: calculateScore(s, company)
      };
    })
    .sort(compareCandidates)
    .map((s, index) => ({
      ...s,
      rank: index + 1
    }));
}

/**
 * Get ineligible students with all failure reasons.
 */
function getIneligibleStudents(students, company = null) {
  return students
    .filter(s => !s.isDeleted && !getEligibility(s, company).eligible)
    .map(s => {
      const plainStudent = s.toObject ? s.toObject() : { ...s };
      return {
        ...plainStudent,
        reasons: getEligibility(s, company).reasons
      };
    });
}

/**
 * MongoDB aggregation expression for base (Company A) eligibility.
 */
function getEligibilityExpression() {
  return {
    $and: [
      { $gte: ["$cgpa", CRITERIA.cgpa] },
      { $gte: ["$aptitude", CRITERIA.aptitude] },
      { $gte: ["$coding", CRITERIA.coding] },
      { $gte: ["$communication", CRITERIA.communication] },
      { $lte: [{ $ifNull: ["$activeBacklogs", 0] }, SUPERSET_DEFAULTS.maxBacklogs] },
      { $eq: [{ $ifNull: ["$placementStatus", "ELIGIBLE_POOL"] }, "ELIGIBLE_POOL"] }
    ]
  };
}

/**
 * MongoDB aggregation expression for weighted score (Company A).
 */
function getScoreExpression() {
  return {
    $divide: [
      {
        $add: [
          { $multiply: ["$aptitude", 30] },
          { $multiply: ["$coding", 40] },
          { $multiply: ["$communication", 30] }
        ]
      },
      100
    ]
  };
}

module.exports = {
  CRITERIA,
  DEFAULT_WEIGHTS,
  getEligibility,
  calculateScore,
  compareCandidates,
  getRankedStudents,
  getIneligibleStudents,
  getEligibilityExpression,
  getScoreExpression
};
