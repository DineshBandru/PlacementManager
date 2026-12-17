"use strict";

const mongoose = require("mongoose");

const idempotencyKeySchema = new mongoose.Schema(
  {
    key: {
      type: String,
      required: true,
      trim: true
    },
    method: {
      type: String,
      required: true,
      uppercase: true,
      trim: true
    },
    path: {
      type: String,
      required: true,
      trim: true
    },
    requestHash: {
      type: String,
      required: true
    },
    status: {
      type: String,
      required: true,
      enum: ["IN_PROGRESS", "COMPLETED"],
      default: "IN_PROGRESS"
    },
    statusCode: {
      type: Number,
      default: null
    },
    response: {
      type: mongoose.Schema.Types.Mixed,
      default: null
    },
    createdAt: {
      type: Date,
      required: true,
      default: Date.now
    }
  },
  {
    collection: "idempotencykeys",
    versionKey: false
  }
);

idempotencyKeySchema.index({ key: 1 }, { unique: true });

const IdempotencyKey =
  mongoose.models.IdempotencyKey || mongoose.model("IdempotencyKey", idempotencyKeySchema);

module.exports = IdempotencyKey;
