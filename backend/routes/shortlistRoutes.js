"use strict";

const express = require("express");
const router = express.Router();
const shortlistController = require("../controllers/shortlistController");

// Eligibility Routes
router.get("/eligibility", shortlistController.getEligibility);

// Legacy Phase 1 Single-Company Shortlist Routes
router.get("/shortlist", shortlistController.getShortlist);
router.post("/shortlist", shortlistController.addToShortlist);
router.delete("/shortlist/:id", shortlistController.removeFromShortlist);
router.patch("/shortlist/limit", shortlistController.updateLimit);
router.get("/shortlist/capacity", shortlistController.getCapacity);
router.delete("/shortlist", shortlistController.clearShortlist);

// Phase 2 Multi-Company Priority Shortlist, Offer Choice & Waitlist Cascade Routes
router.get("/shortlists", shortlistController.listAllocatedShortlists);
router.get("/shortlists/export", shortlistController.exportShortlists);
router.post("/shortlists/allocate", shortlistController.allocateShortlists);
router.post("/shortlists/drive-shortlist", shortlistController.shortlistForDrive);
router.patch("/shortlists/:id/offer", shortlistController.markOffer);
router.patch("/shortlists/:id/accept", shortlistController.acceptOffer);
router.patch("/shortlists/:id/decline", shortlistController.declineOffer);
router.patch("/shortlists/:id/reject", shortlistController.rejectCandidate);
router.patch("/shortlists/:id/withdraw", shortlistController.withdrawAllocatedShortlist);

module.exports = router;
