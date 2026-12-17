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
    if (error && error.code === "MODULE_NOT_FOUND" && error.message.includes(modulePath)) {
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

// Integration points for Developer 2 (students) and Developer 3 (shortlist)
const studentRoutes = loadOptionalRouter("./studentRoutes");
if (studentRoutes) {
  router.use("/students", studentRoutes);
}

const shortlistRoutes = loadOptionalRouter("./shortlistRoutes");
if (shortlistRoutes) {
  router.use("/shortlist", shortlistRoutes);
}

module.exports = router;
