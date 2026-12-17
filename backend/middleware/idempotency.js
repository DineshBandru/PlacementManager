"use strict";

const mongoose = require("mongoose");
const {
  extractIdempotencyKey,
  normalizeRequestPath,
  computeRequestHash,
  findCompletedReplay
} = require("../services/idempotencyService");

/**
 * Validates optional Idempotency-Key header, attaches req.withTransaction helper,
 * and short-circuits completed replays.
 * Atomic key reservation and concurrency locking are enforced by runMutation().
 */
async function idempotencyMiddleware(req, res, next) {
  try {
    req.withTransaction = async (operation) => {
      const session = await mongoose.startSession();
      let result;
      try {
        await session.withTransaction(
          async () => {
            result = await operation(session);
          },
          {
            readConcern: { level: "snapshot" },
            writeConcern: { w: "majority" }
          }
        );
        return result;
      } finally {
        await session.endSession();
      }
    };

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
