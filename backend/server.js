"use strict";

require("dotenv").config();

const app = require("./app");
const { connectDatabase, disconnectDatabase, sanitizeErrorMessage } = require("./config/database");

function parsePort(rawPort) {
  if (rawPort === undefined || rawPort === "") return 3000;
  const port = Number(rawPort);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`Invalid PORT environment variable: "${rawPort}". Must be an integer between 1 and 65535.`);
  }
  return port;
}

async function startServer() {
  try {
    const port = parsePort(process.env.PORT);
    await connectDatabase();

    const server = app.listen(port, () => {
      console.log(`[Server] PlacementManager listening on http://localhost:${port}`);
    });

    const shutdown = async (signal) => {
      console.log(`[Server] ${signal} received, shutting down gracefully...`);
      server.close(async () => {
        await disconnectDatabase().catch(() => {});
        process.exit(0);
      });
    };

    process.on("SIGINT", () => shutdown("SIGINT"));
    process.on("SIGTERM", () => shutdown("SIGTERM"));

    return server;
  } catch (error) {
    console.error("[Startup Error]", sanitizeErrorMessage(error.message));
    process.exit(1);
  }
}

if (require.main === module) {
  startServer();
}

module.exports = {
  startServer,
  parsePort
};
