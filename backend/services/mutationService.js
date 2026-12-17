"use strict";

const mongoose = require("mongoose");
const AppError = require("../utils/AppError");
const {
  extractIdempotencyKey,
  normalizeRequestPath,
  computeRequestHash,
  reserveIdempotencyKey,
  completeIdempotencyKey,
  releaseIdempotencyKey
} = require("./idempotencyService");

/**
 * Executes a database mutation inside a MongoDB transaction with optional Idempotency-Key support.
 *
 * Contract:
 *   const { statusCode, body } = await runMutation(req, async ({ session }) => {
 *     return { statusCode: 201, data: result };
 *   });
 *   return res.status(statusCode).json(body);
 */
async function runMutation(req, operation, deps = {}) {
  if (typeof operation !== "function") {
    throw new AppError("Mutation callback must be a function.", 500, "INTERNAL_ERROR");
  }

  const mongooseLib = deps.mongoose || mongoose;
  const idempotency = deps.idempotencyService || {
    extractIdempotencyKey,
    normalizeRequestPath,
    computeRequestHash,
    reserveIdempotencyKey,
    completeIdempotencyKey,
    releaseIdempotencyKey
  };

  const key = idempotency.extractIdempotencyKey(req);

  if (key) {
    const method = String(req.method || "POST").toUpperCase();
    const path = idempotency.normalizeRequestPath(req);
    const requestHash = idempotency.computeRequestHash({
      method,
      path,
      body: req.body
    });

    const reservation = await idempotency.reserveIdempotencyKey({
      key,
      method,
      path,
      requestHash
    });

    if (reservation.action === "REPLAY") {
      return {
        statusCode: reservation.statusCode,
        body: reservation.body,
        replayed: true
      };
    }
  }

  const session = await mongooseLib.startSession();
  let finalStatusCode = 200;
  let finalBody = null;

  try {
    await session.withTransaction(
      async () => {
        const result = await operation({ session });

        if (!result || typeof result !== "object" || !("data" in result)) {
          throw new AppError(
            "Mutation operation must return an object containing statusCode and data.",
            500,
            "INTERNAL_ERROR"
          );
        }

        finalStatusCode = result.statusCode || 200;
        finalBody = {
          success: true,
          data: result.data
        };

        if (key) {
          await idempotency.completeIdempotencyKey({
            key,
            statusCode: finalStatusCode,
            response: finalBody,
            session
          });
        }
      },
      {
        readConcern: { level: "snapshot" },
        writeConcern: { w: "majority" }
      }
    );

    return {
      statusCode: finalStatusCode,
      body: finalBody,
      replayed: false
    };
  } catch (error) {
    if (key) {
      await idempotency.releaseIdempotencyKey({ key }).catch(() => {});
    }
    throw error;
  } finally {
    await session.endSession();
  }
}

module.exports = {
  runMutation
};
