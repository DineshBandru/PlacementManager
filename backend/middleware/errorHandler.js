"use strict";

const AppError = require("../utils/AppError");
const { sanitizeErrorMessage } = require("../config/database");

function mapError(err) {
  if (err instanceof AppError || err?.isOperational) {
    return {
      statusCode: err.statusCode || 500,
      code: err.code || "INTERNAL_ERROR",
      message: err.message || "Request failed."
    };
  }

  // Malformed JSON request payload from express.json()
  if (err instanceof SyntaxError && err.status === 400 && "body" in err) {
    return {
      statusCode: 400,
      code: "VALIDATION_ERROR",
      message: "Malformed JSON request body."
    };
  }

  // Mongoose schema validation error
  if (err && err.name === "ValidationError") {
    const messages = Object.values(err.errors || {})
      .map((item) => item && item.message)
      .filter(Boolean);
    return {
      statusCode: 400,
      code: "VALIDATION_ERROR",
      message: messages.length > 0 ? messages.join("; ") : "Validation failed."
    };
  }

  // Malformed ObjectId or type cast failure
  if (err && (err.name === "CastError" || err.name === "BSONError" || err.name === "BSONTypeError")) {
    return {
      statusCode: 400,
      code: "VALIDATION_ERROR",
      message: `Invalid identifier or value for field "${err.path || "id"}".`
    };
  }

  // MongoDB duplicate key conflict
  if (err && (err.code === 11000 || err.code === 11001)) {
    const fields = Object.keys(err.keyPattern || err.keyValue || {});
    const fieldLabel = fields.length > 0 ? fields.join(", ") : "record";
    return {
      statusCode: 409,
      code: "DUPLICATE",
      message: `Duplicate value for ${fieldLabel}.`
    };
  }

  return {
    statusCode: 500,
    code: "INTERNAL_ERROR",
    message: "An unexpected internal error occurred."
  };
}

/**
 * Central Express error handling middleware.
 * Never leaks stack traces or database credentials to API clients.
 */
function errorHandler(err, req, res, next) {
  if (res.headersSent) {
    return next(err);
  }

  const mapped = mapError(err);

  if (mapped.statusCode >= 500 && process.env.NODE_ENV !== "test") {
    console.error("[Error]", sanitizeErrorMessage(err && err.message));
  }

  return res.status(mapped.statusCode).json({
    success: false,
    error: {
      code: mapped.code,
      message: mapped.message
    }
  });
}

module.exports = errorHandler;
module.exports.mapError = mapError;
