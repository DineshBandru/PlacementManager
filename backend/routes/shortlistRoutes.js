// backend/routes/shortlistRoutes.js
// Developer 3 - Shortlist API routes

const express = require('express');
const router = express.Router();
const shortlistController = require('../controllers/shortlistController');

/**
 * Eligibility Routes
 */

// GET /api/v1/eligibility - Get all eligible and ineligible students
router.get('/eligibility', shortlistController.getEligibility);

/**
 * Shortlist Routes
 */

// GET /api/v1/shortlist - Get current shortlist
router.get('/shortlist', shortlistController.getShortlist);

// POST /api/v1/shortlist - Add student to shortlist (with idempotency support)
router.post('/shortlist', shortlistController.addToShortlist);

// DELETE /api/v1/shortlist/:id - Remove student from shortlist
router.delete('/shortlist/:id', shortlistController.removeFromShortlist);

// PATCH /api/v1/shortlist/limit - Update shortlist capacity limit
router.patch('/shortlist/limit', shortlistController.updateLimit);

// GET /api/v1/shortlist/capacity - Get capacity information
router.get('/shortlist/capacity', shortlistController.getCapacity);

// DELETE /api/v1/shortlist - Clear entire shortlist (admin/testing)
router.delete('/shortlist', shortlistController.clearShortlist);

module.exports = router;
