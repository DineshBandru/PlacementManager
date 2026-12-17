"use strict";

const mongoose = require("mongoose");

function sanitizeErrorMessage(message) {
  if (!message) return "Database error";
  return String(message).replace(/mongodb(\+srv)?:\/\/[^@\s]+@/gi, "mongodb$1://<redacted>@");
}

function validateDatabaseConfig(env = process.env) {
  const uri = env.MONGODB_URI ? String(env.MONGODB_URI).trim() : "";
  if (!uri) {
    throw new Error(
      "Missing required environment variable: MONGODB_URI. Configure MONGODB_URI in your .env file before starting the server."
    );
  }

  if (!/^mongodb(\+srv)?:\/\//i.test(uri)) {
    throw new Error(
      "Invalid MONGODB_URI format. Connection string must begin with mongodb:// or mongodb+srv://."
    );
  }

  return uri;
}

async function connectDatabase(uriOverride) {
  const uri = validateDatabaseConfig(
    uriOverride !== undefined ? { MONGODB_URI: uriOverride } : process.env
  );

  try {
    await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 10000
    });

    const { host, name } = mongoose.connection;
    console.log(`[Database] Connected to MongoDB (${host}/${name})`);
    return mongoose.connection;
  } catch (error) {
    throw new Error(`MongoDB connection failed: ${sanitizeErrorMessage(error.message)}`);
  }
}

async function disconnectDatabase() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}

module.exports = {
  validateDatabaseConfig,
  connectDatabase,
  disconnectDatabase,
  sanitizeErrorMessage
};
