"use strict";

const express = require("express");
const { listAuditLogs } = require("../controllers/auditController");

const router = express.Router();

router.get("/", listAuditLogs);

module.exports = router;
