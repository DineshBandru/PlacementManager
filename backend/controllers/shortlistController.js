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
  getAllocationsDoc,
  findActiveCompanyByIdentifier
} = require("./companyController");

const ACTIVE_OFFER_STATUSES = new Set(["SELECTED", "ACCEPTED"]);
const OCCUPIED_SEAT_STATUSES = new Set(["SELECTED", "OFFERED", "ACCEPTED"]);

function toResponseKey(company) {
  if (company.companyCode === "COMP_A") return "companyA";
  if (company.companyCode === "COMP_B") return "companyB";
  return company.companyCode.toLowerCase().replace(/_([a-z0-9])/g, (_, ch) => ch.toUpperCase());
}

/**
 * Promote the next eligible unplaced WAITLISTED candidate for a company when a seat opens.
 */
function promoteNextWaitlistedCandidate(allItems, companyCode, placedStudentIds) {
  const candidates = allItems
    .filter(
      item =>
        !item.isDeleted &&
        item.companyCode === companyCode &&
        item.status === "WAITLISTED" &&
        !placedStudentIds.has(item.studentId)
    )
    .sort((a, b) => a.rank - b.rank);

  if (candidates.length === 0) return null;

  const promoted = candidates[0];
  promoted.status = "OFFERED";
  promoted.promotedAt = new Date().toISOString();
  return promoted;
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
 * Returns multi-company allocations, interview shortlists, offers, and waitlists.
 */
exports.listAllocatedShortlists = asyncHandler(async (req, res) => {
  const [companies, allocDoc, students] = await Promise.all([
    getActiveCompaniesDocs(),
    getAllocationsDoc(),
    Student.find({ isDeleted: false }).lean()
  ]);

  const allItems = (allocDoc.metadata?.items || []).filter(i => !i.isDeleted);
  const studentMap = new Map(students.map(s => [s.id, s]));

  const grouped = companies.map(company => {
    const companyItems = allItems
      .filter(s => s.companyCode === company.companyCode)
      .sort((a, b) => a.rank - b.rank)
      .map(s => {
        const student = studentMap.get(s.studentId);
        return {
          ...s,
          studentName: student ? student.name : s.studentId,
          department: student ? student.department : "",
          cgpa: student ? student.cgpa : null,
          preferredLocations: student ? (student.preferredLocations || []) : [],
          declineCount: student ? (student.declineCount || 0) : 0
        };
      });

    const selected = companyItems.filter(s => OCCUPIED_SEAT_STATUSES.has(s.status) || s.status === "SHORTLISTED");
    const waitlisted = companyItems.filter(s => s.status === "WAITLISTED");
    const history = companyItems.filter(s => ["DECLINED", "REJECTED", "WITHDRAWN"].includes(s.status));

    return { company, selected, waitlisted, history };
  });

  const placedIds = new Set(
    allItems.filter(s => ACTIVE_OFFER_STATUSES.has(s.status)).map(s => s.studentId)
  );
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
 * Atomic priority-ordered allocation (fills seats in priority order + populates WAITLISTED queue).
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
    const activeItems = allItems.filter(i => !i.isDeleted && OCCUPIED_SEAT_STATUSES.has(i.status));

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
        const waitlistPool = eligiblePool.slice(remainingSeats);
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
            location: company.location || "Hyderabad",
            workMode: company.workMode || "HYBRID",
            ctcLpa: company.ctcLpa || 0,
            score: candidate.score,
            rank,
            status: "SELECTED",
            reason: null,
            isDeleted: false,
            createdAt: new Date().toISOString()
          };

          allItems.push(entry);
          activeItems.push(entry);
          placedStudentIds.add(candidate.id);
          selectedIds.push(candidate.id);
          changed = true;
        }

        // Queue remaining eligible students as WAITLISTED if not already queued for this company
        const existingWaitlistIds = new Set(
          allItems
            .filter(i => !i.isDeleted && i.companyCode === company.companyCode && i.status === "WAITLISTED")
            .map(i => i.studentId)
        );
        for (const wl of waitlistPool) {
          if (existingWaitlistIds.has(wl.id)) continue;
          while (usedRanks.has(rankCursor)) rankCursor += 1;
          allItems.push({
            _id: new mongoose.Types.ObjectId().toString(),
            studentId: wl.id,
            companyCode: company.companyCode,
            companyName: company.name,
            location: company.location || "Hyderabad",
            workMode: company.workMode || "HYBRID",
            ctcLpa: company.ctcLpa || 0,
            score: wl.score,
            rank: rankCursor++,
            status: "WAITLISTED",
            reason: null,
            isDeleted: false,
            createdAt: new Date().toISOString()
          });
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
 * POST /api/v1/shortlists/drive-shortlist
 * Shortlist eligible candidates to attend a company's interview (allows multiple drives per student).
 */
exports.shortlistForDrive = asyncHandler(async (req, res) => {
  const companyIdentifier = String(req.body?.companyCode || "").trim();
  if (!companyIdentifier) {
    throw new AppError("companyCode is required.", 400, "VALIDATION_ERROR");
  }

  const { statusCode, body } = await runMutation(req, async ({ session }) => {
    const companyDoc = await findActiveCompanyByIdentifier(companyIdentifier, session);
    if (!companyDoc) {
      throw new AppError(`Company '${companyIdentifier}' not found.`, 404, "NOT_FOUND");
    }
    const company = { ...companyDoc.metadata, _id: companyDoc._id };

    const [students, allocDoc] = await Promise.all([
      Student.find({ isDeleted: false }).session(session).lean(),
      getAllocationsDoc(session)
    ]);

    const allItems = Array.isArray(allocDoc.metadata?.items) ? [...allocDoc.metadata.items] : [];
    const oldSnapshot = JSON.parse(JSON.stringify(allItems));

    // Only exclude students who have already ACCEPTED a final offer
    const acceptedIds = new Set(
      allItems.filter(i => !i.isDeleted && i.status === "ACCEPTED").map(i => i.studentId)
    );
    const alreadyInDrive = new Set(
      allItems
        .filter(i => !i.isDeleted && i.companyCode === company.companyCode && !["DECLINED", "REJECTED", "WITHDRAWN"].includes(i.status))
        .map(i => i.studentId)
    );

    const eligiblePool = students
      .filter(s => !acceptedIds.has(s.id) && !alreadyInDrive.has(s.id))
      .filter(s => eligibilityService.getEligibility(s, company).eligible)
      .map(s => ({ ...s, score: eligibilityService.calculateScore(s, company) }))
      .sort(eligibilityService.compareCandidates);

    let rankCursor = allItems.filter(i => !i.isDeleted && i.companyCode === company.companyCode).length + 1;
    const added = [];
    for (const candidate of eligiblePool) {
      const entry = {
        _id: new mongoose.Types.ObjectId().toString(),
        studentId: candidate.id,
        companyCode: company.companyCode,
        companyName: company.name,
        location: company.location || "Hyderabad",
        workMode: company.workMode || "HYBRID",
        ctcLpa: company.ctcLpa || 0,
        score: candidate.score,
        rank: rankCursor++,
        status: "SHORTLISTED",
        reason: null,
        isDeleted: false,
        createdAt: new Date().toISOString()
      };
      allItems.push(entry);
      added.push(entry);
    }

    if (added.length > 0) {
      allocDoc.metadata = { items: allItems };
      allocDoc.revision += 1;
      allocDoc.markModified("metadata");
      await allocDoc.save({ session });

      await writeAudit({
        collection: "shortliststates",
        recordId: allocDoc._id,
        action: "UPDATE",
        oldValue: { items: oldSnapshot },
        newValue: { items: allItems },
        session
      });
    }

    return {
      statusCode: 201,
      data: {
        companyCode: company.companyCode,
        shortlistedCount: added.length,
        entries: added
      }
    };
  });

  return res.status(statusCode).json(body);
});

/**
 * PATCH /api/v1/shortlists/:id/offer
 * Mark a SHORTLISTED candidate as OFFERED (cracked the interview).
 */
exports.markOffer = asyncHandler(async (req, res) => {
  const { statusCode, body } = await runMutation(req, async ({ session }) => {
    const allocDoc = await getAllocationsDoc(session);
    const items = Array.isArray(allocDoc.metadata?.items) ? [...allocDoc.metadata.items] : [];
    const idx = items.findIndex(
      i => String(i._id) === String(req.params.id) && !i.isDeleted && ["SHORTLISTED", "WAITLISTED"].includes(i.status)
    );
    if (idx === -1) {
      throw new AppError(`Shortlisted/waitlisted entry '${req.params.id}' not found.`, 404, "NOT_FOUND");
    }

    const oldItem = { ...items[idx] };
    items[idx] = { ...items[idx], status: "OFFERED", offeredAt: new Date().toISOString() };
    allocDoc.metadata = { items };
    allocDoc.revision += 1;
    allocDoc.markModified("metadata");
    await allocDoc.save({ session });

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

/**
 * PATCH /api/v1/shortlists/:id/accept
 * Student accepts ONE offer (e.g. Hyderabad over Chennai):
 * - Marks entry ACCEPTED
 * - Auto-declines all other OFFERED/SHORTLISTED/WAITLISTED entries for that student
 * - Auto-promotes the next eligible unplaced WAITLISTED candidate for any released OFFERED seat!
 */
exports.acceptOffer = asyncHandler(async (req, res) => {
  const { statusCode, body } = await runMutation(req, async ({ session }) => {
    const allocDoc = await getAllocationsDoc(session);
    const items = Array.isArray(allocDoc.metadata?.items) ? [...allocDoc.metadata.items] : [];
    const idx = items.findIndex(
      i => String(i._id) === String(req.params.id) && !i.isDeleted && ["OFFERED", "SELECTED"].includes(i.status)
    );

    if (idx === -1) {
      throw new AppError(`Active offer '${req.params.id}' not found.`, 404, "NOT_FOUND");
    }

    const target = items[idx];
    const alreadyAccepted = items.find(
      i => !i.isDeleted && i.studentId === target.studentId && i.status === "ACCEPTED"
    );
    if (alreadyAccepted) {
      throw new AppError(
        `Student ${target.studentId} has already accepted an offer from ${alreadyAccepted.companyName}.`,
        409,
        "DUPLICATE"
      );
    }

    const oldSnapshot = JSON.parse(JSON.stringify(items));
    items[idx] = { ...target, status: "ACCEPTED", acceptedAt: new Date().toISOString() };

    const releasedCompanies = new Set();
    for (let i = 0; i < items.length; i++) {
      if (i === idx || items[i].isDeleted) continue;
      if (
        items[i].studentId === target.studentId &&
        ["OFFERED", "SELECTED", "SHORTLISTED", "WAITLISTED"].includes(items[i].status)
      ) {
        if (["OFFERED", "SELECTED"].includes(items[i].status)) {
          releasedCompanies.add(items[i].companyCode);
        }
        items[i] = {
          ...items[i],
          status: "DECLINED",
          reason: `Accepted ${target.companyName} (${target.location || "Preferred Location"})`
        };
      }
    }

    const placedIds = new Set(
      items.filter(i => !i.isDeleted && ACTIVE_OFFER_STATUSES.has(i.status)).map(i => i.studentId)
    );
    const promotedList = [];
    for (const code of releasedCompanies) {
      const promoted = promoteNextWaitlistedCandidate(items, code, placedIds);
      if (promoted) promotedList.push(promoted);
    }

    allocDoc.metadata = { items };
    allocDoc.revision += 1;
    allocDoc.markModified("metadata");
    await allocDoc.save({ session });

    await writeAudit({
      collection: "shortliststates",
      recordId: allocDoc._id,
      action: "UPDATE",
      oldValue: { items: oldSnapshot },
      newValue: { accepted: items[idx], autoPromoted: promotedList },
      session
    });

    return {
      statusCode: 200,
      data: {
        accepted: items[idx],
        autoPromoted: promotedList
      }
    };
  });

  return res.status(statusCode).json(body);
});

/**
 * PATCH /api/v1/shortlists/:id/decline
 * Student declines an offer (e.g. Location mismatch: Chennai) -> auto-promotes next WAITLISTED student.
 */
exports.declineOffer = asyncHandler(async (req, res) => {
  const reason = String(req.body?.reason || "Location / role preference").trim();

  const { statusCode, body } = await runMutation(req, async ({ session }) => {
    const allocDoc = await getAllocationsDoc(session);
    const items = Array.isArray(allocDoc.metadata?.items) ? [...allocDoc.metadata.items] : [];
    const idx = items.findIndex(
      i => String(i._id) === String(req.params.id) && !i.isDeleted && ["OFFERED", "SELECTED", "SHORTLISTED"].includes(i.status)
    );

    if (idx === -1) {
      throw new AppError(`Active shortlist/offer '${req.params.id}' not found.`, 404, "NOT_FOUND");
    }

    const oldItem = { ...items[idx] };
    items[idx] = { ...items[idx], status: "DECLINED", reason, declinedAt: new Date().toISOString() };

    const placedIds = new Set(
      items.filter(i => !i.isDeleted && ACTIVE_OFFER_STATUSES.has(i.status)).map(i => i.studentId)
    );
    const promoted = ["OFFERED", "SELECTED"].includes(oldItem.status)
      ? promoteNextWaitlistedCandidate(items, oldItem.companyCode, placedIds)
      : null;

    allocDoc.metadata = { items };
    allocDoc.revision += 1;
    allocDoc.markModified("metadata");
    await allocDoc.save({ session });

    await Student.updateOne(
      { id: oldItem.studentId, isDeleted: false },
      { $inc: { declineCount: 1 } },
      { session }
    );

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
      newValue: { declined: items[idx], autoPromoted: promoted },
      session
    });

    return {
      statusCode: 200,
      data: {
        declined: items[idx],
        autoPromoted: promoted
      }
    };
  });

  return res.status(statusCode).json(body);
});

/**
 * PATCH /api/v1/shortlists/:id/reject
 * Company marks student REJECTED in interview (keeps student eligible for other drives).
 */
exports.rejectCandidate = asyncHandler(async (req, res) => {
  const reason = String(req.body?.reason || "Did not clear interview round").trim();

  const { statusCode, body } = await runMutation(req, async ({ session }) => {
    const allocDoc = await getAllocationsDoc(session);
    const items = Array.isArray(allocDoc.metadata?.items) ? [...allocDoc.metadata.items] : [];
    const idx = items.findIndex(
      i => String(i._id) === String(req.params.id) && !i.isDeleted && ["SHORTLISTED", "SELECTED"].includes(i.status)
    );

    if (idx === -1) {
      throw new AppError(`Candidate entry '${req.params.id}' not found.`, 404, "NOT_FOUND");
    }

    const oldItem = { ...items[idx] };
    items[idx] = { ...items[idx], status: "REJECTED", reason };

    const placedIds = new Set(
      items.filter(i => !i.isDeleted && ACTIVE_OFFER_STATUSES.has(i.status)).map(i => i.studentId)
    );
    const promoted = oldItem.status === "SELECTED"
      ? promoteNextWaitlistedCandidate(items, oldItem.companyCode, placedIds)
      : null;

    allocDoc.metadata = { items };
    allocDoc.revision += 1;
    allocDoc.markModified("metadata");
    await allocDoc.save({ session });

    await writeAudit({
      collection: "shortliststates",
      recordId: allocDoc._id,
      action: "UPDATE",
      oldValue: oldItem,
      newValue: { rejected: items[idx], autoPromoted: promoted },
      session
    });

    return { statusCode: 200, data: { rejected: items[idx], autoPromoted: promoted } };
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
      i => String(i._id) === String(req.params.id) && !i.isDeleted && OCCUPIED_SEAT_STATUSES.has(i.status)
    );

    if (idx === -1) {
      throw new AppError(`Active shortlist entry '${req.params.id}' not found.`, 404, "NOT_FOUND");
    }

    const oldItem = { ...items[idx] };
    items[idx] = { ...items[idx], status: "WITHDRAWN" };

    const placedIds = new Set(
      items.filter(i => !i.isDeleted && ACTIVE_OFFER_STATUSES.has(i.status)).map(i => i.studentId)
    );
    const promoted = promoteNextWaitlistedCandidate(items, oldItem.companyCode, placedIds);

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
      newValue: { withdrawn: items[idx], autoPromoted: promoted },
      session
    });

    return { statusCode: 200, data: { ...items[idx], autoPromoted: promoted } };
  });

  return res.status(statusCode).json(body);
});
