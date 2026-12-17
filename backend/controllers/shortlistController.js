"use strict";

const mongoose = require("mongoose");
const shortlistService = require("../services/shortlistService");
const eligibilityService = require("../services/eligibilityService");
const Student = require("../models/Student");
const ShortlistState = require("../models/ShortlistState");
const asyncHandler = require("../utils/asyncHandler");
const AppError = require("../utils/AppError");
const { sendSuccess } = require("../utils/response");
const { runMutation } = require("../services/mutationService");
const { writeAudit } = require("../services/auditService");
const {
  getActiveCompaniesDocs,
  getAllocationsDoc
} = require("./companyController");

function toResponseKey(company) {
  if (company.companyCode === "COMP_A") return "companyA";
  if (company.companyCode === "COMP_B") return "companyB";
  return company.companyCode.toLowerCase().replace(/_([a-z0-9])/g, (_, ch) => ch.toUpperCase());
}

exports.getEligibility = asyncHandler(async (req, res) => {
  const students = await Student.find({ isDeleted: false }).lean();
  const eligible = eligibilityService.getRankedStudents(students);
  const ineligible = eligibilityService.getIneligibleStudents(students);

  return sendSuccess(
    res,
    {
      eligible,
      ineligible,
      summary: {
        totalStudents: students.length,
        eligibleCount: eligible.length,
        ineligibleCount: ineligible.length
      }
    },
    200
  );
});

exports.getShortlist = asyncHandler(async (req, res) => {
  const shortlist = await shortlistService.getShortlist();
  return sendSuccess(res, shortlist, 200);
});

exports.addToShortlist = asyncHandler(async (req, res) => {
  const { id } = req.body || {};
  if (!id || typeof id !== "string" || !/^\d+$/.test(id.trim())) {
    throw new AppError("Student ID must contain only digits", 400, "VALIDATION_ERROR");
  }

  const { statusCode, body } = await runMutation(req, async ({ session }) => {
    const stateBefore = await shortlistService.getOrCreateShortlistState({ session });
    const oldIds = [...stateBefore.studentIds];

    await shortlistService.addStudent(id.trim(), { session });
    const stateAfter = await shortlistService.getOrCreateShortlistState({ session });

    await writeAudit({
      collection: "shortliststates",
      recordId: stateAfter._id,
      action: "UPDATE",
      oldValue: { studentIds: oldIds },
      newValue: { studentIds: stateAfter.studentIds },
      session
    });

    const shortlist = await shortlistService.getShortlist();
    return { statusCode: 201, data: shortlist };
  });

  return res.status(statusCode).json(body);
});

exports.removeFromShortlist = asyncHandler(async (req, res) => {
  const id = String(req.params.id || "").trim();
  if (!id) {
    throw new AppError("Student ID is required", 400, "VALIDATION_ERROR");
  }

  const { statusCode, body } = await runMutation(req, async ({ session }) => {
    const stateBefore = await shortlistService.getOrCreateShortlistState({ session });
    const oldIds = [...stateBefore.studentIds];

    await shortlistService.removeStudent(id, { session });
    const stateAfter = await shortlistService.getOrCreateShortlistState({ session });

    await writeAudit({
      collection: "shortliststates",
      recordId: stateAfter._id,
      action: "UPDATE",
      oldValue: { studentIds: oldIds },
      newValue: { studentIds: stateAfter.studentIds },
      session
    });

    const shortlist = await shortlistService.getShortlist();
    return { statusCode: 200, data: shortlist };
  });

  return res.status(statusCode).json(body);
});

exports.updateLimit = asyncHandler(async (req, res) => {
  const { limit } = req.body || {};
  if (limit !== null && (!Number.isSafeInteger(limit) || limit < 1)) {
    throw new AppError("Limit must be null (unlimited) or a positive whole number", 400, "VALIDATION_ERROR");
  }

  const { statusCode, body } = await runMutation(req, async ({ session }) => {
    const stateBefore = await shortlistService.getOrCreateShortlistState({ session });
    const oldSnapshot = { limit: stateBefore.limit, studentIds: [...stateBefore.studentIds] };

    await shortlistService.updateLimit(limit, { session });
    const stateAfter = await shortlistService.getOrCreateShortlistState({ session });

    await writeAudit({
      collection: "shortliststates",
      recordId: stateAfter._id,
      action: "UPDATE",
      oldValue: oldSnapshot,
      newValue: { limit: stateAfter.limit, studentIds: stateAfter.studentIds },
      session
    });

    const shortlist = await shortlistService.getShortlist();
    return { statusCode: 200, data: shortlist };
  });

  return res.status(statusCode).json(body);
});

exports.getCapacity = asyncHandler(async (req, res) => {
  const capacity = await shortlistService.getCapacity();
  return sendSuccess(res, capacity, 200);
});

exports.clearShortlist = asyncHandler(async (req, res) => {
  const { statusCode, body } = await runMutation(req, async ({ session }) => {
    const stateBefore = await shortlistService.getOrCreateShortlistState({ session });
    const oldIds = [...stateBefore.studentIds];

    const result = await shortlistService.clearShortlist({ session });
    const stateAfter = await shortlistService.getOrCreateShortlistState({ session });

    await writeAudit({
      collection: "shortliststates",
      recordId: stateAfter._id,
      action: "UPDATE",
      oldValue: { studentIds: oldIds },
      newValue: { studentIds: [] },
      session
    });

    return { statusCode: 200, data: result };
  });

  return res.status(statusCode).json(body);
});

/**
 * GET /api/v1/shortlists
 */
exports.listAllocatedShortlists = asyncHandler(async (req, res) => {
  const [companies, allocDoc, students] = await Promise.all([
    getActiveCompaniesDocs(),
    getAllocationsDoc(),
    Student.find({ isDeleted: false }).lean()
  ]);

  const activeItems = (allocDoc.metadata?.items || []).filter(i => !i.isDeleted && i.status === "SELECTED");
  const studentMap = new Map(students.map(s => [s.id, s]));

  const grouped = companies.map(company => {
    const selected = activeItems
      .filter(s => s.companyCode === company.companyCode)
      .sort((a, b) => a.rank - b.rank)
      .map(s => {
        const student = studentMap.get(s.studentId);
        return {
          ...s,
          studentName: student ? student.name : s.studentId,
          department: student ? student.department : "",
          cgpa: student ? student.cgpa : null
        };
      });
    return { company, selected };
  });

  const placedIds = new Set(activeItems.map(s => s.studentId));
  const companyA = companies.find(c => c.companyCode === "COMP_A") || companies[companies.length - 1];
  const notEligible = companyA
    ? eligibilityService.getIneligibleStudents(students, companyA)
    : eligibilityService.getIneligibleStudents(students);

  return sendSuccess(
    res,
    {
      totalStudents: students.length,
      placedCount: placedIds.size,
      notPlacedCount: Math.max(0, students.length - placedIds.size),
      companies: grouped,
      notEligible
    },
    200
  );
});

/**
 * POST /api/v1/shortlists/allocate
 * Runs inside MongoDB transaction (runMutation) + atomic revision lock on shortliststates.
 */
exports.allocateShortlists = asyncHandler(async (req, res) => {
  const { statusCode, body } = await runMutation(req, async ({ session }) => {
    const [companies, students, allocDoc] = await Promise.all([
      getActiveCompaniesDocs(session),
      Student.find({ isDeleted: false }).session(session).lean(),
      getAllocationsDoc(session)
    ]);

    const activeCompanies = companies.filter(c => c.status !== "CLOSED");
    if (activeCompanies.length === 0) {
      throw new AppError("No active companies found for allocation.", 404, "NOT_FOUND");
    }

    const allItems = Array.isArray(allocDoc.metadata?.items) ? [...allocDoc.metadata.items] : [];
    const oldItemsSnapshot = JSON.parse(JSON.stringify(allItems));
    const activeItems = allItems.filter(i => !i.isDeleted && i.status === "SELECTED");

    const placedStudentIds = new Set(activeItems.map(s => s.studentId));
    const responseData = {};
    let changed = false;

    for (const company of activeCompanies) {
      const existingForCompany = activeItems.filter(s => s.companyCode === company.companyCode);
      const selectedIds = existingForCompany.sort((a, b) => a.rank - b.rank).map(s => s.studentId);
      const remainingSeats = Math.max(0, company.seats - existingForCompany.length);

      if (remainingSeats > 0) {
        const eligiblePool = students
          .filter(student => !placedStudentIds.has(student.id))
          .filter(student => eligibilityService.getEligibility(student, company).eligible)
          .map(student => ({
            ...student,
            score: eligibilityService.calculateScore(student, company)
          }))
          .sort(eligibilityService.compareCandidates);

        const chosen = eligiblePool.slice(0, remainingSeats);
        const usedRanks = new Set(existingForCompany.map(item => item.rank));
        let rankCursor = 1;

        for (const candidate of chosen) {
          while (usedRanks.has(rankCursor)) rankCursor += 1;
          const rank = rankCursor;
          usedRanks.add(rank);

          const entry = {
            _id: new mongoose.Types.ObjectId().toString(),
            studentId: candidate.id,
            companyCode: company.companyCode,
            companyName: company.name,
            score: candidate.score,
            rank,
            status: "SELECTED",
            isDeleted: false,
            createdAt: new Date().toISOString()
          };

          allItems.push(entry);
          activeItems.push(entry);
          placedStudentIds.add(candidate.id);
          selectedIds.push(candidate.id);
          changed = true;
        }
      }

      if (selectedIds.length >= company.seats && company.status === "OPEN") {
        await ShortlistState.updateOne(
          { key: `company:${company.companyCode}`, isDeleted: false },
          { $set: { "metadata.status": "ALLOCATED" } },
          { session }
        );
      }

      responseData[toResponseKey(company)] = selectedIds;
    }

    if (changed) {
      allocDoc.metadata = { items: allItems };
      allocDoc.revision += 1;
      allocDoc.markModified("metadata");
      await allocDoc.save({ session });

      await writeAudit({
        collection: "shortliststates",
        recordId: allocDoc._id,
        action: "UPDATE",
        oldValue: { items: oldItemsSnapshot },
        newValue: { items: allItems },
        session
      });
    }

    return { statusCode: 201, data: responseData };
  });

  return res.status(statusCode).json(body);
});

/**
 * PATCH /api/v1/shortlists/:id/withdraw
 */
exports.withdrawAllocatedShortlist = asyncHandler(async (req, res) => {
  const { statusCode, body } = await runMutation(req, async ({ session }) => {
    const allocDoc = await getAllocationsDoc(session);
    const items = Array.isArray(allocDoc.metadata?.items) ? [...allocDoc.metadata.items] : [];
    const idx = items.findIndex(
      i => String(i._id) === String(req.params.id) && !i.isDeleted && i.status === "SELECTED"
    );

    if (idx === -1) {
      throw new AppError(`Active shortlist entry '${req.params.id}' not found.`, 404, "NOT_FOUND");
    }

    const oldItem = { ...items[idx] };
    items[idx] = { ...items[idx], status: "WITHDRAWN" };
    allocDoc.metadata = { items };
    allocDoc.revision += 1;
    allocDoc.markModified("metadata");
    await allocDoc.save({ session });

    await ShortlistState.updateOne(
      { key: `company:${oldItem.companyCode}`, isDeleted: false },
      { $set: { "metadata.status": "OPEN" } },
      { session }
    );

    await writeAudit({
      collection: "shortliststates",
      recordId: allocDoc._id,
      action: "UPDATE",
      oldValue: oldItem,
      newValue: items[idx],
      session
    });

    return { statusCode: 200, data: items[idx] };
  });

  return res.status(statusCode).json(body);
});
