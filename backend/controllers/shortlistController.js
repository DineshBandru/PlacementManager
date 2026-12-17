// backend/controllers/shortlistController.js
// Developer 3 - Shortlist API endpoint controllers

const shortlistService = require('../services/shortlistService');
const eligibilityService = require('../services/eligibilityService');
const Student = require('../models/Student');
const asyncHandler = require('../utils/asyncHandler');
const AppError = require('../utils/AppError');

/**
 * GET /api/v1/eligibility
 * Get all eligible and ineligible students with rankings
 */
exports.getEligibility = asyncHandler(async (req, res) => {
  // Get all active students
  const students = await Student.find({ isDeleted: false });
  
  // Separate eligible and ineligible with rankings/reasons
  const eligible = eligibilityService.getRankedStudents(students);
  const ineligible = eligibilityService.getIneligibleStudents(students);
  
  res.status(200).json({
    success: true,
    data: {
      eligible,
      ineligible,
      summary: {
        totalStudents: students.length,
        eligibleCount: eligible.length,
        ineligibleCount: ineligible.length
      }
    }
  });
});

/**
 * GET /api/v1/shortlist
 * Get current shortlist with student details and rankings
 */
exports.getShortlist = asyncHandler(async (req, res) => {
  const shortlist = await shortlistService.getShortlist();
  
  res.status(200).json({
    success: true,
    data: shortlist
  });
});

/**
 * POST /api/v1/shortlist
 * Add student to shortlist (with idempotency support)
 * Body: { id: "104" }
 * Headers: Idempotency-Key (optional)
 */
exports.addToShortlist = asyncHandler(async (req, res) => {
  const { id } = req.body;
  
  // Validation
  if (!id) {
    throw new AppError('Student ID is required', 400, 'VALIDATION_ERROR');
  }
  
  if (typeof id !== 'string' || !/^\d+$/.test(id)) {
    throw new AppError('Student ID must contain only digits', 400, 'VALIDATION_ERROR');
  }
  
  // Use withTransaction middleware if available (Developer 1)
  // Otherwise perform operation directly
  let result;
  
  if (req.withTransaction) {
    result = await req.withTransaction(async (session) => {
      return await shortlistService.addStudent(id, { session });
    });
  } else {
    result = await shortlistService.addStudent(id);
  }
  
  // Get full shortlist details for response
  const shortlist = await shortlistService.getShortlist();
  
  res.status(201).json({
    success: true,
    data: shortlist,
    message: 'Student added to shortlist successfully'
  });
});

/**
 * DELETE /api/v1/shortlist/:id
 * Remove student from shortlist
 */
exports.removeFromShortlist = asyncHandler(async (req, res) => {
  const { id } = req.params;
  
  if (!id) {
    throw new AppError('Student ID is required', 400, 'VALIDATION_ERROR');
  }
  
  // Use transaction if available
  let result;
  
  if (req.withTransaction) {
    result = await req.withTransaction(async (session) => {
      return await shortlistService.removeStudent(id, { session });
    });
  } else {
    result = await shortlistService.removeStudent(id);
  }
  
  // Get full shortlist details
  const shortlist = await shortlistService.getShortlist();
  
  res.status(200).json({
    success: true,
    data: shortlist,
    message: 'Student removed from shortlist successfully'
  });
});

/**
 * PATCH /api/v1/shortlist/limit
 * Update shortlist capacity limit
 * Body: { limit: 3 } or { limit: null } for unlimited
 */
exports.updateLimit = asyncHandler(async (req, res) => {
  const { limit } = req.body;
  
  // Validation
  if (limit !== null && limit !== undefined) {
    if (typeof limit !== 'number') {
      throw new AppError('Limit must be a number or null', 400, 'VALIDATION_ERROR');
    }
    if (!Number.isSafeInteger(limit) || limit < 1) {
      throw new AppError('Limit must be a positive integer or null', 400, 'VALIDATION_ERROR');
    }
  }
  
  // Use transaction if available
  let result;
  
  if (req.withTransaction) {
    result = await req.withTransaction(async (session) => {
      return await shortlistService.updateLimit(limit, { session });
    });
  } else {
    result = await shortlistService.updateLimit(limit);
  }
  
  // Get full shortlist details
  const shortlist = await shortlistService.getShortlist();
  
  res.status(200).json({
    success: true,
    data: {
      ...shortlist,
      updateInfo: result
    },
    message: result.message
  });
});

/**
 * GET /api/v1/shortlist/capacity
 * Get shortlist capacity information
 */
exports.getCapacity = asyncHandler(async (req, res) => {
  const capacity = await shortlistService.getCapacity();
  
  res.status(200).json({
    success: true,
    data: capacity
  });
});

/**
 * DELETE /api/v1/shortlist
 * Clear entire shortlist (admin/testing)
 */
exports.clearShortlist = asyncHandler(async (req, res) => {
  let result;
  
  if (req.withTransaction) {
    result = await req.withTransaction(async (session) => {
      return await shortlistService.clearShortlist({ session });
    });
  } else {
    result = await shortlistService.clearShortlist();
  }
  
  res.status(200).json({
    success: true,
    data: result,
    message: result.message
  });
});

module.exports = exports;
