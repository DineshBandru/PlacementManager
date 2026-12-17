"use strict";

const crypto = require("crypto");
const IdempotencyKey = require("../models/IdempotencyKey");
const AppError = require("../utils/AppError");

const MAX_KEY_LENGTH = 255;
const DEFAULT_WAIT_TIMEOUT_MS = 5000;
const DEFAULT_POLL_INTERVAL_MS = 50;
const MAX_RESERVATION_ATTEMPTS = 3;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function canonicalizeValue(value) {
  if (value === null || value === undefined) return value;
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(canonicalizeValue);
  if (typeof value === "object") {
    const sorted = {};
    for (const key of Object.keys(value).sort()) {
      const normalized = canonicalizeValue(value[key]);
      if (normalized !== undefined) {
        sorted[key] = normalized;
      }
    }
    return sorted;
  }
  return value;
}

function normalizeRequestPath(req) {
  const raw = req.originalUrl || `${req.baseUrl || ""}${req.path || ""}` || "/";
  return String(raw).split("?")[0];
}

function computeRequestHash({ method, path, body }) {
  const payload = JSON.stringify({
    method: String(method || "POST").toUpperCase(),
    path: String(path || "/"),
    body: canonicalizeValue(body === undefined ? {} : body)
  });

  return crypto.createHash("sha256").update(payload).digest("hex");
}

function extractIdempotencyKey(req) {
  const raw = typeof req.get === "function" ? req.get("Idempotency-Key") : req.headers?.["idempotency-key"];
  if (raw === undefined || raw === null) return null;

  const trimmed = String(raw).trim();
  if (!trimmed) return null;

  if (trimmed.length > MAX_KEY_LENGTH) {
    throw new AppError(
      `Idempotency-Key header must not exceed ${MAX_KEY_LENGTH} characters.`,
      400,
      "VALIDATION_ERROR"
    );
  }

  return trimmed;
}

function isDuplicateKeyError(error) {
  return Boolean(error && (error.code === 11000 || error.code === 11001));
}

/**
 * Atomically reserves an Idempotency-Key or waits/replays an existing key.
 * Uses unique-index insertion first to eliminate check-then-create race conditions.
 */
async function reserveIdempotencyKey(
  { key, method, path, requestHash },
  options = {}
) {
  const model = options.IdempotencyKeyModel || IdempotencyKey;
  const waitTimeoutMs = options.waitTimeoutMs ?? DEFAULT_WAIT_TIMEOUT_MS;
  const pollIntervalMs = options.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS;

  for (let attempt = 0; attempt < MAX_RESERVATION_ATTEMPTS; attempt += 1) {
    try {
      await model.create({
        key,
        method: String(method).toUpperCase(),
        path,
        requestHash,
        status: "IN_PROGRESS",
        statusCode: null,
        response: null,
        createdAt: new Date()
      });

      return { action: "EXECUTE" };
    } catch (error) {
      if (!isDuplicateKeyError(error)) {
        throw error;
      }
    }

    const deadline = Date.now() + waitTimeoutMs;
    let shouldRetryReservation = false;

    while (Date.now() <= deadline) {
      const existing = await model.findOne({ key }).lean();

      if (!existing) {
        shouldRetryReservation = true;
        break;
      }

      if (existing.requestHash !== requestHash) {
        throw new AppError(
          "Idempotency-Key was already used with a different request.",
          409,
          "IDEMPOTENCY_CONFLICT"
        );
      }

      if (existing.status === "COMPLETED") {
        return {
          action: "REPLAY",
          statusCode: existing.statusCode,
          body: existing.response
        };
      }

      await sleep(pollIntervalMs);
    }

    if (!shouldRetryReservation) {
      throw new AppError(
        "A request with this Idempotency-Key is currently in progress. Please retry shortly.",
        409,
        "IDEMPOTENCY_IN_PROGRESS"
      );
    }
  }

  throw new AppError(
    "Unable to reserve Idempotency-Key due to concurrent contention. Please retry.",
    409,
    "IDEMPOTENCY_IN_PROGRESS"
  );
}

async function completeIdempotencyKey(
  { key, statusCode, response, session },
  options = {}
) {
  const model = options.IdempotencyKeyModel || IdempotencyKey;
  await model.updateOne(
    { key, status: "IN_PROGRESS" },
    {
      $set: {
        status: "COMPLETED",
        statusCode,
        response
      }
    },
    session ? { session } : undefined
  );
}

async function releaseIdempotencyKey({ key }, options = {}) {
  const model = options.IdempotencyKeyModel || IdempotencyKey;
  await model.deleteOne({ key, status: "IN_PROGRESS" });
}

async function findCompletedReplay({ key, requestHash }, options = {}) {
  const model = options.IdempotencyKeyModel || IdempotencyKey;
  const existing = await model.findOne({ key }).lean();
  if (!existing) return null;

  if (existing.requestHash !== requestHash) {
    throw new AppError(
      "Idempotency-Key was already used with a different request.",
      409,
      "IDEMPOTENCY_CONFLICT"
    );
  }

  if (existing.status === "COMPLETED") {
    return {
      statusCode: existing.statusCode,
      body: existing.response
    };
  }

  return null;
}

module.exports = {
  canonicalizeValue,
  normalizeRequestPath,
  computeRequestHash,
  extractIdempotencyKey,
  reserveIdempotencyKey,
  completeIdempotencyKey,
  releaseIdempotencyKey,
  findCompletedReplay
};
