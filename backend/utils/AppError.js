"use strict";

/**
 * Custom operational error carrying an HTTP status code and machine-readable error code.
 * Supports both `new AppError(...)` and `AppError(...)` invocation.
 */
function AppError(message, statusCode = 500, code = "INTERNAL_ERROR") {
  if (!(this instanceof AppError)) {
    return new AppError(message, statusCode, code);
  }

  Error.call(this, message);
  this.name = "AppError";
  this.message = message;
  this.statusCode = statusCode;
  this.code = code;
  this.isOperational = true;

  if (Error.captureStackTrace) {
    Error.captureStackTrace(this, AppError);
  }
}

AppError.prototype = Object.create(Error.prototype);
AppError.prototype.constructor = AppError;
AppError.AppError = AppError;

module.exports = AppError;
