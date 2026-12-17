"use strict";

const mongoose = require("mongoose");

const allocationLockSchema = new mongoose.Schema(
  {
    _id: { type: String, required: true },
    locked: { type: Boolean, default: false },
    lockedAt: { type: Date, default: null }
  },
  {
    collection: "allocationlocks",
    versionKey: false
  }
);

module.exports = mongoose.models.AllocationLock || mongoose.model("AllocationLock", allocationLockSchema);
