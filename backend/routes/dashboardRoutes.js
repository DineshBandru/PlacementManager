"use strict";

const express = require("express");
const {
  getDashboard,
  getDepartmentsReport
} = require("../controllers/dashboardController");

const router = express.Router();

router.get("/dashboard", getDashboard);
router.get("/reports/departments", getDepartmentsReport);

module.exports = router;
