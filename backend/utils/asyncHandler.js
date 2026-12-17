"use strict";

/**
 * Wraps an async Express route handler and forwards rejected promises to Express error middleware.
 */
function asyncHandler(handler) {
  return function wrappedAsyncHandler(req, res, next) {
    Promise.resolve(handler(req, res, next)).catch(next);
  };
}

asyncHandler.asyncHandler = asyncHandler;

module.exports = asyncHandler;
