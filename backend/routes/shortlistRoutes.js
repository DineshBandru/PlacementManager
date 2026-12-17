"use strict";

const express = require("express");
const router = express.Router();
const shortlistController = require("../controllers/shortlistController");

// Eligibility Routes
router.get("/eligibility", shortlistController.getEligibility);

// Legacy Phase 1 Single-Company Shortlist Routes (still supported)
router.get("/shortlist", shortlistController.getShortlist);
router.post("/shortlist", shortlistController.addToShortlist);
router.delete("/shortlist/:id", shortlistController.removeFromShortlist);
router.patch("/shortlist/limit", shortlistController.updateLimit);
router.get("/shortlist/capacity", shortlistController.getCapacity);
router.delete("/shortlist", shortlistController.clearShortlist);

// Phase 2 Part B Multi-Company Priority Shortlist & Allocation Routes
router.get("/shortlists", shortlistController.listAllocatedShortlists);
router.post("/shortlists/allocate", shortlistController.allocateShortlists);
router.patch("/shortlists/:id/withdraw", shortlistController.withdrawAllocatedShortlist);

module.exports = router;
