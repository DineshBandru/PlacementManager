// backend/services/eligibilityService.js
// Developer 3 - Centralized eligibility and ranking business logic

/**
 * Company eligibility criteria (frozen from Phase 1)
 */
const CRITERIA = Object.freeze({
  cgpa: 7.0,
  aptitude: 60,
  coding: 50,
  communication: 50
});

/**
 * Check if a student meets all eligibility criteria
 * @param {Object} student - Student object with cgpa, aptitude, coding, communication
 * @returns {Object} { eligible: Boolean, reasons: String[] }
 */
function getEligibility(student) {
  const reasons = [];
  
  if (student.cgpa < CRITERIA.cgpa) {
    reasons.push('CGPA below 7.0');
  }
  if (student.aptitude < CRITERIA.aptitude) {
    reasons.push('Aptitude below 60');
  }
  if (student.coding < CRITERIA.coding) {
    reasons.push('Coding below 50');
  }
  if (student.communication < CRITERIA.communication) {
    reasons.push('Communication below 50');
  }
  
  return {
    eligible: reasons.length === 0,
    reasons
  };
}

/**
 * Calculate performance score for a student
 * Score = Aptitude × 0.30 + Coding × 0.40 + Communication × 0.30
 * CGPA is NOT part of the score (it's an eligibility gate only)
 * @param {Object} student - Student object
 * @returns {Number|null} Score (0-100) or null if ineligible
 */
function calculateScore(student) {
  if (!getEligibility(student).eligible) {
    return null;
  }
  
  return (
    student.aptitude * 0.30 +
    student.coding * 0.40 +
    student.communication * 0.30
  );
}

/**
 * Get ranked eligible students
 * @param {Array} students - Array of student objects
 * @returns {Array} Eligible students with score and rank added
 */
function getRankedStudents(students) {
  return students
    .filter(s => !s.isDeleted && getEligibility(s).eligible)
    .map(s => {
      // Convert Mongoose document to plain object if needed
      const plainStudent = s.toObject ? s.toObject() : { ...s };
      return {
        ...plainStudent,
        score: calculateScore(s)
      };
    })
    .sort((a, b) => {
      // Sort by score descending
      if (b.score !== a.score) {
        return b.score - a.score;
      }
      // Tie-break: ID ascending (lexicographic)
      return a.id.localeCompare(b.id);
    })
    .map((s, index) => ({
      ...s,
      rank: index + 1
    }));
}

/**
 * Get ineligible students with failure reasons
 * @param {Array} students - Array of student objects
 * @returns {Array} Ineligible students with reasons
 */
function getIneligibleStudents(students) {
  return students
    .filter(s => !s.isDeleted && !getEligibility(s).eligible)
    .map(s => {
      const plainStudent = s.toObject ? s.toObject() : { ...s };
      return {
        ...plainStudent,
        reasons: getEligibility(s).reasons
      };
    });
}

/**
 * Get MongoDB aggregation expression for eligibility
 * Used by Developer 1's dashboard aggregation pipelines
 * @returns {Object} MongoDB aggregation expression
 */
function getEligibilityExpression() {
  return {
    $and: [
      { cgpa: { $gte: CRITERIA.cgpa } },
      { aptitude: { $gte: CRITERIA.aptitude } },
      { coding: { $gte: CRITERIA.coding } },
      { communication: { $gte: CRITERIA.communication } }
    ]
  };
}

/**
 * Get MongoDB aggregation expression to calculate score
 * Used in aggregation pipelines
 * @returns {Object} MongoDB aggregation expression for score
 */
function getScoreExpression() {
  return {
    $add: [
      { $multiply: ['$aptitude', 0.30] },
      { $multiply: ['$coding', 0.40] },
      { $multiply: ['$communication', 0.30] }
    ]
  };
}

/**
 * Validate student data against criteria ranges
 * @param {Object} student - Student object
 * @returns {Object} { valid: Boolean, errors: String[] }
 */
function validateStudentData(student) {
  const errors = [];
  
  if (typeof student.cgpa !== 'number' || student.cgpa < 0 || student.cgpa > 10) {
    errors.push('CGPA must be between 0 and 10');
  }
  
  if (!Number.isInteger(student.aptitude) || student.aptitude < 0 || student.aptitude > 100) {
    errors.push('Aptitude must be an integer between 0 and 100');
  }
  
  if (!Number.isInteger(student.coding) || student.coding < 0 || student.coding > 100) {
    errors.push('Coding must be an integer between 0 and 100');
  }
  
  if (!Number.isInteger(student.communication) || student.communication < 0 || student.communication > 100) {
    errors.push('Communication must be an integer between 0 and 100');
  }
  
  return {
    valid: errors.length === 0,
    errors
  };
}

module.exports = {
  CRITERIA,
  getEligibility,
  calculateScore,
  getRankedStudents,
  getIneligibleStudents,
  getEligibilityExpression,
  getScoreExpression,
  validateStudentData
};
