"use strict";

require("dotenv").config();
const mongoose = require("mongoose");
const Student = require("../models/Student");
const ShortlistState = require("../models/ShortlistState");
const AuditLog = require("../models/AuditLog");
const IdempotencyKey = require("../models/IdempotencyKey");

const SAMPLE_STUDENTS = [
  { id: "101", name: "Rahul Sharma", department: "CSE", currentSemester: 7, cgpa: 8.5, aptitude: 82, coding: 90, communication: 78, activeBacklogs: 0, tenthPercent: 88, twelfthPercent: 86, placementStatus: "ELIGIBLE_POOL", preferredLocations: ["Hyderabad", "Bengaluru"], isDeleted: false },
  { id: "102", name: "Priya Nair", department: "ECE", currentSemester: 7, cgpa: 7.4, aptitude: 72, coding: 68, communication: 82, activeBacklogs: 0, tenthPercent: 82, twelfthPercent: 80, placementStatus: "ELIGIBLE_POOL", preferredLocations: ["Hyderabad", "Chennai"], isDeleted: false },
  { id: "103", name: "Arjun Reddy", department: "CSM", currentSemester: 7, cgpa: 6.8, aptitude: 85, coding: 90, communication: 85, activeBacklogs: 0, tenthPercent: 79, twelfthPercent: 78, placementStatus: "ELIGIBLE_POOL", preferredLocations: ["Hyderabad"], isDeleted: false },
  { id: "104", name: "Sneha Iyer", department: "CSE", currentSemester: 7, cgpa: 9.1, aptitude: 92, coding: 95, communication: 90, activeBacklogs: 0, tenthPercent: 94, twelfthPercent: 92, placementStatus: "ELIGIBLE_POOL", preferredLocations: ["Chennai", "Hyderabad", "Bengaluru"], isDeleted: false },
  { id: "105", name: "Kiran Kumar", department: "IT", currentSemester: 7, cgpa: 7.5, aptitude: 55, coding: 80, communication: 70, activeBacklogs: 0, tenthPercent: 76, twelfthPercent: 74, placementStatus: "ELIGIBLE_POOL", preferredLocations: ["Hyderabad"], isDeleted: false },
  { id: "106", name: "Meena Krishnan", department: "ECE", currentSemester: 7, cgpa: 7.8, aptitude: 75, coding: 64, communication: 68, activeBacklogs: 0, tenthPercent: 84, twelfthPercent: 81, placementStatus: "ELIGIBLE_POOL", preferredLocations: ["Chennai", "Bengaluru"], isDeleted: false },
  { id: "107", name: "Ananya Verma", department: "CSE", currentSemester: 7, cgpa: 8.9, aptitude: 88, coding: 91, communication: 84, activeBacklogs: 0, tenthPercent: 91, twelfthPercent: 89, placementStatus: "ELIGIBLE_POOL", preferredLocations: ["Hyderabad", "Chennai"], isDeleted: false },
  { id: "108", name: "Rohan Kulkarni", department: "IT", currentSemester: 7, cgpa: 8.2, aptitude: 79, coding: 84, communication: 76, activeBacklogs: 0, tenthPercent: 85, twelfthPercent: 83, placementStatus: "ELIGIBLE_POOL", preferredLocations: ["Bengaluru", "Hyderabad"], isDeleted: false },
  { id: "109", name: "Divya Menon", department: "CSM", currentSemester: 7, cgpa: 8.4, aptitude: 80, coding: 86, communication: 81, activeBacklogs: 0, tenthPercent: 87, twelfthPercent: 85, placementStatus: "ELIGIBLE_POOL", preferredLocations: ["Hyderabad", "Bengaluru"], isDeleted: false },
  { id: "110", name: "Karthik Rao", department: "CSE", currentSemester: 7, cgpa: 7.9, aptitude: 74, coding: 72, communication: 79, activeBacklogs: 1, tenthPercent: 83, twelfthPercent: 80, placementStatus: "ELIGIBLE_POOL", preferredLocations: ["Hyderabad"], isDeleted: false },
  { id: "111", name: "Neha Gupta", department: "IT", currentSemester: 7, cgpa: 7.6, aptitude: 71, coding: 69, communication: 77, activeBacklogs: 0, tenthPercent: 78, twelfthPercent: 76, placementStatus: "ELIGIBLE_POOL", preferredLocations: ["Hyderabad", "Bengaluru"], isDeleted: false },
  { id: "112", name: "Siddharth Joshi", department: "ECE", currentSemester: 7, cgpa: 7.1, aptitude: 68, coding: 60, communication: 74, activeBacklogs: 0, tenthPercent: 72, twelfthPercent: 70, placementStatus: "ELIGIBLE_POOL", preferredLocations: ["Bengaluru"], isDeleted: false },
  { id: "113", name: "Pooja Patel", department: "CSE", currentSemester: 7, cgpa: 8.7, aptitude: 84, coding: 82, communication: 88, activeBacklogs: 0, tenthPercent: 90, twelfthPercent: 87, placementStatus: "OPTED_OUT", preferredLocations: [], isDeleted: false },
  { id: "114", name: "Vikram Singh", department: "EEE", currentSemester: 7, cgpa: 7.3, aptitude: 66, coding: 58, communication: 72, activeBacklogs: 0, tenthPercent: 74, twelfthPercent: 71, placementStatus: "ELIGIBLE_POOL", preferredLocations: ["Hyderabad"], isDeleted: false },
  { id: "115", name: "Aishwarya Das", department: "CSM", currentSemester: 7, cgpa: 7.7, aptitude: 73, coding: 70, communication: 75, activeBacklogs: 0, tenthPercent: 81, twelfthPercent: 79, placementStatus: "ELIGIBLE_POOL", preferredLocations: ["Hyderabad", "Chennai"], isDeleted: false },
  { id: "116", name: "Nikhil Bansal", department: "IT", currentSemester: 7, cgpa: 6.4, aptitude: 62, coding: 54, communication: 66, activeBacklogs: 1, tenthPercent: 68, twelfthPercent: 65, placementStatus: "ELIGIBLE_POOL", preferredLocations: ["Hyderabad"], isDeleted: false },
  { id: "117", name: "Shreya Chatterjee", department: "ECE", currentSemester: 7, cgpa: 8.1, aptitude: 77, coding: 66, communication: 85, activeBacklogs: 0, tenthPercent: 86, twelfthPercent: 84, placementStatus: "ELIGIBLE_POOL", preferredLocations: ["Bengaluru", "Hyderabad"], isDeleted: false },
  { id: "118", name: "Varun Deshmukh", department: "EEE", currentSemester: 7, cgpa: 6.9, aptitude: 64, coding: 52, communication: 68, activeBacklogs: 0, tenthPercent: 70, twelfthPercent: 67, placementStatus: "ELIGIBLE_POOL", preferredLocations: ["Hyderabad"], isDeleted: false }
];

const SAMPLE_COMPANIES = [
  {
    companyCode: "MICROSOFT",
    name: "Microsoft",
    role: "Software Engineer",
    location: "Chennai",
    workMode: "ONSITE",
    ctcLpa: 18.0,
    driveDate: "2026-12-17",
    timeSlot: "10:00-13:00",
    seats: 2,
    priority: 1,
    criteria: { cgpa: 8.0, aptitude: 75, coding: 70, communication: 65, maxBacklogs: 0, minTenth: 75, minTwelfth: 75, allowedDepartments: ["CSE", "IT", "CSM"] },
    weights: { aptitude: 0.4, coding: 0.4, communication: 0.2 },
    status: "OPEN"
  },
  {
    companyCode: "AMAZON",
    name: "Amazon",
    role: "SDE - I",
    location: "Hyderabad",
    workMode: "HYBRID",
    ctcLpa: 16.5,
    driveDate: "2026-12-18",
    timeSlot: "10:00-13:00",
    seats: 2,
    priority: 2,
    criteria: { cgpa: 7.8, aptitude: 70, coding: 75, communication: 60, maxBacklogs: 0, minTenth: 75, minTwelfth: 75, allowedDepartments: ["CSE", "IT", "ECE", "CSM"] },
    weights: { aptitude: 0.3, coding: 0.5, communication: 0.2 },
    status: "OPEN"
  },
  {
    companyCode: "ORACLE",
    name: "Oracle",
    role: "Application Developer",
    location: "Bengaluru",
    workMode: "HYBRID",
    ctcLpa: 12.0,
    driveDate: "2026-12-19",
    timeSlot: "10:00-13:00",
    seats: 2,
    priority: 3,
    criteria: { cgpa: 7.5, aptitude: 70, coding: 65, communication: 65, maxBacklogs: 0, minTenth: 70, minTwelfth: 70, allowedDepartments: [] },
    weights: { aptitude: 0.35, coding: 0.4, communication: 0.25 },
    status: "OPEN"
  },
  {
    companyCode: "INFOSYS_SP",
    name: "Infosys",
    role: "Specialist Programmer",
    location: "Hyderabad",
    workMode: "ONSITE",
    ctcLpa: 9.5,
    driveDate: "2026-12-20",
    timeSlot: "10:00-13:00",
    seats: 2,
    priority: 4,
    criteria: { cgpa: 7.2, aptitude: 65, coding: 65, communication: 60, maxBacklogs: 0, minTenth: 65, minTwelfth: 65, allowedDepartments: [] },
    weights: { aptitude: 0.3, coding: 0.5, communication: 0.2 },
    status: "OPEN"
  },
  {
    companyCode: "DELOITTE",
    name: "Deloitte USI",
    role: "Technology Analyst",
    location: "Hyderabad",
    workMode: "HYBRID",
    ctcLpa: 8.5,
    driveDate: "2026-12-21",
    timeSlot: "10:00-13:00",
    seats: 2,
    priority: 5,
    criteria: { cgpa: 7.0, aptitude: 65, coding: 55, communication: 70, maxBacklogs: 0, minTenth: 65, minTwelfth: 65, allowedDepartments: [] },
    weights: { aptitude: 0.35, coding: 0.25, communication: 0.4 },
    status: "OPEN"
  },
  {
    companyCode: "TCS_DIGITAL",
    name: "TCS Digital",
    role: "Systems Engineer",
    location: "Chennai",
    workMode: "ONSITE",
    ctcLpa: 7.5,
    driveDate: "2026-12-22",
    timeSlot: "10:00-13:00",
    seats: 2,
    priority: 6,
    criteria: { cgpa: 7.0, aptitude: 60, coding: 55, communication: 55, maxBacklogs: 0, minTenth: 60, minTwelfth: 60, allowedDepartments: [] },
    weights: { aptitude: 0.3, coding: 0.4, communication: 0.3 },
    status: "OPEN"
  },
  {
    companyCode: "ACCENTURE",
    name: "Accenture",
    role: "Associate Software Engineer",
    location: "Bengaluru",
    workMode: "HYBRID",
    ctcLpa: 6.5,
    driveDate: "2026-12-23",
    timeSlot: "10:00-13:00",
    seats: 2,
    priority: 7,
    criteria: { cgpa: 6.5, aptitude: 55, coding: 50, communication: 60, maxBacklogs: 0, minTenth: 60, minTwelfth: 60, allowedDepartments: [] },
    weights: { aptitude: 0.35, coding: 0.3, communication: 0.35 },
    status: "OPEN"
  },
  {
    companyCode: "WIPRO_ELITE",
    name: "Wipro",
    role: "Project Engineer",
    location: "Hyderabad",
    workMode: "ONSITE",
    ctcLpa: 5.5,
    driveDate: "2026-12-24",
    timeSlot: "10:00-13:00",
    seats: 2,
    priority: 8,
    criteria: { cgpa: 6.0, aptitude: 55, coding: 45, communication: 50, maxBacklogs: 1, minTenth: 60, minTwelfth: 60, allowedDepartments: [] },
    weights: { aptitude: 0.4, coding: 0.3, communication: 0.3 },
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
    await Promise.all([
      Student.deleteMany({}),
      ShortlistState.deleteMany({}),
      AuditLog.deleteMany({}),
      IdempotencyKey.deleteMany({})
    ]);

    await Promise.all([
      Student.syncIndexes(),
      ShortlistState.syncIndexes(),
      AuditLog.syncIndexes(),
      IdempotencyKey.syncIndexes()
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
      `Seed complete: inserted ${SAMPLE_STUDENTS.length} students and ${SAMPLE_COMPANIES.length} placement drives.`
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
