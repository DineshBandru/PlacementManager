"use strict";

const mongoose = require("mongoose");

const studentSchema = new mongoose.Schema(
  {
    id: {
      type: String,
      required: [true, "Student ID is required."],
      trim: true,
      match: [/^\d+$/, "Student ID must contain only digits."]
    },
    name: {
      type: String,
      required: [true, "Name is required."],
      trim: true,
      minlength: [1, "Name cannot be empty."]
    },
    department: {
      type: String,
      required: [true, "Department is required."],
      trim: true,
      uppercase: true,
      minlength: [1, "Department cannot be empty."]
    },
    // Dynamic semester-to-semester B.Tech academic & assessment fields
    currentSemester: {
      type: Number,
      default: null,
      min: [1, "Semester must be between 1 and 8."],
      max: [8, "Semester must be between 1 and 8."],
      validate: {
        validator: v => v === null || Number.isInteger(v),
        message: "Semester must be a whole number between 1 and 8."
      }
    },
    cgpa: {
      type: Number,
      required: [true, "CGPA is required."],
      min: [0, "CGPA must be between 0 and 10."],
      max: [10, "CGPA must be between 0 and 10."]
    },
    activeBacklogs: {
      type: Number,
      default: 0,
      min: [0, "Active backlogs cannot be negative."],
      validate: {
        validator: Number.isInteger,
        message: "Active backlogs must be a whole number of 0 or more."
      }
    },
    aptitude: {
      type: Number,
      required: [true, "Aptitude score is required."],
      min: [0, "Aptitude must be between 0 and 100."],
      max: [100, "Aptitude must be between 0 and 100."],
      validate: {
        validator: Number.isInteger,
        message: "Aptitude must be a whole number between 0 and 100."
      }
    },
    coding: {
      type: Number,
      required: [true, "Coding score is required."],
      min: [0, "Coding must be between 0 and 100."],
      max: [100, "Coding must be between 0 and 100."],
      validate: {
        validator: Number.isInteger,
        message: "Coding must be a whole number between 0 and 100."
      }
    },
    communication: {
      type: Number,
      required: [true, "Communication score is required."],
      min: [0, "Communication must be between 0 and 100."],
      max: [100, "Communication must be between 0 and 100."],
      validate: {
        validator: Number.isInteger,
        message: "Communication must be a whole number between 0 and 100."
      }
    },
    // Static one-time 10th and 12th/Diploma percentages (stored once, checked across all drives)
    tenthPercent: {
      type: Number,
      default: null,
      min: [0, "10th percentage must be between 0 and 100."],
      max: [100, "10th percentage must be between 0 and 100."]
    },
    twelfthPercent: {
      type: Number,
      default: null,
      min: [0, "12th percentage must be between 0 and 100."],
      max: [100, "12th percentage must be between 0 and 100."]
    },
    placementStatus: {
      type: String,
      enum: ["ELIGIBLE_POOL", "OPTED_OUT", "DEBARRED"],
      default: "ELIGIBLE_POOL"
    },
    preferredLocations: {
      type: [String],
      default: []
    },
    declineCount: {
      type: Number,
      default: 0,
      min: [0, "Decline count cannot be negative."]
    },
    isDeleted: {
      type: Boolean,
      default: false
    }
  },
  {
    collection: "students",
    timestamps: true,
    versionKey: false
  }
);

// Partial unique index on natural student id for active (non-deleted) records.
studentSchema.index(
  { id: 1 },
  {
    unique: true,
    partialFilterExpression: {
      isDeleted: false
    }
  }
);

// Query index required by Phase 2 Part B for CGPA + Aptitude filtering.
studentSchema.index({ cgpa: -1, aptitude: -1 });

// Query index for active student department filtering and reporting.
studentSchema.index({ isDeleted: 1, department: 1 });

module.exports = mongoose.models.Student || mongoose.model("Student", studentSchema);
