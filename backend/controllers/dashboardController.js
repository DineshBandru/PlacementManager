"use strict";

const asyncHandler = require("../utils/asyncHandler");
const { sendSuccess } = require("../utils/response");
const { sendCsv } = require("../utils/csv");
const { getDashboardData, getDepartmentReport } = require("../services/reportService");

const getDashboard = asyncHandler(async (req, res) => {
  const dashboardData = await getDashboardData();
  return sendSuccess(res, dashboardData, 200);
});

const getDepartmentsReport = asyncHandler(async (req, res) => {
  const reportData = await getDepartmentReport();
  return sendSuccess(res, reportData, 200);
});

const exportDepartmentsReport = asyncHandler(async (req, res) => {
  const reportData = await getDepartmentReport();
  const headers = [
    "Department",
    "Total Students",
    "Eligible",
    "Not Eligible",
    "Eligibility Rate (%)",
    "Average CGPA",
    "Average Eligible Score"
  ];
  const rows = (reportData.departments || []).map((dept) => [
    dept.department,
    dept.totalStudents,
    dept.eligibleStudents,
    dept.ineligibleStudents,
    dept.eligibilityRate,
    dept.averageCgpa,
    dept.averageEligibleScore ?? ""
  ]);

  return sendCsv(res, "department-eligibility-report.csv", headers, rows);
});

module.exports = {
  getDashboard,
  getDepartmentsReport,
  exportDepartmentsReport
};
