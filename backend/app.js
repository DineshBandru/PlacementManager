"use strict";

const fs = require("fs");
const path = require("path");
const express = require("express");
const requestLogger = require("./middleware/requestLogger");
const errorHandler = require("./middleware/errorHandler");
const idempotencyMiddleware = require("./middleware/idempotency");
const apiRouter = require("./routes");
const AppError = require("./utils/AppError");

const app = express();
const rootDir = path.resolve(__dirname, "..");

app.disable("x-powered-by");

app.use(express.json());
app.use(requestLogger);

// Serve only permitted static frontend assets (never expose backend/, .env, or config files)
app.use("/css", express.static(path.join(rootDir, "css")));
app.use("/js", express.static(path.join(rootDir, "js")));

function serveHtmlPage(filename) {
  const filePath = path.join(rootDir, filename);
  return (req, res, next) => {
    if (!fs.existsSync(filePath)) {
      return next(new AppError(`Page not found: ${filename}`, 404, "NOT_FOUND"));
    }
    return res.sendFile(filePath);
  };
}

app.get(["/", "/index.html"], serveHtmlPage("index.html"));
app.get("/students.html", serveHtmlPage("students.html"));
app.get("/shortlist.html", serveHtmlPage("shortlist.html"));

// Idempotency key validation and replay handling on API routes
app.use("/api/v1", idempotencyMiddleware, apiRouter);

// Standard 404 for unknown routes
app.use((req, res, next) => {
  next(new AppError(`Route not found: ${req.method} ${req.originalUrl}`, 404, "NOT_FOUND"));
});

// Central error handler
app.use(errorHandler);

module.exports = app;
