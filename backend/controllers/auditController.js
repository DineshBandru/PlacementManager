"use strict";

const asyncHandler = require("../utils/asyncHandler");
const { sendSuccess } = require("../utils/response");
const { getAuditLogs } = require("../services/auditService");

const listAuditLogs = asyncHandler(async (req, res) => {
  const { recordId } = req.query;
  const logs = await getAuditLogs({ recordId });
  return sendSuccess(res, logs, 200);
});

module.exports = {
  listAuditLogs
};
