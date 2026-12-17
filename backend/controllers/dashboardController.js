"use strict";

const asyncHandler = require("../utils/asyncHandler");
const { sendSuccess } = require("../utils/response");
const { getDashboardData, getDepartmentReport } = require("../services/reportService");

const getDashboard = asyncHandler(async (req, res) => {
  const dashboardData = await getDashboardData();
  return sendSuccess(res, dashboardData, 200);
});

const getDepartmentsReport = asyncHandler(async (req, res) => {
  const reportData = await getDepartmentReport();
  return sendSuccess(res, reportData, 200);
});

module.exports = {
  getDashboard,
  getDepartmentsReport
};
