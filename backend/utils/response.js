"use strict";

/**
 * Standard success response helper used by all API controllers.
 */
function sendSuccess(res, data, statusCode = 200) {
  return res.status(statusCode).json({
    success: true,
    data
  });
}

module.exports = {
  sendSuccess
};
