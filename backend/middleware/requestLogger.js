"use strict";

/**
 * Logs each HTTP request with method, path, response status, and latency.
 */
function requestLogger(req, res, next) {
  const start = process.hrtime.bigint();

  res.on("finish", () => {
    if (process.env.NODE_ENV === "test") return;

    const elapsedMs = Number(process.hrtime.bigint() - start) / 1e6;
    const pathOnly = (req.originalUrl || req.url || "").split("?")[0];
    console.log(
      `[${new Date().toISOString()}] ${req.method} ${pathOnly} ${res.statusCode} ${elapsedMs.toFixed(1)}ms`
    );
  });

  next();
}

module.exports = requestLogger;
