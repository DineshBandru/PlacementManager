"use strict";

const mongoose = require("mongoose");
const shortlistService = require("../services/shortlistService");
const eligibilityService = require("../services/eligibilityService");
const Student = require("../models/Student");
const ShortlistState = require("../models/ShortlistState");
const asyncHandler = require("../utils/asyncHandler");
const AppError = require("../utils/AppError");
const { sendSuccess } = require("../utils/response");
const { sendCsv } = require("../utils/csv");
const { runMutation } = require("../services/mutationService");
const { writeAudit } = require("../services/auditService");
const {
  getActiveCompaniesDocs,
  getAllocationsDoc,
  findActiveCompanyByIdentifier
} = require("./companyController");

const ACTIVE_OFFER_STATUSES = new Set(["SELECTED", "ACCEPTED"]);
const OCCUPIED_SEAT_STATUSES = new Set(["SELECTED", "OFFERED", "ACCEPTED"]);
const MAX_DECLINES_BEFORE_DEBAR = 3;

function toResponseKey(company) {
  if (company.companyCode === "COMP_A") return "companyA";
  if (company.companyCode === "COMP_B") return "companyB";
  return company.companyCode.toLowerCase().replace(/_([a-z0-9])/g, (_, ch) => ch.toUpperCase());
}

function parseTimeRangeMinutes(slot) {
  const match = /^(\d{2}):(\d{2})-(\d{2}):(\d{2})$/.exec(String(slot || "").trim());
  if (!match) return null;
  const start = Number(match[1]) * 60 + Number(match[2]);
  const end = Number(match[3]) * 60 + Number(match[4]);
  if (end <= start) return null;
  return [start, end];
}

function slotsOverlap(slotA, slotB) {
  const rangeA = parseTimeRangeMinutes(slotA);
  const rangeB = parseTimeRangeMinutes(slotB);
  if (!rangeA || !rangeB) return false;
  return rangeA[0] < rangeB[1] && rangeB[0] < rangeA[1];
}

function detectTimeClashes(allItems, companies) {
  const companyMap = new Map(companies.map(c => [c.companyCode, c]));
  const activeInterviews = allItems.filter(
    i => !i.isDeleted && ["SHORTLISTED", "OFFERED"].includes(i.status)
  );

  const byStudent = new Map();
  for (const item of activeInterviews) {
    if (!byStudent.has(item.studentId)) byStudent.set(item.studentId, []);
    byStudent.get(item.studentId).push(item);
  }

  const clashes = [];
  const clashByEntryId = new Map();

  for (const [studentId, entries] of byStudent.entries()) {
    for (let i = 0; i < entries.length; i++) {
      for (let j = i + 1; j < entries.length; j++) {
        const a = entries[i];
        const b = entries[j];
        const compA = companyMap.get(a.companyCode);
        const compB = companyMap.get(b.companyCode);
        const dateA = a.driveDate || compA?.driveDate;
        const dateB = b.driveDate || compB?.driveDate;
        const slotA = a.timeSlot || compA?.timeSlot || "10:00-13:00";
        const slotB = b.timeSlot || compB?.timeSlot || "10:00-13:00";

        if (dateA && dateB && dateA === dateB && slotsOverlap(slotA, slotB)) {
          clashes.push({
            studentId,
            driveDate: dateA,
            companyA: a.companyCode,
            companyAName: a.companyName,
            timeSlotA: slotA,
            companyB: b.companyCode,
            companyBName: b.companyName,
            timeSlotB: slotB
          });
          clashByEntryId.set(String(a._id), `Time clash with ${b.companyName} (${dateB} ${slotB})`);
          clashByEntryId.set(String(b._id), `Time clash with ${a.companyName} (${dateA} ${slotA})`);
        }
      }
    }
  }

  return { clashes, clashByEntryId };
}

/**
 * Promote the next eligible unplaced WAITLISTED candidate for a company when a seat opens.
 * Skips anyone already placed (ACCEPTED/SELECTED) or no longer in ELIGIBLE_POOL.
 */
function promoteNextWaitlistedCandidate(
  allItems,
  companyCode,
  placedStudentIds,
  eligiblePoolStudentIds = null
) {
  const candidates = allItems
    .filter(item => !item.isDeleted && item.companyCode === companyCode && item.status === "WAITLISTED")
    .sort((a, b) => a.rank - b.rank);

  for (const candidate of candidates) {
    if (placedStudentIds.has(candidate.studentId)) {
      candidate.status = "DECLINED";
      candidate.reason = "Auto-skipped: already placed in another company";
      continue;
    }
    if (eligiblePoolStudentIds && !eligiblePoolStudentIds.has(candidate.studentId)) {
      candidate.status = "DECLINED";
      candidate.reason = "Auto-skipped: no longer in eligible pool";
      continue;
    }

    candidate.status = "OFFERED";
    candidate.promotedAt = new Date().toISOString();
    return candidate;
  }

  return null;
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
 * Returns multi-company allocations, interview shortlists, offers, waitlists, history, and time clashes.
 */
exports.listAllocatedShortlists = asyncHandler(async (req, res) => {
  const [companies, allocDoc, students] = await Promise.all([
    getActiveCompaniesDocs(),
    getAllocationsDoc(),
    Student.find({ isDeleted: false }).lean()
  ]);

  const allItems = (allocDoc.metadata?.items || []).filter(i => !i.isDeleted);
  const studentMap = new Map(students.map(s => [s.id, s]));
  const { clashes, clashByEntryId } = detectTimeClashes(allItems, companies);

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
          declineCount: student ? (student.declineCount || 0) : 0,
          placementStatus: student ? (student.placementStatus || "ELIGIBLE_POOL") : "ELIGIBLE_POOL",
          timeClashWarning: clashByEntryId.get(String(s._id)) || null
        };
      });

    const selected = companyItems.filter(s => OCCUPIED_SEAT_STATUSES.has(s.status) || s.status === "SHORTLISTED");
    const waitlisted = companyItems
      .filter(s => s.status === "WAITLISTED")
      .map((item, idx) => ({ ...item, waitlistPosition: idx + 1 }));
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
      notEligible,
      timeClashes: clashes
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
            driveDate: company.driveDate || "2026-12-17",
            timeSlot: company.timeSlot || "10:00-13:00",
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
            driveDate: company.driveDate || "2026-12-17",
            timeSlot: company.timeSlot || "10:00-13:00",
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
 * Supports optional Dream-Offer rule ({ allowDreamUpgrade: true }) when CTC >= 2x accepted offer,
 * and reports any same-day overlapping drive time clashes.
 */
exports.shortlistForDrive = asyncHandler(async (req, res) => {
  const companyIdentifier = String(req.body?.companyCode || "").trim();
  const allowDreamUpgrade = Boolean(req.body?.allowDreamUpgrade);
  if (!companyIdentifier) {
    throw new AppError("companyCode is required.", 400, "VALIDATION_ERROR");
  }

  const { statusCode, body } = await runMutation(req, async ({ session }) => {
    const companyDoc = await findActiveCompanyByIdentifier(companyIdentifier, session);
    if (!companyDoc) {
      throw new AppError(`Company '${companyIdentifier}' not found.`, 404, "NOT_FOUND");
    }
    const company = { ...companyDoc.metadata, _id: companyDoc._id };

    const [companies, students, allocDoc] = await Promise.all([
      getActiveCompaniesDocs(session),
      Student.find({ isDeleted: false }).session(session).lean(),
      getAllocationsDoc(session)
    ]);

    const allItems = Array.isArray(allocDoc.metadata?.items) ? [...allocDoc.metadata.items] : [];
    const oldSnapshot = JSON.parse(JSON.stringify(allItems));

    const acceptedByStudent = new Map();
    for (const item of allItems) {
      if (!item.isDeleted && ACTIVE_OFFER_STATUSES.has(item.status)) {
        acceptedByStudent.set(item.studentId, item);
      }
    }

    const alreadyInDrive = new Set(
      allItems
        .filter(
          i =>
            !i.isDeleted &&
            i.companyCode === company.companyCode &&
            !["DECLINED", "REJECTED", "WITHDRAWN"].includes(i.status)
        )
        .map(i => i.studentId)
    );

    const eligiblePool = students
      .filter(s => {
        if (alreadyInDrive.has(s.id)) return false;
        const accepted = acceptedByStudent.get(s.id);
        if (!accepted) return true;
        if (allowDreamUpgrade && Number(company.ctcLpa || 0) >= 2 * Number(accepted.ctcLpa || 0)) {
          return true;
        }
        return false;
      })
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
        driveDate: company.driveDate || "2026-12-17",
        timeSlot: company.timeSlot || "10:00-13:00",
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

    const { clashes } = detectTimeClashes(allItems, companies);
    const relevantClashes = clashes.filter(
      c => c.companyA === company.companyCode || c.companyB === company.companyCode
    );

    return {
      statusCode: 201,
      data: {
        companyCode: company.companyCode,
        shortlistedCount: added.length,
        entries: added,
        timeClashes: relevantClashes
      }
    };
  });

  return res.status(statusCode).json(body);
});

/**
 * PATCH /api/v1/shortlists/:id/offer
 * Mark a SHORTLISTED or WAITLISTED candidate as OFFERED (cracked the interview).
 */
exports.markOffer = asyncHandler(async (req, res) => {
  const { statusCode, body } = await runMutation(req, async ({ session }) => {
    const [companies, allocDoc] = await Promise.all([
      getActiveCompaniesDocs(session),
      getAllocationsDoc(session)
    ]);
    const items = Array.isArray(allocDoc.metadata?.items) ? [...allocDoc.metadata.items] : [];
    const idx = items.findIndex(
      i =>
        String(i._id) === String(req.params.id) &&
        !i.isDeleted &&
        ["SHORTLISTED", "WAITLISTED"].includes(i.status)
    );
    if (idx === -1) {
      throw new AppError(`Shortlisted/waitlisted entry '${req.params.id}' not found.`, 404, "NOT_FOUND");
    }

    const target = items[idx];
    const company = companies.find(c => c.companyCode === target.companyCode);
    const seats = company ? Number(company.seats || 1) : 1;
    const acceptedCount = items.filter(
      i => !i.isDeleted && i.companyCode === target.companyCode && ACTIVE_OFFER_STATUSES.has(i.status)
    ).length;

    if (acceptedCount >= seats) {
      throw new AppError(
        `All ${seats} seat(s) for ${target.companyName} are already filled.`,
        409,
        "LIMIT_REACHED"
      );
    }

    const oldItem = { ...target };
    items[idx] = { ...target, status: "OFFERED", offeredAt: new Date().toISOString() };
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
 * - Enforces atomic last-seat capacity check (concurrent last-seat accept gets 409 LIMIT_REACHED)
 * - Enforces single-offer lock (or optional Dream-Offer upgrade when CTC >= 2x)
 * - Auto-declines all other OFFERED/SHORTLISTED/WAITLISTED entries for that student
 * - Auto-promotes next eligible unplaced WAITLISTED candidate for any released OFFERED seat
 */
exports.acceptOffer = asyncHandler(async (req, res) => {
  const allowDreamUpgrade = Boolean(req.body?.allowDreamUpgrade);

  const { statusCode, body } = await runMutation(req, async ({ session }) => {
    const [companies, students, allocDoc] = await Promise.all([
      getActiveCompaniesDocs(session),
      Student.find({ isDeleted: false }).session(session).lean(),
      getAllocationsDoc(session)
    ]);

    const items = Array.isArray(allocDoc.metadata?.items) ? [...allocDoc.metadata.items] : [];
    const idx = items.findIndex(
      i =>
        String(i._id) === String(req.params.id) &&
        !i.isDeleted &&
        ["OFFERED", "SELECTED"].includes(i.status)
    );

    if (idx === -1) {
      throw new AppError(`Active offer '${req.params.id}' not found.`, 404, "NOT_FOUND");
    }

    const target = items[idx];
    const company = companies.find(c => c.companyCode === target.companyCode);
    const seats = company ? Number(company.seats || 1) : 1;

    // Enforce company seat limit atomically (Scenario 5: concurrent last-seat accept)
    const acceptedForCompany = items.filter(
      (i, iIdx) =>
        iIdx !== idx &&
        !i.isDeleted &&
        i.companyCode === target.companyCode &&
        ACTIVE_OFFER_STATUSES.has(i.status)
    ).length;

    if (acceptedForCompany >= seats) {
      throw new AppError(
        `All ${seats} seat(s) for ${target.companyName} have already been accepted.`,
        409,
        "LIMIT_REACHED"
      );
    }

    const releasedCompanies = new Set();

    // Enforce single-offer lock or optional Dream-Offer upgrade (Scenario 7)
    const alreadyAcceptedIdx = items.findIndex(
      (i, iIdx) =>
        iIdx !== idx &&
        !i.isDeleted &&
        i.studentId === target.studentId &&
        ACTIVE_OFFER_STATUSES.has(i.status)
    );

    if (alreadyAcceptedIdx !== -1) {
      const prev = items[alreadyAcceptedIdx];
      const qualifiesDream =
        allowDreamUpgrade && Number(target.ctcLpa || 0) >= 2 * Number(prev.ctcLpa || 0);

      if (!qualifiesDream) {
        throw new AppError(
          `Student ${target.studentId} has already accepted an offer from ${prev.companyName}.`,
          409,
          "DUPLICATE"
        );
      }

      items[alreadyAcceptedIdx] = {
        ...prev,
        status: "DECLINED",
        reason: `Upgraded to Dream Offer: ${target.companyName} (${target.ctcLpa || 0} LPA)`
      };
      releasedCompanies.add(prev.companyCode);
    }

    const oldSnapshot = JSON.parse(JSON.stringify(items));
    items[idx] = { ...target, status: "ACCEPTED", acceptedAt: new Date().toISOString() };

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
    const eligiblePoolIds = new Set(
      students.filter(s => (s.placementStatus || "ELIGIBLE_POOL") === "ELIGIBLE_POOL").map(s => s.id)
    );

    const promotedList = [];
    for (const code of releasedCompanies) {
      const compMeta = companies.find(c => c.companyCode === code);
      const compSeats = compMeta ? Number(compMeta.seats || 1) : 1;
      const occupiedCount = items.filter(
        i => !i.isDeleted && i.companyCode === code && OCCUPIED_SEAT_STATUSES.has(i.status)
      ).length;
      if (occupiedCount < compSeats) {
        const promoted = promoteNextWaitlistedCandidate(items, code, placedIds, eligiblePoolIds);
        if (promoted) promotedList.push(promoted);
      }
    }

    allocDoc.metadata = { items };
    allocDoc.revision += 1;
    allocDoc.markModified("metadata");
    await allocDoc.save({ session });

    if (acceptedForCompany + 1 >= seats) {
      await ShortlistState.updateOne(
        { key: `company:${target.companyCode}`, isDeleted: false },
        { $set: { "metadata.status": "ALLOCATED" } },
        { session }
      );
    }

    for (const code of releasedCompanies) {
      const compMeta = companies.find(c => c.companyCode === code);
      const compSeats = compMeta ? Number(compMeta.seats || 1) : 1;
      const occupiedAfter = items.filter(
        i => !i.isDeleted && i.companyCode === code && OCCUPIED_SEAT_STATUSES.has(i.status)
      ).length;
      if (occupiedAfter < compSeats) {
        await ShortlistState.updateOne(
          { key: `company:${code}`, isDeleted: false },
          { $set: { "metadata.status": "OPEN" } },
          { session }
        );
      }
    }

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
 * Student declines an offer (e.g. Location mismatch: Chennai):
 * - Increments declineCount and enforces Max Decline Policy (flag at 2, DEBARRED at 3)
 * - Auto-promotes next eligible unplaced WAITLISTED student
 */
exports.declineOffer = asyncHandler(async (req, res) => {
  const reason = String(req.body?.reason || "Location / role preference").trim();

  const { statusCode, body } = await runMutation(req, async ({ session }) => {
    const [students, allocDoc] = await Promise.all([
      Student.find({ isDeleted: false }).session(session).lean(),
      getAllocationsDoc(session)
    ]);
    const items = Array.isArray(allocDoc.metadata?.items) ? [...allocDoc.metadata.items] : [];
    const idx = items.findIndex(
      i =>
        String(i._id) === String(req.params.id) &&
        !i.isDeleted &&
        ["OFFERED", "SELECTED", "SHORTLISTED"].includes(i.status)
    );

    if (idx === -1) {
      throw new AppError(`Active shortlist/offer '${req.params.id}' not found.`, 404, "NOT_FOUND");
    }

    const oldItem = { ...items[idx] };
    items[idx] = { ...items[idx], status: "DECLINED", reason, declinedAt: new Date().toISOString() };

    const updatedStudent = await Student.findOneAndUpdate(
      { id: oldItem.studentId, isDeleted: false },
      { $inc: { declineCount: 1 } },
      { new: true, session }
    );

    let policyStatus = null;
    if (updatedStudent && updatedStudent.declineCount >= MAX_DECLINES_BEFORE_DEBAR) {
      policyStatus = "DEBARRED";
      if (updatedStudent.placementStatus === "ELIGIBLE_POOL") {
        await Student.updateOne(
          { _id: updatedStudent._id },
          { $set: { placementStatus: "DEBARRED" } },
          { session }
        );
      }
      // Release any other active shortlist/waitlist entries held by the debarred student
      for (let i = 0; i < items.length; i++) {
        if (i === idx || items[i].isDeleted) continue;
        if (
          items[i].studentId === oldItem.studentId &&
          ["SHORTLISTED", "WAITLISTED", "OFFERED"].includes(items[i].status)
        ) {
          items[i] = {
            ...items[i],
            status: "DECLINED",
            reason: `Debarred after ${updatedStudent.declineCount} offer declines`
          };
        }
      }
    } else if (updatedStudent && updatedStudent.declineCount >= MAX_DECLINES_BEFORE_DEBAR - 1) {
      policyStatus = "WARNING_FINAL_DECLINE";
    }

    const placedIds = new Set(
      items.filter(i => !i.isDeleted && ACTIVE_OFFER_STATUSES.has(i.status)).map(i => i.studentId)
    );
    const eligiblePoolIds = new Set(
      students
        .filter(s => {
          if (s.id === oldItem.studentId && policyStatus === "DEBARRED") return false;
          return (s.placementStatus || "ELIGIBLE_POOL") === "ELIGIBLE_POOL";
        })
        .map(s => s.id)
    );

    const promoted = ["OFFERED", "SELECTED"].includes(oldItem.status)
      ? promoteNextWaitlistedCandidate(items, oldItem.companyCode, placedIds, eligiblePoolIds)
      : null;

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
      newValue: { declined: items[idx], autoPromoted: promoted, policyStatus },
      session
    });

    return {
      statusCode: 200,
      data: {
        declined: items[idx],
        autoPromoted: promoted,
        declineCount: updatedStudent ? updatedStudent.declineCount : null,
        policyStatus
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
    const [students, allocDoc] = await Promise.all([
      Student.find({ isDeleted: false }).session(session).lean(),
      getAllocationsDoc(session)
    ]);
    const items = Array.isArray(allocDoc.metadata?.items) ? [...allocDoc.metadata.items] : [];
    const idx = items.findIndex(
      i =>
        String(i._id) === String(req.params.id) &&
        !i.isDeleted &&
        ["SHORTLISTED", "OFFERED", "SELECTED"].includes(i.status)
    );

    if (idx === -1) {
      throw new AppError(`Candidate entry '${req.params.id}' not found.`, 404, "NOT_FOUND");
    }

    const oldItem = { ...items[idx] };
    items[idx] = { ...items[idx], status: "REJECTED", reason };

    const placedIds = new Set(
      items.filter(i => !i.isDeleted && ACTIVE_OFFER_STATUSES.has(i.status)).map(i => i.studentId)
    );
    const eligiblePoolIds = new Set(
      students.filter(s => (s.placementStatus || "ELIGIBLE_POOL") === "ELIGIBLE_POOL").map(s => s.id)
    );
    const promoted = ["OFFERED", "SELECTED"].includes(oldItem.status)
      ? promoteNextWaitlistedCandidate(items, oldItem.companyCode, placedIds, eligiblePoolIds)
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
    const [students, allocDoc] = await Promise.all([
      Student.find({ isDeleted: false }).session(session).lean(),
      getAllocationsDoc(session)
    ]);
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
    const eligiblePoolIds = new Set(
      students.filter(s => (s.placementStatus || "ELIGIBLE_POOL") === "ELIGIBLE_POOL").map(s => s.id)
    );
    const promoted = promoteNextWaitlistedCandidate(items, oldItem.companyCode, placedIds, eligiblePoolIds);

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

exports.promoteNextWaitlistedCandidate = promoteNextWaitlistedCandidate;

/**
 * GET /api/v1/shortlists/export
 * Exports allocated / shortlisted / offered / accepted / waitlisted entries as CSV.
 */
exports.exportShortlists = asyncHandler(async (req, res) => {
  const companyCodeFilter = String(req.query.companyCode || "").trim().toUpperCase();
  const [companies, allocDoc, students] = await Promise.all([
    getActiveCompaniesDocs(),
    getAllocationsDoc(),
    Student.find({ isDeleted: false }).lean()
  ]);

  const companyMap = new Map(companies.map(c => [c.companyCode, c]));
  const studentMap = new Map(students.map(s => [s.id, s]));
  const allItems = (allocDoc.metadata?.items || [])
    .filter(i => !i.isDeleted && (!companyCodeFilter || i.companyCode === companyCodeFilter))
    .sort((a, b) => {
      const pA = companyMap.get(a.companyCode)?.priority ?? 99;
      const pB = companyMap.get(b.companyCode)?.priority ?? 99;
      return pA - pB || a.rank - b.rank;
    });

  const headers = [
    "Priority",
    "Company Code",
    "Company Name",
    "Location",
    "Work Mode",
    "CTC (LPA)",
    "Drive Date",
    "Time Slot",
    "Rank",
    "Student ID",
    "Student Name",
    "Department",
    "CGPA",
    "Score",
    "Status",
    "Preferred Locations",
    "Reason / Notes"
  ];

  const rows = allItems.map(item => {
    const comp = companyMap.get(item.companyCode) || {};
    const st = studentMap.get(item.studentId) || {};
    return [
      comp.priority ?? "",
      item.companyCode,
      comp.name || item.companyName,
      comp.location || item.location || "Hyderabad",
      comp.workMode || item.workMode || "HYBRID",
      comp.ctcLpa ?? item.ctcLpa ?? 0,
      comp.driveDate || item.driveDate || "",
      comp.timeSlot || item.timeSlot || "10:00-13:00",
      item.rank,
      item.studentId,
      st.name || item.studentId,
      st.department || "",
      st.cgpa ?? "",
      Number.isFinite(Number(item.score)) ? Number(item.score).toFixed(2) : "",
      item.status,
      Array.isArray(st.preferredLocations) ? st.preferredLocations.join(" | ") : "",
      item.reason || ""
    ];
  });

  const filePrefix = companyCodeFilter ? companyCodeFilter.toLowerCase() : "all-drives";
  return sendCsv(res, `${filePrefix}-shortlists.csv`, headers, rows);
});
