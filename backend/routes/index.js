"use strict";

const express = require("express");
const mongoose = require("mongoose");
const { sendSuccess } = require("../utils/response");
const dashboardRoutes = require("./dashboardRoutes");
const auditRoutes = require("./auditRoutes");

const router = express.Router();

function loadOptionalRouter(modulePath) {
  try {
    return require(modulePath);
  } catch (error) {
    if (error && error.code === "MODULE_NOT_FOUND") {
      if (process.env.NODE_ENV !== "test") {
        console.warn(`[Router] Skipping ${modulePath}: ${error.message}`);
      }
      return null;
    }
    throw error;
  }
}

router.get("/health", (req, res) => {
  const dbConnected = mongoose.connection && mongoose.connection.readyState === 1;
  return sendSuccess(
    res,
    {
      status: "ok",
      database: dbConnected ? "connected" : "disconnected",
      timestamp: new Date().toISOString()
    },
    200
  );
});

router.use("/", dashboardRoutes);
router.use("/auditlogs", auditRoutes);

// Integration points for Developer 2 (students, import) and Developer 3 (shortlist, eligibility)
const studentRoutes = loadOptionalRouter("./studentRoutes");
if (studentRoutes) {
  router.use("/students", studentRoutes);
}

const importRoutes = loadOptionalRouter("./importRoutes");
if (importRoutes) {
  router.use("/import", importRoutes);
}

const shortlistRoutes = loadOptionalRouter("./shortlistRoutes");
if (shortlistRoutes) {
  router.use("/", shortlistRoutes);
}

const companyRoutes = loadOptionalRouter("./companyRoutes");
if (companyRoutes) {
  router.use("/companies", companyRoutes);
}

module.exports = router;
