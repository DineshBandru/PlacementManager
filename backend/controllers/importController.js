const Student = require("../models/Student");
const AppError = require("../utils/AppError");
const asyncHandler = require("../middleware/asyncHandler");
const { sendSuccess } = require("../utils/response");
const { runMutation } = require("../utils/runMutation");
const { writeAudit } = require("../utils/writeAudit");
const { normalizeStudentPayload } = require("../middleware/validateStudent");
const { importLegacyShortlist } = require("../services/shortlistService");

function validateImportBody(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new AppError(400, "VALIDATION_ERROR", "Import payload must be an object.");
  }

  const students = body.students;
  const shortlistedStudentIds = body.shortlistedStudentIds ?? [];
  const shortlistLimit = body.shortlistLimit ?? null;

  if (!Array.isArray(students)) {
    throw new AppError(400, "VALIDATION_ERROR", "'students' must be an array.");
  }
  if (!Array.isArray(shortlistedStudentIds)) {
    throw new AppError(400, "VALIDATION_ERROR", "'shortlistedStudentIds' must be an array.");
  }
  if (
    shortlistLimit !== null &&
    (!Number.isSafeInteger(shortlistLimit) || shortlistLimit < 1)
  ) {
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      "'shortlistLimit' must be null or a positive integer."
    );
  }

  const normalizedStudents = [];
  const seenIds = new Set();

  for (let i = 0; i < students.length; i++) {
    const { error, data } = normalizeStudentPayload(students[i], { partial: false });
    if (error) {
      throw new AppError(400, "VALIDATION_ERROR", `Student row ${i + 1}: ${error}`);
    }
    if (!seenIds.has(data.id)) {
      seenIds.add(data.id);
      normalizedStudents.push(data);
    }
  }

  const normalizedShortlistIds = shortlistedStudentIds.map(id => String(id ?? "").trim()).filter(Boolean);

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

  const result = await runMutation(req, async ({ session }) => {
    let imported = 0;
    let skipped = 0;

    for (const studentData of validated.students) {
      // Atomic duplicate-safe upsert: inserts only when no active student with this id exists.
      const existingBefore = await Student.findOneAndUpdate(
        { id: studentData.id, isDeleted: false },
        { $setOnInsert: { ...studentData, isDeleted: false } },
        { upsert: true, new: false, session }
      ).lean();

      if (existingBefore) {
        skipped += 1;
      } else {
        imported += 1;
        await writeAudit(
          {
            collection: "students",
            recordId: studentData.id,
            action: "CREATE",
            oldValue: null,
            newValue: { ...studentData, isDeleted: false }
          },
          { session }
        );
      }
    }

    const shortlistResult = await importLegacyShortlist(
      {
        shortlistedStudentIds: validated.shortlistedStudentIds,
        shortlistLimit: validated.shortlistLimit
      },
      { session }
    );

    return {
      imported,
      skipped,
      shortlistImported: Boolean(
        typeof shortlistResult === "boolean" ? shortlistResult : shortlistResult?.imported
      )
    };
  });

  return sendSuccess(res, result, 200);
});

module.exports = { importPhase1Data };
