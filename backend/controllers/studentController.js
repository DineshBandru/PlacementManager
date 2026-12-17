"use strict";

const Student = require("../models/Student");
const ShortlistState = require("../models/ShortlistState");
const AppError = require("../utils/AppError");
const asyncHandler = require("../utils/asyncHandler");
const { sendSuccess } = require("../utils/response");
const { runMutation } = require("../services/mutationService");
const { writeAudit } = require("../services/auditService");
const { getEligibility, calculateScore } = require("../services/eligibilityService");
const { normalizeStudentPayload } = require("../middleware/validateStudent");
const {
  reconcileStudent,
  getOrCreateShortlistState
} = require("../services/shortlistService");
const { promoteNextWaitlistedCandidate } = require("./shortlistController");

const FINAL_PLACED_STATUSES = new Set(["SELECTED", "ACCEPTED"]);
const OCCUPIED_SEAT_STATUSES = new Set(["SELECTED", "ACCEPTED", "OFFERED"]);

function escapeRegex(input) {
  return String(input).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function attachComputedEligibility(studentDoc, offerInfo = null) {
  const eligibility = getEligibility(studentDoc);
  const score = eligibility.eligible ? calculateScore(studentDoc) : null;
  const primaryOffer = offerInfo && offerInfo.offer ? offerInfo.offer : null;
  return {
    ...studentDoc,
    eligible: eligibility.eligible,
    reasons: eligibility.reasons,
    score,
    offer: primaryOffer
      ? {
          shortlistId: primaryOffer._id,
          companyCode: primaryOffer.companyCode,
          companyName: primaryOffer.companyName,
          location: primaryOffer.location || null,
          status: primaryOffer.status,
          rank: primaryOffer.rank,
          score: primaryOffer.score
        }
      : null,
    activeOffers: offerInfo ? offerInfo.activeOffers : [],
    shortlistedCount: offerInfo ? offerInfo.shortlistedCount : 0
  };
}

async function getActiveOffersMap() {
  const allocDoc = await ShortlistState.findOne({ key: "allocations", isDeleted: false }).lean();
  const items = Array.isArray(allocDoc?.metadata?.items) ? allocDoc.metadata.items : [];
  const byStudent = new Map();

  for (const item of items) {
    if (item.isDeleted) continue;
    if (!byStudent.has(item.studentId)) {
      byStudent.set(item.studentId, { offer: null, activeOffers: [], shortlistedCount: 0 });
    }
    const bucket = byStudent.get(item.studentId);

    if (OCCUPIED_SEAT_STATUSES.has(item.status)) {
      bucket.activeOffers.push({
        shortlistId: item._id,
        companyCode: item.companyCode,
        companyName: item.companyName,
        location: item.location || null,
        status: item.status,
        rank: item.rank,
        score: item.score
      });
      if (!bucket.offer || FINAL_PLACED_STATUSES.has(item.status)) {
        bucket.offer = item;
      }
    } else if (item.status === "SHORTLISTED") {
      bucket.shortlistedCount += 1;
    }
  }

  return byStudent;
}

const listStudents = asyncHandler(async (req, res) => {
  const filter = { isDeleted: false };
  const rawSearch = typeof req.query.search === "string" ? req.query.search.trim() : "";

  if (rawSearch) {
    const safeRegex = new RegExp(escapeRegex(rawSearch), "i");
    filter.$or = [{ id: safeRegex }, { name: safeRegex }];
  }

  const [students, offerMap] = await Promise.all([
    Student.find(filter).sort({ id: 1 }).lean(),
    getActiveOffersMap()
  ]);

  const data = students.map(s => attachComputedEligibility(s, offerMap.get(s.id) || null));
  return sendSuccess(res, data, 200);
});

const getStudentById = asyncHandler(async (req, res) => {
  const id = String(req.params.id ?? "").trim();
  const student = await Student.findOne({ id, isDeleted: false }).lean();

  if (!student) {
    throw new AppError(`Student with ID '${id}' not found.`, 404, "NOT_FOUND");
  }

  const offerMap = await getActiveOffersMap();
  return sendSuccess(res, attachComputedEligibility(student, offerMap.get(id) || null), 200);
});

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

    return { statusCode: 201, data: attachComputedEligibility(plain) };
  });

  return res.status(statusCode).json(body);
});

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

    const affectsEligibilityOrScore = [
      "cgpa",
      "activeBacklogs",
      "tenthPercent",
      "twelfthPercent",
      "placementStatus",
      "aptitude",
      "coding",
      "communication"
    ].some(field => Object.prototype.hasOwnProperty.call(updates, field));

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

    return { statusCode: 200, data: attachComputedEligibility(newValue) };
  });

  return res.status(statusCode).json(body);
});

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

    const allocDoc = await ShortlistState.findOne({ key: "allocations", isDeleted: false }).session(session);
    if (allocDoc && Array.isArray(allocDoc.metadata?.items)) {
      const items = [...allocDoc.metadata.items];
      const oldItemsSnapshot = JSON.parse(JSON.stringify(items));
      const vacatedCompanies = new Set();
      let allocChanged = false;

      for (let i = 0; i < items.length; i++) {
        if (!items[i].isDeleted && items[i].studentId === id) {
          if (OCCUPIED_SEAT_STATUSES.has(items[i].status)) {
            vacatedCompanies.add(items[i].companyCode);
          }
          items[i] = {
            ...items[i],
            isDeleted: true,
            status: "WITHDRAWN",
            reason: "Student soft-deleted"
          };
          allocChanged = true;
        }
      }

      const promotedList = [];
      if (vacatedCompanies.size > 0) {
        const [activeStudents, companyDocs] = await Promise.all([
          Student.find({ isDeleted: false }).session(session).lean(),
          typeof ShortlistState.find === "function"
            ? ShortlistState.find({ key: { $regex: /^company:/ }, isDeleted: false }).session(session).lean()
            : Promise.resolve([])
        ]);

        const placedIds = new Set(
          items.filter(i => !i.isDeleted && FINAL_PLACED_STATUSES.has(i.status)).map(i => i.studentId)
        );
        const eligiblePoolIds = new Set(
          activeStudents
            .filter(s => s.id !== id && (s.placementStatus || "ELIGIBLE_POOL") === "ELIGIBLE_POOL")
            .map(s => s.id)
        );
        const companySeatMap = new Map(
          (companyDocs || []).map(c => [c.metadata?.companyCode, Number(c.metadata?.seats || 1)])
        );

        for (const code of vacatedCompanies) {
          const seats = companySeatMap.get(code) ?? 1;
          const occupied = items.filter(
            i => !i.isDeleted && i.companyCode === code && OCCUPIED_SEAT_STATUSES.has(i.status)
          ).length;

          if (occupied < seats) {
            const promoted = promoteNextWaitlistedCandidate(items, code, placedIds, eligiblePoolIds);
            if (promoted) promotedList.push(promoted);
          }

          const occupiedAfter = items.filter(
            i => !i.isDeleted && i.companyCode === code && OCCUPIED_SEAT_STATUSES.has(i.status)
          ).length;
          if (occupiedAfter < seats && typeof ShortlistState.updateOne === "function") {
            await ShortlistState.updateOne(
              { key: `company:${code}`, isDeleted: false },
              { $set: { "metadata.status": "OPEN" } },
              { session }
            );
          }
        }
      }

      if (allocChanged) {
        allocDoc.metadata = { items };
        allocDoc.revision = (allocDoc.revision || 0) + 1;
        allocDoc.markModified("metadata");
        await allocDoc.save({ session });

        await writeAudit({
          collection: "shortliststates",
          recordId: allocDoc._id,
          action: "UPDATE",
          oldValue: { items: oldItemsSnapshot },
          newValue: { removedStudentId: id, autoPromoted: promotedList },
          session
        });
      }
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

    return { statusCode: 200, data: { id: updatedDoc.id, isDeleted: true } };
  });

  return res.status(statusCode).json(body);
});

const bulkImportStudents = asyncHandler(async (req, res) => {
  const rows = Array.isArray(req.body) ? req.body : req.body && req.body.students;
  if (!Array.isArray(rows)) {
    throw new AppError(
      "Provide an array of students in request body or 'students' field.",
      400,
      "VALIDATION_ERROR"
    );
  }

  const { statusCode, body } = await runMutation(req, async ({ session }) => {
    const existingDocs = await Student.find({ isDeleted: false })
      .select("id")
      .session(session)
      .lean();
    const existingIds = new Set(existingDocs.map(doc => doc.id));
    const batchSeenIds = new Set();

    let added = 0;
    const rejected = [];

    for (const rawRow of rows) {
      const candidateId = String((rawRow && (rawRow.id ?? rawRow.studentId)) ?? "").trim() || "UNKNOWN";
      const normalizedInput =
        rawRow && rawRow.id === undefined && rawRow.studentId !== undefined
          ? { ...rawRow, id: rawRow.studentId }
          : rawRow;

      const { error, data } = normalizeStudentPayload(normalizedInput, {
        partial: false,
        importMode: true
      });

      if (error) {
        rejected.push({ id: candidateId, reason: error });
        continue;
      }

      if (existingIds.has(data.id) || batchSeenIds.has(data.id)) {
        rejected.push({ id: data.id, reason: "Duplicate student ID" });
        continue;
      }

      const [created] = await Student.create([{ ...data, isDeleted: false }], { session });
      const plain = created.toObject();
      batchSeenIds.add(plain.id);
      existingIds.add(plain.id);
      added += 1;

      await writeAudit({
        collection: "students",
        recordId: plain._id,
        action: "CREATE",
        oldValue: null,
        newValue: plain,
        session
      });
    }

    return { statusCode: 200, data: { added, rejected } };
  });

  return res.status(statusCode).json(body);
});

module.exports = {
  listStudents,
  getStudentById,
  createStudent,
  updateStudent,
  deleteStudent,
  bulkImportStudents
};
