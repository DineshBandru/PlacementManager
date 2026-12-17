"use strict";

const express = require("express");
const {
  getDashboard,
  getDepartmentsReport,
  exportDepartmentsReport
} = require("../controllers/dashboardController");

const router = express.Router();

router.get("/dashboard", getDashboard);
router.get("/reports/departments", getDepartmentsReport);
router.get("/reports/departments/export", exportDepartmentsReport);

module.exports = router;
