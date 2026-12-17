"use strict";

const mongoose = require("mongoose");
const AppError = require("../utils/AppError");

const DEFAULT_CRITERIA = Object.freeze({
  cgpa: 7.0,
  aptitude: 60,
  coding: 50,
  communication: 50
});

function loadDeveloper3Eligibility() {
  const candidatePaths = [
    "./eligibilityService",
    "../utils/eligibility",
    "../utils/eligibilityCriteria"
  ];

  for (const modulePath of candidatePaths) {
    try {
      return require(modulePath);
    } catch (error) {
      if (error && error.code === "MODULE_NOT_FOUND") {
        continue;
      }
      throw error;
    }
  }

  return null;
}

function resolveEligibilityConfig() {
  const shared = loadDeveloper3Eligibility();
  const criteria = (shared && (shared.ELIGIBILITY_CRITERIA || shared.CRITERIA)) || DEFAULT_CRITERIA;

  // Build valid MongoDB aggregation ($addFields) expressions from shared criteria
  const eligibilityExpr = (shared && (shared.ELIGIBILITY_EXPR || shared.eligibilityExpression)) || {
    $and: [
      { $gte: ["$cgpa", criteria.cgpa] },
      { $gte: ["$aptitude", criteria.aptitude] },
      { $gte: ["$coding", criteria.coding] },
      { $gte: ["$communication", criteria.communication] }
    ]
  };

  const sharedScoreExpr =
    shared && typeof shared.getScoreExpression === "function"
      ? shared.getScoreExpression()
      : null;

  const scoreExpr =
    (shared && (shared.SCORE_EXPR || shared.scoreExpression)) ||
    sharedScoreExpr || {
      $divide: [
        {
          $add: [
            { $multiply: ["$aptitude", 30] },
            { $multiply: ["$coding", 40] },
            { $multiply: ["$communication", 30] }
          ]
        },
        100
      ]
    };

  const reasonsExpr = (shared && (shared.REASONS_EXPR || shared.reasonsExpression)) || {
    $concatArrays: [
      {
        $cond: [
          { $lt: ["$cgpa", criteria.cgpa] },
          [`CGPA below ${criteria.cgpa.toFixed(1)}`],
          []
        ]
      },
      {
        $cond: [
          { $lt: ["$aptitude", criteria.aptitude] },
          [`Aptitude below ${criteria.aptitude}`],
          []
        ]
      },
      {
        $cond: [
          { $lt: ["$coding", criteria.coding] },
          [`Coding below ${criteria.coding}`],
          []
        ]
      },
      {
        $cond: [
          { $lt: ["$communication", criteria.communication] },
          [`Communication below ${criteria.communication}`],
          []
        ]
      }
    ]
  };

  return {
    criteria,
    eligibilityExpr,
    scoreExpr,
    reasonsExpr
  };
}

function getDbOrThrow(mongooseLib = mongoose) {
  if (!mongooseLib.connection || mongooseLib.connection.readyState !== 1 || !mongooseLib.connection.db) {
    throw new AppError("Database connection is unavailable.", 503, "SERVICE_UNAVAILABLE");
  }
  return mongooseLib.connection.db;
}

function getStudentsCollection(mongooseLib = mongoose) {
  const db = getDbOrThrow(mongooseLib);
  if (mongooseLib.models && mongooseLib.models.Student && mongooseLib.models.Student.collection) {
    return mongooseLib.models.Student.collection;
  }
  return db.collection("students");
}

async function countShortlistedStudents(mongooseLib = mongoose, eligibilityExpr) {
  const db = getDbOrThrow(mongooseLib);
  const studentsCol = getStudentsCollection(mongooseLib);

  // Strategy 1: Flag stored directly on Student document (isShortlisted / shortlisted)
  const flagAgg = await studentsCol
    .aggregate([
      {
        $match: {
          isDeleted: { $ne: true },
          $or: [{ isShortlisted: true }, { shortlisted: true }]
        }
      },
      { $addFields: { isEligible: eligibilityExpr } },
      { $match: { isEligible: true } },
      { $count: "count" }
    ])
    .toArray();

  if (flagAgg.length > 0 && flagAgg[0].count > 0) {
    return flagAgg[0].count;
  }

  // Strategy 2: Developer 3 ShortlistState collection (shortliststates) — query directly without listCollections()
  try {
    const stateCol = db.collection("shortliststates");
    if (!stateCol || typeof stateCol.findOne !== "function") {
      return 0;
    }

    const allocDoc = await stateCol.findOne({ key: "allocations", isDeleted: { $ne: true } });
    if (allocDoc && Array.isArray(allocDoc.metadata?.items)) {
      const placedIds = [
        ...new Set(
          allocDoc.metadata.items
            .filter((i) => !i.isDeleted && ["SELECTED", "ACCEPTED"].includes(i.status))
            .map((i) => i.studentId)
        )
      ];
      if (placedIds.length > 0) {
        return placedIds.length;
      }
    }

    const stateDoc = await stateCol.findOne({
      isDeleted: { $ne: true },
      $or: [{ key: "placement-default" }, { key: "default" }]
    });

    if (stateDoc) {
      const ids = Array.isArray(stateDoc.studentIds)
        ? stateDoc.studentIds
        : Array.isArray(stateDoc.shortlistedStudentIds)
          ? stateDoc.shortlistedStudentIds
          : [];
      if (ids.length === 0) return 0;

      const matched = await studentsCol
        .aggregate([
          {
            $match: {
              isDeleted: { $ne: true },
              $or: [{ id: { $in: ids } }, { studentId: { $in: ids } }]
            }
          },
          { $addFields: { isEligible: eligibilityExpr } },
          { $match: { isEligible: true } },
          { $count: "count" }
        ])
        .toArray();

      return matched.length > 0 ? matched[0].count : 0;
    }
  } catch (err) {
    if (!err || !String(err.message).includes("not allowed")) {
      throw err;
    }
  }

  return 0;
}

/* Legacy fallback block removed to avoid Atlas listCollections permission errors */
async function _unusedLegacyShortlistLookup() {
  const names = new Set();
  if (false) {
    const shortlistCol = db.collection(colName);

    const shortlistAgg = await shortlistCol
      .aggregate([
        { $match: { isDeleted: { $ne: true } } },
        {
          $lookup: {
            from: studentsCol.collectionName,
            let: {
              sidStr: { $ifNull: ["$studentId", "$id"] },
              sidObj: "$student"
            },
            pipeline: [
              {
                $match: {
                  $expr: {
                    $and: [
                      { $ne: ["$isDeleted", true] },
                      eligibilityExpr,
                      {
                        $or: [
                          { $eq: ["$_id", "$$sidObj"] },
                          { $eq: ["$id", "$$sidStr"] },
                          { $eq: ["$studentId", "$$sidStr"] }
                        ]
                      }
                    ]
                  }
                }
              }
            ],
            as: "matchedStudent"
          }
        },
        { $match: { "matchedStudent.0": { $exists: true } } },
        { $count: "count" }
      ])
      .toArray();

    if (shortlistAgg.length > 0) {
      return shortlistAgg[0].count;
    }

    // Fallback for array-based shortlist document (e.g. { studentIds: [...] })
    const doc = await shortlistCol.findOne({
      $or: [{ studentIds: { $exists: true } }, { shortlistedIds: { $exists: true } }]
    });
    if (doc) {
      const ids = Array.isArray(doc.studentIds)
        ? doc.studentIds
        : Array.isArray(doc.shortlistedIds)
          ? doc.shortlistedIds
          : [];
      if (ids.length === 0) return 0;

      const matched = await studentsCol
        .aggregate([
          {
            $match: {
              isDeleted: { $ne: true },
              $or: [{ id: { $in: ids } }, { studentId: { $in: ids } }]
            }
          },
          { $addFields: { isEligible: eligibilityExpr } },
          { $match: { isEligible: true } },
          { $count: "count" }
        ])
        .toArray();

      return matched.length > 0 ? matched[0].count : 0;
    }
  }

  return 0;
}

/**
 * Computes dashboard metrics, ranked eligible students, ineligible students,
 * and department statistics using MongoDB aggregation pipelines.
 */
async function getDashboardData(deps = {}) {
  const mongooseLib = deps.mongoose || mongoose;
  const studentsCol = getStudentsCollection(mongooseLib);
  const { eligibilityExpr, scoreExpr, reasonsExpr } = resolveEligibilityConfig();

  const [facetResult] = await studentsCol
    .aggregate([
      { $match: { isDeleted: { $ne: true } } },
      {
        $addFields: {
          resolvedId: { $ifNull: ["$id", "$studentId"] },
          normalizedDepartment: {
            $cond: [
              {
                $gt: [
                  {
                    $strLenCP: {
                      $trim: { input: { $ifNull: ["$department", ""] } }
                    }
                  },
                  0
                ]
              },
              { $toUpper: { $trim: { input: "$department" } } },
              "Unspecified"
            ]
          },
          isEligible: eligibilityExpr,
          weightedScore: scoreExpr,
          reasons: reasonsExpr
        }
      },
      {
        $facet: {
          summary: [
            {
              $group: {
                _id: null,
                totalStudents: { $sum: 1 },
                eligibleStudents: { $sum: { $cond: ["$isEligible", 1, 0] } },
                ineligibleStudents: { $sum: { $cond: ["$isEligible", 0, 1] } }
              }
            },
            { $project: { _id: 0 } }
          ],
          rankedStudents: [
            { $match: { isEligible: true } },
            { $sort: { weightedScore: -1, resolvedId: 1 } },
            {
              $project: {
                _id: 1,
                id: "$resolvedId",
                name: 1,
                department: "$normalizedDepartment",
                cgpa: 1,
                aptitude: 1,
                coding: 1,
                communication: 1,
                score: { $round: ["$weightedScore", 2] }
              }
            }
          ],
          ineligibleStudentList: [
            { $match: { isEligible: false } },
            { $sort: { resolvedId: 1 } },
            {
              $project: {
                _id: 1,
                id: "$resolvedId",
                name: 1,
                department: "$normalizedDepartment",
                cgpa: 1,
                aptitude: 1,
                coding: 1,
                communication: 1,
                reasons: 1
              }
            }
          ],
          departmentStats: [
            {
              $group: {
                _id: "$normalizedDepartment",
                totalStudents: { $sum: 1 },
                eligible: { $sum: { $cond: ["$isEligible", 1, 0] } },
                ineligible: { $sum: { $cond: ["$isEligible", 0, 1] } },
                averageCgpa: { $avg: "$cgpa" },
                averageScore: {
                  $avg: { $cond: ["$isEligible", "$weightedScore", null] }
                }
              }
            },
            { $sort: { _id: 1 } },
            {
              $project: {
                _id: 0,
                department: "$_id",
                totalStudents: 1,
                eligible: 1,
                ineligible: 1,
                averageCgpa: { $round: ["$averageCgpa", 2] },
                averageScore: {
                  $cond: [
                    { $eq: ["$averageScore", null] },
                    null,
                    { $round: ["$averageScore", 2] }
                  ]
                }
              }
            }
          ]
        }
      }
    ])
    .toArray();

  const summary = (facetResult && facetResult.summary && facetResult.summary[0]) || {
    totalStudents: 0,
    eligibleStudents: 0,
    ineligibleStudents: 0
  };

  const rankedStudents = (facetResult?.rankedStudents || []).map((student, index) => ({
    ...student,
    rank: index + 1
  }));

  const shortlistedStudents = await countShortlistedStudents(mongooseLib, eligibilityExpr);

  return {
    totalStudents: summary.totalStudents,
    eligibleStudents: summary.eligibleStudents,
    ineligibleStudents: summary.ineligibleStudents,
    shortlistedStudents,
    rankedStudents,
    ineligibleStudentList: facetResult?.ineligibleStudentList || [],
    departmentStats: facetResult?.departmentStats || []
  };
}

/**
 * Generates overall and department-wise placement analytics using MongoDB aggregation.
 */
async function getDepartmentReport(deps = {}) {
  const mongooseLib = deps.mongoose || mongoose;
  const studentsCol = getStudentsCollection(mongooseLib);
  const { eligibilityExpr, scoreExpr } = resolveEligibilityConfig();

  const [reportResult] = await studentsCol
    .aggregate([
      { $match: { isDeleted: { $ne: true } } },
      {
        $addFields: {
          normalizedDepartment: {
            $cond: [
              {
                $gt: [
                  {
                    $strLenCP: {
                      $trim: { input: { $ifNull: ["$department", ""] } }
                    }
                  },
                  0
                ]
              },
              { $toUpper: { $trim: { input: "$department" } } },
              "Unspecified"
            ]
          },
          isEligible: eligibilityExpr,
          weightedScore: scoreExpr
        }
      },
      {
        $facet: {
          summary: [
            {
              $group: {
                _id: null,
                totalStudents: { $sum: 1 },
                eligibleStudents: { $sum: { $cond: ["$isEligible", 1, 0] } },
                ineligibleStudents: { $sum: { $cond: ["$isEligible", 0, 1] } },
                averageCgpa: { $avg: "$cgpa" },
                averageAptitude: { $avg: "$aptitude" },
                averageCoding: { $avg: "$coding" },
                averageCommunication: { $avg: "$communication" },
                averageWeightedScore: { $avg: "$weightedScore" },
                averageEligibleScore: {
                  $avg: { $cond: ["$isEligible", "$weightedScore", null] }
                }
              }
            },
            {
              $project: {
                _id: 0,
                totalStudents: 1,
                eligibleStudents: 1,
                ineligibleStudents: 1,
                eligibilityRate: {
                  $cond: [
                    { $gt: ["$totalStudents", 0] },
                    {
                      $round: [
                        { $multiply: [{ $divide: ["$eligibleStudents", "$totalStudents"] }, 100] },
                        2
                      ]
                    },
                    0
                  ]
                },
                averageCgpa: { $round: ["$averageCgpa", 2] },
                averageAptitude: { $round: ["$averageAptitude", 2] },
                averageCoding: { $round: ["$averageCoding", 2] },
                averageCommunication: { $round: ["$averageCommunication", 2] },
                averageWeightedScore: { $round: ["$averageWeightedScore", 2] },
                averageEligibleScore: {
                  $cond: [
                    { $eq: ["$averageEligibleScore", null] },
                    null,
                    { $round: ["$averageEligibleScore", 2] }
                  ]
                }
              }
            }
          ],
          departments: [
            {
              $group: {
                _id: "$normalizedDepartment",
                totalStudents: { $sum: 1 },
                eligibleStudents: { $sum: { $cond: ["$isEligible", 1, 0] } },
                ineligibleStudents: { $sum: { $cond: ["$isEligible", 0, 1] } },
                averageCgpa: { $avg: "$cgpa" },
                averageAptitude: { $avg: "$aptitude" },
                averageCoding: { $avg: "$coding" },
                averageCommunication: { $avg: "$communication" },
                averageWeightedScore: { $avg: "$weightedScore" },
                averageEligibleScore: {
                  $avg: { $cond: ["$isEligible", "$weightedScore", null] }
                }
              }
            },
            {
              $project: {
                _id: 0,
                department: "$_id",
                totalStudents: 1,
                eligibleStudents: 1,
                ineligibleStudents: 1,
                eligible: "$eligibleStudents",
                ineligible: "$ineligibleStudents",
                eligibilityRate: {
                  $cond: [
                    { $gt: ["$totalStudents", 0] },
                    {
                      $round: [
                        { $multiply: [{ $divide: ["$eligibleStudents", "$totalStudents"] }, 100] },
                        2
                      ]
                    },
                    0
                  ]
                },
                averageCgpa: { $round: ["$averageCgpa", 2] },
                averageAptitude: { $round: ["$averageAptitude", 2] },
                averageCoding: { $round: ["$averageCoding", 2] },
                averageCommunication: { $round: ["$averageCommunication", 2] },
                averageWeightedScore: { $round: ["$averageWeightedScore", 2] },
                averageEligibleScore: {
                  $cond: [
                    { $eq: ["$averageEligibleScore", null] },
                    null,
                    { $round: ["$averageEligibleScore", 2] }
                  ]
                }
              }
            },
            { $sort: { department: 1 } }
          ]
        }
      }
    ])
    .toArray();

  const emptySummary = {
    totalStudents: 0,
    eligibleStudents: 0,
    ineligibleStudents: 0,
    eligibilityRate: 0,
    averageCgpa: 0,
    averageAptitude: 0,
    averageCoding: 0,
    averageCommunication: 0,
    averageWeightedScore: 0,
    averageEligibleScore: null
  };

  return {
    summary: (reportResult && reportResult.summary && reportResult.summary[0]) || emptySummary,
    departments: (reportResult && reportResult.departments) || []
  };
}

module.exports = {
  DEFAULT_CRITERIA,
  resolveEligibilityConfig,
  getDashboardData,
  getDepartmentReport
};
