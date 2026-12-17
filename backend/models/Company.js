"use strict";

const mongoose = require("mongoose");

const companySchema = new mongoose.Schema(
  {
    companyCode: {
      type: String,
      required: [true, "Company code is required."],
      trim: true,
      uppercase: true
    },
    name: {
      type: String,
      required: [true, "Company name is required."],
      trim: true
    },
    role: {
      type: String,
      default: "Software Engineer",
      trim: true
    },
    location: {
      type: String,
      default: "Hyderabad",
      trim: true
    },
    workMode: {
      type: String,
      enum: ["ONSITE", "HYBRID", "REMOTE"],
      default: "HYBRID"
    },
    ctcLpa: {
      type: Number,
      default: 0,
      min: [0, "CTC cannot be negative."]
    },
    driveDate: {
      type: String,
      default: "2026-12-17",
      match: [/^\d{4}-\d{2}-\d{2}$/, "driveDate must follow YYYY-MM-DD format."]
    },
    timeSlot: {
      type: String,
      default: "10:00-13:00",
      trim: true
    },
    seats: {
      type: Number,
      required: [true, "Seat count is required."],
      min: [1, "Seats must be at least 1."]
    },
    priority: {
      type: Number,
      required: [true, "Priority order is required."],
      min: [1, "Priority must be at least 1."]
    },
    criteria: {
      cgpa: { type: Number, required: true, min: 0, max: 10 },
      aptitude: { type: Number, required: true, min: 0, max: 100 },
      coding: { type: Number, required: true, min: 0, max: 100 },
      communication: { type: Number, required: true, min: 0, max: 100 },
      maxBacklogs: { type: Number, default: 0, min: 0 },
      minTenth: { type: Number, default: 0, min: 0, max: 100 },
      minTwelfth: { type: Number, default: 0, min: 0, max: 100 },
      allowedDepartments: {
        type: [String],
        default: []
      }
    },
    weights: {
      aptitude: { type: Number, required: true, min: 0, max: 1 },
      coding: { type: Number, required: true, min: 0, max: 1 },
      communication: { type: Number, required: true, min: 0, max: 1 }
    },
    status: {
      type: String,
      enum: ["OPEN", "ALLOCATED", "CLOSED"],
      default: "OPEN"
    },
    isDeleted: {
      type: Boolean,
      default: false
    }
  },
  {
    collection: "companies",
    timestamps: true,
    versionKey: false
  }
);

companySchema.index(
  { companyCode: 1 },
  { unique: true, partialFilterExpression: { isDeleted: false } }
);
companySchema.index({ priority: 1, isDeleted: 1 });

module.exports = mongoose.models.Company || mongoose.model("Company", companySchema);
