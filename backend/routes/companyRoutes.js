"use strict";

const express = require("express");
const {
  listCompanies,
  getCompany,
  createCompany,
  updateCompany,
  deleteCompany,
  getCompanyEligible,
  exportCompanyCandidates
} = require("../controllers/companyController");

const router = express.Router();

router.get("/", listCompanies);
router.get("/:id/eligible", getCompanyEligible);
router.get("/:id/export", exportCompanyCandidates);
router.get("/:id", getCompany);
router.post("/", createCompany);
router.patch("/:id", updateCompany);
router.delete("/:id", deleteCompany);

module.exports = router;
