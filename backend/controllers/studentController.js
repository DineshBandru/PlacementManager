const Student = require("../models/Student");
const AppError = require("../utils/AppError");
const asyncHandler = require("../middleware/asyncHandler");
const { sendSuccess } = require("../utils/response");
const { runMutation } = require("../utils/runMutation");
const { writeAudit } = require("../utils/writeAudit");
const {
  getEligibility,
  calculateScore,
  reconcileStudent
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
    throw new AppError(404, "NOT_FOUND", `Student with ID '${id}' not found.`);
  }

  return sendSuccess(res, attachComputedEligibility(student), 200);
});

/**
 * POST /api/v1/students
 */
const createStudent = asyncHandler(async (req, res) => {
  const payload = req.validatedStudent;

  const created = await runMutation(req, async ({ session }) => {
    const existing = await Student.findOne({ id: payload.id, isDeleted: false })
      .session(session)
      .lean();

    if (existing) {
      throw new AppError(409, "DUPLICATE", `Student ID '${payload.id}' already exists.`);
    }

    const [doc] = await Student.create([{ ...payload, isDeleted: false }], { session });
    const plain = doc.toObject();

    await writeAudit(
      {
        collection: "students",
        recordId: plain.id,
        action: "CREATE",
        oldValue: null,
        newValue: plain
      },
      { session }
    );

    return attachComputedEligibility(plain);
  });

  return sendSuccess(res, created, 201);
});

/**
 * PATCH /api/v1/students/:id
 */
const updateStudent = asyncHandler(async (req, res) => {
  const id = String(req.params.id ?? "").trim();
  const updates = req.validatedStudentUpdate;

  const updated = await runMutation(req, async ({ session }) => {
    const existing = await Student.findOne({ id, isDeleted: false }).session(session);
    if (!existing) {
      throw new AppError(404, "NOT_FOUND", `Student with ID '${id}' not found.`);
    }

    const oldValue = existing.toObject();
    Object.assign(existing, updates);
    await existing.save({ session });
    const newValue = existing.toObject();

    const affectsEligibilityOrScore = ["cgpa", "aptitude", "coding", "communication"].some(
      field => Object.prototype.hasOwnProperty.call(updates, field)
    );

    if (affectsEligibilityOrScore) {
      await reconcileStudent(id, { session });
    }

    await writeAudit(
      {
        collection: "students",
        recordId: id,
        action: "UPDATE",
        oldValue,
        newValue
      },
      { session }
    );

    return attachComputedEligibility(newValue);
  });

  return sendSuccess(res, updated, 200);
});

/**
 * DELETE /api/v1/students/:id (Soft delete)
 */
const deleteStudent = asyncHandler(async (req, res) => {
  const id = String(req.params.id ?? "").trim();

  const deleted = await runMutation(req, async ({ session }) => {
    const existing = await Student.findOne({ id, isDeleted: false }).session(session).lean();
    if (!existing) {
      throw new AppError(404, "NOT_FOUND", `Student with ID '${id}' not found.`);
    }

    const updatedDoc = await Student.findOneAndUpdate(
      { _id: existing._id, isDeleted: false },
      { $set: { isDeleted: true } },
      { new: true, session }
    ).lean();

    if (!updatedDoc) {
      throw new AppError(404, "NOT_FOUND", `Student with ID '${id}' not found.`);
    }

    await reconcileStudent(id, { session });

    await writeAudit(
      {
        collection: "students",
        recordId: id,
        action: "DELETE",
        oldValue: existing,
        newValue: updatedDoc
      },
      { session }
    );

    return {
      id: updatedDoc.id,
      isDeleted: true
    };
  });

  return sendSuccess(res, deleted, 200);
});

module.exports = {
  listStudents,
  getStudentById,
  createStudent,
  updateStudent,
  deleteStudent
};
