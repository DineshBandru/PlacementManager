"use strict";

require("dotenv").config();
const mongoose = require("mongoose");
const Student = require("../models/Student");

function summarizeExecution(explainResult) {
  const stats = explainResult.executionStats || {};
  const winningPlan = explainResult.queryPlanner?.winningPlan || {};
  const stage =
    winningPlan.stage ||
    winningPlan.inputStage?.stage ||
    "UNKNOWN";

  return {
    nReturned: stats.nReturned ?? 0,
    totalDocsExamined: stats.totalDocsExamined ?? 0,
    totalKeysExamined: stats.totalKeysExamined ?? 0,
    winningPlanStage: stage
  };
}

async function explainIndexes() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error("MONGODB_URI is required to run explainIndexes.");
  }

  await mongoose.connect(uri);

  try {
    await Student.syncIndexes();

    const query = { cgpa: { $gte: 7.5 }, aptitude: { $gte: 70 }, isDeleted: false };

    const withoutIndexExplain = await Student.find(query)
      .hint({ $natural: 1 })
      .explain("executionStats");

    const withIndexExplain = await Student.find(query)
      .hint({ cgpa: -1, aptitude: -1 })
      .explain("executionStats");

    console.log("Query:", JSON.stringify(query));
    console.log("Without query index (COLLSCAN):", summarizeExecution(withoutIndexExplain));
    console.log("With query index { cgpa: -1, aptitude: -1 }:", summarizeExecution(withIndexExplain));
  } finally {
    await mongoose.disconnect();
  }
}

if (require.main === module) {
  explainIndexes().catch(err => {
    console.error("explainIndexes failed:", err.message);
    process.exit(1);
  });
}

module.exports = { summarizeExecution, explainIndexes };
