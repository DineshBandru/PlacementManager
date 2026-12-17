"use strict";

const mongoose = require("mongoose");

const shortlistSchema = new mongoose.Schema(
  {
    studentId: {
      type: String,
      required: true,
      trim: true
    },
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Company",
      required: true
    },
    companyCode: {
      type: String,
      required: true,
      trim: true,
      uppercase: true
    },
    companyName: {
      type: String,
      required: true,
      trim: true
    },
    score: {
      type: Number,
      required: true
    },
    rank: {
      type: Number,
      required: true,
      min: 1
    },
    status: {
      type: String,
      enum: [
        "SELECTED",
        "SHORTLISTED",
        "OFFERED",
        "ACCEPTED",
        "DECLINED",
        "REJECTED",
        "WAITLISTED",
        "WITHDRAWN"
      ],
      default: "SHORTLISTED"
    },
    reason: {
      type: String,
      default: null
    },
    isDeleted: {
      type: Boolean,
      default: false
    }
  },
  {
    collection: "shortlists",
    timestamps: true,
    versionKey: false
  }
);

// Guarantees a student can hold at most ONE final locked offer across all companies.
shortlistSchema.index(
  { studentId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      isDeleted: false,
      status: { $in: ["SELECTED", "ACCEPTED"] }
    }
  }
);

// Guarantees each seat rank within a company can only be filled once concurrently.
shortlistSchema.index(
  { companyId: 1, rank: 1 },
  {
    unique: true,
    partialFilterExpression: {
      isDeleted: false,
      status: { $in: ["SELECTED", "ACCEPTED"] }
    }
  }
);

shortlistSchema.index({ companyId: 1, status: 1, isDeleted: 1 });

module.exports = mongoose.models.Shortlist || mongoose.model("Shortlist", shortlistSchema);
