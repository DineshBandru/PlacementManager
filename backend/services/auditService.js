"use strict";

const mongoose = require("mongoose");
const AuditLog = require("../models/AuditLog");
const AppError = require("../utils/AppError");

const VALID_ACTIONS = new Set(["CREATE", "UPDATE", "DELETE"]);

function isValidObjectId(value) {
  if (!value) return false;
  if (value instanceof mongoose.Types.ObjectId) return true;
  return typeof value === "string" && /^[a-fA-F0-9]{24}$/.test(value);
}

/**
 * Persists an audit trail entry for a CREATE, UPDATE, or DELETE mutation.
 * Participates in the caller's MongoDB session when provided.
 */
async function writeAudit({
  collection,
  recordId,
  action,
  oldValue = null,
  newValue = null,
  session = null
}) {
  const collectionName = String(collection || "").trim();
  if (!collectionName) {
    throw new AppError("Audit collection name is required.", 400, "VALIDATION_ERROR");
  }

  // Never recursively audit audit-log writes.
  if (collectionName.toLowerCase() === "auditlogs") {
    return null;
  }

  if (!VALID_ACTIONS.has(action)) {
    throw new AppError("Invalid audit action. Must be CREATE, UPDATE, or DELETE.", 400, "VALIDATION_ERROR");
  }

  if (!isValidObjectId(recordId)) {
    throw new AppError("Valid MongoDB recordId is required for audit logging.", 400, "VALIDATION_ERROR");
  }

  const entry = new AuditLog({
    collection: collectionName,
    recordId: new mongoose.Types.ObjectId(recordId),
    action,
    oldValue: oldValue === undefined ? null : oldValue,
    newValue: newValue === undefined ? null : newValue,
    time: new Date()
  });

  await entry.save(session ? { session } : undefined);
  return entry.toObject();
}

/**
 * Queries audit logs in chronological order, optionally filtered by recordId.
 */
async function getAuditLogs({ recordId } = {}) {
  const filter = {};

  if (recordId !== undefined && recordId !== null && String(recordId).trim() !== "") {
    const normalizedId = String(recordId).trim();
    if (!isValidObjectId(normalizedId)) {
      throw new AppError("Invalid recordId identifier.", 400, "VALIDATION_ERROR");
    }
    filter.recordId = new mongoose.Types.ObjectId(normalizedId);
  }

  return AuditLog.find(filter).sort({ time: 1, _id: 1 }).lean();
}

module.exports = {
  writeAudit,
  getAuditLogs,
  isValidObjectId
};
