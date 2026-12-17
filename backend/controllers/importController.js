"use strict";

const Student = require("../models/Student");
const AppError = require("../utils/AppError");
const asyncHandler = require("../utils/asyncHandler");
const { runMutation } = require("../services/mutationService");
const { writeAudit } = require("../services/auditService");
const { normalizeStudentPayload } = require("../middleware/validateStudent");
const {
  importLegacyShortlist,
  getOrCreateShortlistState
} = require("../services/shortlistService");

function validateImportBody(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new AppError("Import payload must be an object.", 400, "VALIDATION_ERROR");
  }

  const students = body.students;
  const shortlistedStudentIds = body.shortlistedStudentIds ?? [];
  const shortlistLimit = body.shortlistLimit ?? null;

  if (!Array.isArray(students)) {
    throw new AppError("'students' must be an array.", 400, "VALIDATION_ERROR");
  }
  if (!Array.isArray(shortlistedStudentIds)) {
    throw new AppError("'shortlistedStudentIds' must be an array.", 400, "VALIDATION_ERROR");
  }
  if (
    shortlistLimit !== null &&
    (!Number.isSafeInteger(shortlistLimit) || shortlistLimit < 1)
  ) {
    throw new AppError(
      "'shortlistLimit' must be null or a positive integer.",
      400,
      "VALIDATION_ERROR"
    );
  }

  const normalizedStudents = [];
  const seenIds = new Set();

  for (let i = 0; i < students.length; i++) {
    const { error, data } = normalizeStudentPayload(students[i], { partial: false });
    if (error) {
      throw new AppError(`Student row ${i + 1}: ${error}`, 400, "VALIDATION_ERROR");
    }
    if (!seenIds.has(data.id)) {
      seenIds.add(data.id);
      normalizedStudents.push(data);
    }
  }

  const normalizedShortlistIds = shortlistedStudentIds
    .map(id => String(id ?? "").trim())
    .filter(Boolean);

  return {
    students: normalizedStudents,
    shortlistedStudentIds: normalizedShortlistIds,
    shortlistLimit
  };
}

/**
 * POST /api/v1/import
 * Idempotent migration from Phase 1 LocalStorage data.
 */
const importPhase1Data = asyncHandler(async (req, res) => {
  const validated = validateImportBody(req.body);

  const { statusCode, body } = await runMutation(req, async ({ session }) => {
    let imported = 0;
    let skipped = 0;

    for (const studentData of validated.students) {
      const existing = await Student.findOne({ id: studentData.id, isDeleted: false })
        .session(session)
        .lean();

      if (existing) {
        skipped += 1;
      } else {
        const [created] = await Student.create([{ ...studentData, isDeleted: false }], { session });
        const plain = created.toObject();
        imported += 1;
        await writeAudit({
          collection: "students",
          recordId: plain._id,
          action: "CREATE",
          oldValue: null,
          newValue: plain,
          session
        });
      }
    }

    let shortlistImported = false;
    const state = await getOrCreateShortlistState({ session });
    if (!state.legacyImported && (validated.shortlistedStudentIds.length > 0 || validated.shortlistLimit !== null)) {
      const shortlistResult = await importLegacyShortlist(
        {
          shortlistedStudentIds: validated.shortlistedStudentIds,
          shortlistLimit: validated.shortlistLimit
        },
        { session }
      );
      shortlistImported = Boolean(shortlistResult && shortlistResult.imported > 0);
      await writeAudit({
        collection: "shortliststates",
        recordId: state._id,
        action: "UPDATE",
        oldValue: { legacyImported: false },
        newValue: shortlistResult,
        session
      });
    }

    return {
      statusCode: 200,
      data: {
        imported,
        skipped,
        shortlistImported
      }
    };
  });

  return res.status(statusCode).json(body);
});

module.exports = { importPhase1Data };
