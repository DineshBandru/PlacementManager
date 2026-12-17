"use strict";

/**
 * Custom operational error carrying an HTTP status code and machine-readable error code.
 * Supports both `new AppError(...)` and `AppError(...)` invocation.
 */
function AppError(message, statusCode = 500, code = "INTERNAL_ERROR") {
  if (!(this instanceof AppError)) {
    return new AppError(message, statusCode, code);
  }

  let resolvedMessage = message;
  let resolvedStatusCode = statusCode;
  let resolvedCode = code;

  // Support alternate (statusCode, code, message) signature if passed by a caller
  if (typeof message === "number") {
    resolvedStatusCode = message;
    resolvedCode = typeof statusCode === "string" ? statusCode : "INTERNAL_ERROR";
    resolvedMessage = typeof code === "string" ? code : "Request failed.";
  }

  Error.call(this, resolvedMessage);
  this.name = "AppError";
  this.message = resolvedMessage;
  this.statusCode = resolvedStatusCode || 500;
  this.code = resolvedCode || "INTERNAL_ERROR";
  this.status = `${this.statusCode}`.startsWith("4") ? "fail" : "error";
  this.isOperational = true;

  if (Error.captureStackTrace) {
    Error.captureStackTrace(this, AppError);
  }
}

AppError.prototype = Object.create(Error.prototype);
AppError.prototype.constructor = AppError;
AppError.AppError = AppError;

module.exports = AppError;
