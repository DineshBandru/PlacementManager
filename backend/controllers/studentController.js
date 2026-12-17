"use strict";

const Student = require("../models/Student");
const AppError = require("../utils/AppError");
const asyncHandler = require("../utils/asyncHandler");
const { sendSuccess } = require("../utils/response");
const { runMutation } = require("../services/mutationService");
const { writeAudit } = require("../services/auditService");
const { getEligibility, calculateScore } = require("../services/eligibilityService");
const {
  reconcileStudent,
  getOrCreateShortlistState
} = require("../services/shortlistService");

function escapeRegex(input) {
  return String(input).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function attachComputedEligibility(studentDoc) {
  const eligibility = getEligibility(studentDoc);
  const score = eligibility.eligible ? calculateScore(studentDoc) : null;
  return {
    ...studentDoc,
    eligible: eligibility.eligible,
    reasons: eligibility.reasons,
    score
  };
}

/**
 * GET /api/v1/students?search=<query>
 */
const listStudents = asyncHandler(async (req, res) => {
  const filter = { isDeleted: false };
  const rawSearch = typeof req.query.search === "string" ? req.query.search.trim() : "";

  if (rawSearch) {
    const safeRegex = new RegExp(escapeRegex(rawSearch), "i");
    filter.$or = [{ id: safeRegex }, { name: safeRegex }];
  }

  const students = await Student.find(filter).sort({ id: 1 }).lean();
  const data = students.map(attachComputedEligibility);

  return sendSuccess(res, data, 200);
});

/**
 * GET /api/v1/students/:id
 */
const getStudentById = asyncHandler(async (req, res) => {
  const id = String(req.params.id ?? "").trim();
  const student = await Student.findOne({ id, isDeleted: false }).lean();

  if (!student) {
    throw new AppError(`Student with ID '${id}' not found.`, 404, "NOT_FOUND");
  }

  return sendSuccess(res, attachComputedEligibility(student), 200);
});

/**
 * POST /api/v1/students
 */
const createStudent = asyncHandler(async (req, res) => {
  const payload = req.validatedStudent;

  const { statusCode, body } = await runMutation(req, async ({ session }) => {
    const existing = await Student.findOne({ id: payload.id, isDeleted: false })
      .session(session)
      .lean();

    if (existing) {
      throw new AppError(`Student ID '${payload.id}' already exists.`, 409, "DUPLICATE");
    }

    const [doc] = await Student.create([{ ...payload, isDeleted: false }], { session });
    const plain = doc.toObject();

    await writeAudit({
      collection: "students",
      recordId: plain._id,
      action: "CREATE",
      oldValue: null,
      newValue: plain,
      session
    });

    return {
      statusCode: 201,
      data: attachComputedEligibility(plain)
    };
  });

  return res.status(statusCode).json(body);
});

/**
 * PATCH /api/v1/students/:id
 */
const updateStudent = asyncHandler(async (req, res) => {
  const id = String(req.params.id ?? "").trim();
  const updates = req.validatedStudentUpdate;

  const { statusCode, body } = await runMutation(req, async ({ session }) => {
    const existing = await Student.findOne({ id, isDeleted: false }).session(session);
    if (!existing) {
      throw new AppError(`Student with ID '${id}' not found.`, 404, "NOT_FOUND");
    }

    const oldValue = existing.toObject();
    Object.assign(existing, updates);
    await existing.save({ session });
    const newValue = existing.toObject();

    const affectsEligibilityOrScore = ["cgpa", "aptitude", "coding", "communication"].some(
      field => Object.prototype.hasOwnProperty.call(updates, field)
    );

    if (affectsEligibilityOrScore) {
      const reconcileResult = await reconcileStudent(id, { session });
      if (reconcileResult && reconcileResult.action === "removed") {
        const state = await getOrCreateShortlistState({ session });
        await writeAudit({
          collection: "shortliststates",
          recordId: state._id,
          action: "UPDATE",
          oldValue: { removedStudentId: id },
          newValue: reconcileResult,
          session
        });
      }
    }

    await writeAudit({
      collection: "students",
      recordId: newValue._id,
      action: "UPDATE",
      oldValue,
      newValue,
      session
    });

    return {
      statusCode: 200,
      data: attachComputedEligibility(newValue)
    };
  });

  return res.status(statusCode).json(body);
});

/**
 * DELETE /api/v1/students/:id (Soft delete)
 */
const deleteStudent = asyncHandler(async (req, res) => {
  const id = String(req.params.id ?? "").trim();

  const { statusCode, body } = await runMutation(req, async ({ session }) => {
    const existing = await Student.findOne({ id, isDeleted: false }).session(session).lean();
    if (!existing) {
      throw new AppError(`Student with ID '${id}' not found.`, 404, "NOT_FOUND");
    }

    const updatedDoc = await Student.findOneAndUpdate(
      { _id: existing._id, isDeleted: false },
      { $set: { isDeleted: true } },
      { new: true, session }
    ).lean();

    if (!updatedDoc) {
      throw new AppError(`Student with ID '${id}' not found.`, 404, "NOT_FOUND");
    }

    const reconcileResult = await reconcileStudent(id, { session });
    if (reconcileResult && reconcileResult.action === "removed") {
      const state = await getOrCreateShortlistState({ session });
      await writeAudit({
        collection: "shortliststates",
        recordId: state._id,
        action: "UPDATE",
        oldValue: { removedStudentId: id },
        newValue: reconcileResult,
        session
      });
    }

    await writeAudit({
      collection: "students",
      recordId: updatedDoc._id,
      action: "DELETE",
      oldValue: existing,
      newValue: updatedDoc,
      session
    });

    return {
      statusCode: 200,
      data: {
        id: updatedDoc.id,
        isDeleted: true
      }
    };
  });

  return res.status(statusCode).json(body);
});

module.exports = {
  listStudents,
  getStudentById,
  createStudent,
  updateStudent,
  deleteStudent
};
