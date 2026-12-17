// backend/services/shortlistService.js
// Developer 3 - Shortlist state management with atomic concurrency protection

const ShortlistState = require('../models/ShortlistState');
const Student = require('../models/Student');
const { getEligibility, getRankedStudents } = require('./eligibilityService');
const AppError = require('../utils/AppError');

/**
 * Get or create the default shortlist state
 * @param {Object} options - { session } for transactions
 * @returns {Promise<ShortlistState>} ShortlistState document
 */
async function getOrCreateShortlistState({ session } = {}) {
  let state = await ShortlistState.findOne({ 
    key: 'placement-default',
    isDeleted: false 
  }).session(session);
  
  if (!state) {
    const stateData = {
      key: 'placement-default',
      limit: null,
      studentIds: [],
      revision: 0,
      legacyImported: false
    };
    
    if (session) {
      const created = await ShortlistState.create([stateData], { session });
      state = created[0];
    } else {
      state = await ShortlistState.create(stateData);
    }
  }
  
  return state;
}

/**
 * Lock shortlist state for atomic update (increment revision)
 * This prevents race conditions in concurrent requests
 * @param {Object} options - { session } for transactions
 * @returns {Promise<ShortlistState>} Locked ShortlistState document
 */
async function lockShortlistState({ session } = {}) {
  const state = await ShortlistState.findOneAndUpdate(
    { key: 'placement-default', isDeleted: false },
    { $inc: { revision: 1 } },
    { 
      new: true, 
      upsert: true,
      session,
      runValidators: true
    }
  );
  
  if (!state) {
    throw new AppError('Failed to lock shortlist state', 500, 'INTERNAL_ERROR');
  }
  
  return state;
}

/**
 * Get current shortlist with detailed student information
 * @returns {Promise<Object>} { limit, count, students }
 */
async function getShortlist() {
  const state = await getOrCreateShortlistState();
  
  if (state.studentIds.length === 0) {
    return {
      limit: state.limit,
      count: 0,
      students: []
    };
  }
  
  // Get all shortlisted students
  const students = await Student.find({
    id: { $in: state.studentIds },
    isDeleted: false
  });
  
  // Rank them by score
  const ranked = getRankedStudents(students);
  
  // Add shortlist-specific rank (1 to N)
  const shortlisted = ranked.map((s, index) => ({
    ...s,
    shortlistRank: index + 1
  }));
  
  return {
    limit: state.limit,
    count: shortlisted.length,
    students: shortlisted
  };
}

/**
 * Add student to shortlist (atomic, concurrency-safe)
 * @param {String} studentId - Natural student ID
 * @param {Object} options - { session } for transactions
 * @returns {Promise<Object>} Updated shortlist information
 */
async function addStudent(studentId, { session } = {}) {
  // Lock state to prevent race conditions
  const state = await lockShortlistState({ session });
  
  // Check if already shortlisted
  if (state.hasStudent(studentId)) {
    throw new AppError('Student is already shortlisted', 409, 'DUPLICATE');
  }
  
  // Get student with active check
  const student = await Student.findOne({ 
    id: studentId, 
    isDeleted: false 
  }).session(session);
  
  if (!student) {
    throw new AppError('Student not found or has been deleted', 404, 'NOT_FOUND');
  }
  
  // Check eligibility
  const { eligible, reasons } = getEligibility(student);
  if (!eligible) {
    throw new AppError(
      `Student is not eligible: ${reasons.join(', ')}`,
      409,
      'NOT_ELIGIBLE'
    );
  }
  
  // Check capacity
  if (state.isFull()) {
    const capacity = state.getCapacity();
    throw new AppError(
      `Maximum shortlist limit of ${capacity.limit} has been reached`,
      409,
      'LIMIT_REACHED'
    );
  }
  
  // Add to shortlist
  state.studentIds.push(studentId);
  await state.save({ session });
  
  // Return updated shortlist (not inside transaction for performance)
  if (!session) {
    return getShortlist();
  }
  
  // For transactions, return basic info
  return {
    limit: state.limit,
    count: state.studentIds.length,
    studentId: studentId,
    message: 'Student added to shortlist'
  };
}

/**
 * Remove student from shortlist
 * @param {String} studentId - Natural student ID
 * @param {Object} options - { session } for transactions
 * @returns {Promise<Object>} Updated shortlist information
 */
async function removeStudent(studentId, { session } = {}) {
  const state = await lockShortlistState({ session });
  
  if (!state.hasStudent(studentId)) {
    throw new AppError('Student is not in the shortlist', 404, 'NOT_FOUND');
  }
  
  // Remove student
  state.studentIds = state.studentIds.filter(id => id !== studentId);
  await state.save({ session });
  
  // Return updated shortlist
  if (!session) {
    return getShortlist();
  }
  
  return {
    limit: state.limit,
    count: state.studentIds.length,
    studentId: studentId,
    message: 'Student removed from shortlist'
  };
}

/**
 * Update shortlist capacity limit and reconcile membership
 * @param {Number|null} limit - New limit (null = unlimited)
 * @param {Object} options - { session } for transactions
 * @returns {Promise<Object>} Updated shortlist information
 */
async function updateLimit(limit, { session } = {}) {
  // Validate limit
  if (limit !== null) {
    if (!Number.isSafeInteger(limit) || limit < 1) {
      throw new AppError(
        'Limit must be null (unlimited) or a positive integer',
        400,
        'VALIDATION_ERROR'
      );
    }
  }
  
  const state = await lockShortlistState({ session });
  const previousLimit = state.limit;
  const previousCount = state.studentIds.length;
  
  state.limit = limit;
  
  // Reconcile if limit is reduced and current count exceeds new limit
  let removedCount = 0;
  if (limit !== null && state.studentIds.length > limit) {
    // Get all shortlisted students
    const students = await Student.find({
      id: { $in: state.studentIds },
      isDeleted: false
    }).session(session);
    
    // Rank them by score
    const ranked = getRankedStudents(students);
    
    // Keep only top N highest-scoring students
    const retained = ranked.slice(0, limit).map(s => s.id);
    removedCount = state.studentIds.length - retained.length;
    state.studentIds = retained;
  }
  
  await state.save({ session });
  
  return {
    limit: state.limit,
    previousLimit: previousLimit,
    count: state.studentIds.length,
    previousCount: previousCount,
    removedCount: removedCount,
    message: removedCount > 0 
      ? `Limit updated. ${removedCount} student(s) removed to meet new capacity.`
      : 'Limit updated successfully.'
  };
}

/**
 * Reconcile a student's shortlist membership after update/delete
 * Called by Developer 2 when student is modified
 * @param {String} studentId - Natural student ID
 * @param {Object} options - { session } for transactions
 * @returns {Promise<Object|null>} Reconciliation result or null if no action taken
 */
async function reconcileStudent(studentId, { session } = {}) {
  const state = await ShortlistState.findOne({ 
    key: 'placement-default',
    isDeleted: false 
  }).session(session);
  
  // Not shortlisted, nothing to do
  if (!state || !state.hasStudent(studentId)) {
    return null;
  }
  
  const student = await Student.findOne({ id: studentId }).session(session);
  
  // Remove if deleted or ineligible
  const shouldRemove = !student || 
                       student.isDeleted || 
                       !getEligibility(student).eligible;
  
  if (shouldRemove) {
    state.studentIds = state.studentIds.filter(id => id !== studentId);
    state.revision += 1;
    await state.save({ session });
    
    return {
      action: 'removed',
      studentId: studentId,
      reason: !student ? 'Student not found' :
              student.isDeleted ? 'Student deleted' :
              'Student no longer eligible'
    };
  }
  
  return null;
}

/**
 * Import legacy Phase 1 shortlist from localStorage
 * @param {Object} payload - { shortlistedStudentIds: [], shortlistLimit: null }
 * @param {Object} options - { session } for transactions
 * @returns {Promise<Object>} Import results
 */
async function importLegacyShortlist(payload, { session } = {}) {
  const state = await getOrCreateShortlistState({ session });
  
  // Check if already imported
  if (state.legacyImported) {
    throw new AppError(
      'Legacy shortlist has already been imported',
      409,
      'DUPLICATE'
    );
  }
  
  const { shortlistedStudentIds = [], shortlistLimit = null } = payload;
  
  // Remove duplicates
  const uniqueIds = [...new Set(shortlistedStudentIds)];
  
  // Validate that students exist and are eligible
  const students = await Student.find({
    id: { $in: uniqueIds },
    isDeleted: false
  }).session(session);
  
  const validIds = [];
  const invalidIds = [];
  
  for (const id of uniqueIds) {
    const student = students.find(s => s.id === id);
    if (student && getEligibility(student).eligible) {
      validIds.push(id);
    } else {
      invalidIds.push(id);
    }
  }
  
  // Apply capacity if limit is set
  let finalIds = validIds;
  let capacityTrimmed = 0;
  
  if (shortlistLimit !== null && validIds.length > shortlistLimit) {
    const rankedStudents = students.filter(s => validIds.includes(s.id));
    const ranked = getRankedStudents(rankedStudents);
    finalIds = ranked.slice(0, shortlistLimit).map(s => s.id);
    capacityTrimmed = validIds.length - finalIds.length;
  }
  
  // Update state
  state.studentIds = finalIds;
  state.limit = shortlistLimit;
  state.legacyImported = true;
  state.revision += 1;
  await state.save({ session });
  
  return {
    imported: finalIds.length,
    skipped: invalidIds.length,
    capacityTrimmed: capacityTrimmed,
    limit: shortlistLimit,
    invalidIds: invalidIds,
    message: `Successfully imported ${finalIds.length} student(s) to shortlist`
  };
}

/**
 * Get shortlist state capacity information
 * @returns {Promise<Object>} Capacity details
 */
async function getCapacity() {
  const state = await getOrCreateShortlistState();
  return state.getCapacity();
}

/**
 * Clear entire shortlist (for testing/admin purposes)
 * @param {Object} options - { session } for transactions
 * @returns {Promise<Object>} Result
 */
async function clearShortlist({ session } = {}) {
  const state = await lockShortlistState({ session });
  const previousCount = state.studentIds.length;
  
  state.studentIds = [];
  state.revision += 1;
  await state.save({ session });
  
  return {
    cleared: previousCount,
    message: `Cleared ${previousCount} student(s) from shortlist`
  };
}

module.exports = {
  getOrCreateShortlistState,
  lockShortlistState,
  getShortlist,
  addStudent,
  removeStudent,
  updateLimit,
  reconcileStudent,
  importLegacyShortlist,
  getCapacity,
  clearShortlist
};
