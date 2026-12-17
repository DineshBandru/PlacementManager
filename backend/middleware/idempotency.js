"use strict";

const {
  extractIdempotencyKey,
  normalizeRequestPath,
  computeRequestHash,
  findCompletedReplay
} = require("../services/idempotencyService");

/**
 * Validates optional Idempotency-Key header and short-circuits completed replays.
 * Atomic key reservation and concurrency locking are enforced by runMutation().
 */
async function idempotencyMiddleware(req, res, next) {
  try {
    const key = extractIdempotencyKey(req);
    if (!key) {
      return next();
    }

    req.idempotencyKey = key;

    if (req.method === "POST") {
      const requestHash = computeRequestHash({
        method: req.method,
        path: normalizeRequestPath(req),
        body: req.body
      });

      const replay = await findCompletedReplay({ key, requestHash });
      if (replay) {
        return res.status(replay.statusCode).json(replay.body);
      }
    }

    return next();
  } catch (error) {
    return next(error);
  }
}

module.exports = idempotencyMiddleware;
