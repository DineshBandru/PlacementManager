"use strict";

const mongoose = require("mongoose");

const auditLogSchema = new mongoose.Schema(
  {
    collection: {
      type: String,
      required: true,
      trim: true
    },
    recordId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      index: true
    },
    action: {
      type: String,
      required: true,
      enum: ["CREATE", "UPDATE", "DELETE"]
    },
    oldValue: {
      type: mongoose.Schema.Types.Mixed,
      default: null
    },
    newValue: {
      type: mongoose.Schema.Types.Mixed,
      default: null
    },
    time: {
      type: Date,
      required: true,
      default: Date.now
    }
  },
  {
    collection: "auditlogs",
    versionKey: false,
    suppressReservedKeysWarning: true
  }
);

auditLogSchema.index({ recordId: 1, time: 1 });
auditLogSchema.index({ time: 1 });

const AuditLog = mongoose.models.AuditLog || mongoose.model("AuditLog", auditLogSchema);

module.exports = AuditLog;
