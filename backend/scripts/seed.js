"use strict";

require("dotenv").config();
const mongoose = require("mongoose");
const Student = require("../models/Student");
const ShortlistState = require("../models/ShortlistState");
const AuditLog = require("../models/AuditLog");
const IdempotencyKey = require("../models/IdempotencyKey");

const SAMPLE_STUDENTS = [
  { id: "101", name: "Rahul", department: "CSE", cgpa: 8.5, aptitude: 80, coding: 90, communication: 75, activeBacklogs: 0, placementStatus: "ELIGIBLE_POOL", isDeleted: false },
  { id: "102", name: "Priya", department: "ECE", cgpa: 7.2, aptitude: 70, coding: 65, communication: 80, activeBacklogs: 0, placementStatus: "ELIGIBLE_POOL", isDeleted: false },
  { id: "103", name: "Arjun", department: "CSM", cgpa: 6.8, aptitude: 85, coding: 90, communication: 85, activeBacklogs: 0, placementStatus: "ELIGIBLE_POOL", isDeleted: false },
  { id: "104", name: "Sneha", department: "CSE", cgpa: 9.1, aptitude: 90, coding: 95, communication: 90, activeBacklogs: 0, placementStatus: "ELIGIBLE_POOL", isDeleted: false },
  { id: "105", name: "Kiran", department: "IT", cgpa: 7.5, aptitude: 55, coding: 80, communication: 70, activeBacklogs: 0, placementStatus: "ELIGIBLE_POOL", isDeleted: false },
  { id: "106", name: "Meena", department: "ECE", cgpa: 7.8, aptitude: 75, coding: 60, communication: 65, activeBacklogs: 0, placementStatus: "ELIGIBLE_POOL", isDeleted: false }
];

const SAMPLE_COMPANIES = [
  {
    companyCode: "COMP_B",
    name: "Company B",
    role: "Product Engineer",
    ctcLpa: 12,
    driveDate: "2026-12-17",
    seats: 2,
    priority: 1,
    criteria: { cgpa: 7.5, aptitude: 70, coding: 60, communication: 60, maxBacklogs: 0, minTenth: 0, minTwelfth: 0, allowedDepartments: [] },
    weights: { aptitude: 0.5, coding: 0.3, communication: 0.2 },
    status: "OPEN"
  },
  {
    companyCode: "COMP_A",
    name: "Company A",
    role: "Software Engineer",
    ctcLpa: 8,
    driveDate: "2026-12-17",
    seats: 2,
    priority: 2,
    criteria: { cgpa: 7.0, aptitude: 60, coding: 50, communication: 50, maxBacklogs: 0, minTenth: 0, minTwelfth: 0, allowedDepartments: [] },
    weights: { aptitude: 0.3, coding: 0.4, communication: 0.3 },
    status: "OPEN"
  }
];

async function seed() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error("MONGODB_URI is required to run the seed script.");
  }

  await mongoose.connect(uri);

  try {
    // Clear only the 4 authorized collections in Atlas
    await Promise.all([
      Student.deleteMany({}),
      ShortlistState.deleteMany({}),
      AuditLog.deleteMany({}),
      IdempotencyKey.deleteMany({})
    ]);

    await Promise.all([
      Student.syncIndexes(),
      ShortlistState.syncIndexes()
    ]);

    await Student.insertMany(SAMPLE_STUDENTS);

    await ShortlistState.create([
      {
        key: "placement-default",
        limit: null,
        studentIds: [],
        revision: 0,
        legacyImported: false,
        isDeleted: false
      },
      {
        key: "allocations",
        limit: null,
        studentIds: [],
        revision: 0,
        legacyImported: false,
        metadata: { items: [] },
        isDeleted: false
      },
      ...SAMPLE_COMPANIES.map(company => ({
        key: `company:${company.companyCode}`,
        limit: null,
        studentIds: [],
        revision: 0,
        legacyImported: false,
        metadata: company,
        isDeleted: false
      }))
    ]);

    console.log(
      `Seed complete: inserted ${SAMPLE_STUDENTS.length} sample students and ${SAMPLE_COMPANIES.length} companies (Company B priority 1, Company A priority 2).`
    );
  } finally {
    await mongoose.disconnect();
  }
}

if (require.main === module) {
  seed().catch(err => {
    console.error("Seed script failed:", err.message);
    process.exit(1);
  });
}

module.exports = { SAMPLE_STUDENTS, SAMPLE_COMPANIES, seed };
