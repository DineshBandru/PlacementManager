"use strict";

const ShortlistState = require("../models/ShortlistState");
const Student = require("../models/Student");
const AppError = require("../utils/AppError");
const asyncHandler = require("../utils/asyncHandler");
const { sendSuccess } = require("../utils/response");
const { sendCsv } = require("../utils/csv");
const { runMutation } = require("../services/mutationService");
const { writeAudit } = require("../services/auditService");
const {
  getEligibility,
  calculateScore,
  compareCandidates
} = require("../services/eligibilityService");

async function getActiveCompaniesDocs(session = null) {
  let query = ShortlistState.find({
    key: { $regex: /^company:/ },
    isDeleted: false
  });
  if (session) query = query.session(session);
  const docs = await query.lean();
  return docs
    .map(doc => ({ ...doc.metadata, _id: doc._id, key: doc.key }))
    .sort((a, b) => (a.priority || 99) - (b.priority || 99));
}

async function getAllocationsDoc(session = null) {
  let query = ShortlistState.findOne({ key: "allocations", isDeleted: false });
  if (session) query = query.session(session);
  let doc = await query;
  if (!doc) {
    const payload = {
      key: "allocations",
      limit: null,
      studentIds: [],
      revision: 0,
      legacyImported: false,
      metadata: { items: [] },
      isDeleted: false
    };
    if (session) {
      const [created] = await ShortlistState.create([payload], { session });
      doc = created;
    } else {
      doc = await ShortlistState.create(payload);
    }
  }
  return doc;
}

async function findActiveCompanyByIdentifier(identifier, session = null) {
  const trimmed = String(identifier || "").trim();
  if (!trimmed) return null;

  const upper = trimmed.toUpperCase();
  const code =
    upper === "A" || upper === "COMPANYA" || upper === "COMPANY A"
      ? "COMP_A"
      : upper === "B" || upper === "COMPANYB" || upper === "COMPANY B"
        ? "COMP_B"
        : upper;

  let query = ShortlistState.findOne({ key: `company:${code}`, isDeleted: false });
  if (session) query = query.session(session);
  let doc = await query;

  if (!doc && /^[a-fA-F0-9]{24}$/.test(trimmed)) {
    let q = ShortlistState.findOne({ _id: trimmed, key: { $regex: /^company:/ }, isDeleted: false });
    if (session) q = q.session(session);
    doc = await q;
  }
  return doc;
}

function normalizeAndValidateCompany(raw, { partial = false } = {}) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { error: "Company payload must be an object." };
  }

  const out = {};

  if (!partial || raw.name !== undefined || raw.companyCode !== undefined) {
    if (raw.name !== undefined) {
      const name = String(raw.name || "").trim();
      if (!name) return { error: "Company name is required." };
      out.name = name;
    } else if (!partial) {
      return { error: "Company name is required." };
    }

    if (raw.companyCode !== undefined) {
      const code = String(raw.companyCode || "").trim().toUpperCase().replace(/\s+/g, "_");
      if (!code) return { error: "Company code is required." };
      out.companyCode = code;
    } else if (!partial && out.name) {
      out.companyCode = out.name.toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_|_$/g, "");
    }
  }

  if (raw.role !== undefined) out.role = String(raw.role || "Software Engineer").trim();
  if (raw.location !== undefined) {
    out.location = String(raw.location || "Hyderabad").trim();
  } else if (!partial) {
    out.location = "Hyderabad";
  }
  if (raw.workMode !== undefined) {
    const mode = String(raw.workMode || "HYBRID").trim().toUpperCase();
    if (!["ONSITE", "HYBRID", "REMOTE"].includes(mode)) {
      return { error: "workMode must be ONSITE, HYBRID, or REMOTE." };
    }
    out.workMode = mode;
  } else if (!partial) {
    out.workMode = "HYBRID";
  }
  if (raw.ctcLpa !== undefined) {
    const ctc = Number(raw.ctcLpa);
    if (!Number.isFinite(ctc) || ctc < 0) return { error: "ctcLpa must be 0 or greater." };
    out.ctcLpa = ctc;
  }
  if (raw.driveDate !== undefined) {
    const driveDate = String(raw.driveDate || "").trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(driveDate)) return { error: "driveDate must follow YYYY-MM-DD format." };
    out.driveDate = driveDate;
  }
  if (raw.timeSlot !== undefined) {
    const timeSlot = String(raw.timeSlot || "").trim();
    if (timeSlot && !/^\d{2}:\d{2}-\d{2}:\d{2}$/.test(timeSlot)) {
      return { error: "timeSlot must follow HH:MM-HH:MM format (e.g. 10:00-13:00)." };
    }
    out.timeSlot = timeSlot || "10:00-13:00";
  } else if (!partial) {
    out.timeSlot = "10:00-13:00";
  }

  if (!partial || raw.seats !== undefined) {
    const seats = Number(raw.seats);
    if (!Number.isInteger(seats) || seats < 1) return { error: "Seats must be a whole number of at least 1." };
    out.seats = seats;
  }

  if (!partial || raw.priority !== undefined) {
    const priority = Number(raw.priority);
    if (!Number.isInteger(priority) || priority < 1) return { error: "Priority must be a whole number of at least 1." };
    out.priority = priority;
  }

  if (!partial || raw.criteria !== undefined) {
    const c = raw.criteria || {};
    const cgpa = Number(c.cgpa);
    const aptitude = Number(c.aptitude);
    const coding = Number(c.coding);
    const communication = Number(c.communication);
    const maxBacklogs = c.maxBacklogs !== undefined ? Number(c.maxBacklogs) : 0;
    const minTenth = c.minTenth !== undefined ? Number(c.minTenth) : 0;
    const minTwelfth = c.minTwelfth !== undefined ? Number(c.minTwelfth) : 0;

    if (!Number.isFinite(cgpa) || cgpa < 0 || cgpa > 10) return { error: "Criteria CGPA must be between 0 and 10." };
    for (const [label, val] of [["aptitude", aptitude], ["coding", coding], ["communication", communication]]) {
      if (!Number.isFinite(val) || val < 0 || val > 100) return { error: `Criteria ${label} must be between 0 and 100.` };
    }
    if (!Number.isInteger(maxBacklogs) || maxBacklogs < 0) return { error: "Criteria maxBacklogs must be >= 0." };
    if (!Number.isFinite(minTenth) || minTenth < 0 || minTenth > 100) return { error: "Criteria minTenth must be 0–100." };
    if (!Number.isFinite(minTwelfth) || minTwelfth < 0 || minTwelfth > 100) return { error: "Criteria minTwelfth must be 0–100." };

    const allowedDepartments = Array.isArray(c.allowedDepartments)
      ? c.allowedDepartments.map(d => String(d).trim().toUpperCase()).filter(Boolean)
      : [];

    out.criteria = { cgpa, aptitude, coding, communication, maxBacklogs, minTenth, minTwelfth, allowedDepartments };
  }

  if (!partial || raw.weights !== undefined) {
    const w = raw.weights || {};
    const aptitude = Number(w.aptitude);
    const coding = Number(w.coding);
    const communication = Number(w.communication);

    for (const [label, val] of [["aptitude", aptitude], ["coding", coding], ["communication", communication]]) {
      if (!Number.isFinite(val) || val < 0 || val > 1) return { error: `Weight for ${label} must be between 0 and 1.` };
    }
    if (Math.abs(aptitude + coding + communication - 1) > 0.001) {
      return { error: "Score weights (aptitude + coding + communication) must sum to 1.0." };
    }
    out.weights = { aptitude, coding, communication };
  }

  if (raw.status !== undefined) {
    const status = String(raw.status).trim().toUpperCase();
    if (!["OPEN", "ALLOCATED", "CLOSED"].includes(status)) return { error: "Status must be OPEN, ALLOCATED, or CLOSED." };
    out.status = status;
  } else if (!partial) {
    out.status = "OPEN";
  }

  return { error: null, data: out };
}

const listCompanies = asyncHandler(async (req, res) => {
  const [companies, allocDoc] = await Promise.all([
    getActiveCompaniesDocs(),
    getAllocationsDoc()
  ]);

  const items = Array.isArray(allocDoc.metadata?.items) ? allocDoc.metadata.items : [];
  const placedItems = items.filter(
    i => !i.isDeleted && ["SELECTED", "ACCEPTED"].includes(i.status)
  );
  const offeredItems = items.filter(i => !i.isDeleted && i.status === "OFFERED");
  const shortlistedItems = items.filter(i => !i.isDeleted && i.status === "SHORTLISTED");

  const enriched = companies.map(company => ({
    ...company,
    selectedCount: placedItems.filter(i => i.companyCode === company.companyCode).length,
    offeredCount: offeredItems.filter(i => i.companyCode === company.companyCode).length,
    shortlistedCount: shortlistedItems.filter(i => i.companyCode === company.companyCode).length
  }));

  return sendSuccess(res, enriched, 200);
});

const getCompany = asyncHandler(async (req, res) => {
  const doc = await findActiveCompanyByIdentifier(req.params.id);
  if (!doc) {
    throw new AppError(`Company '${req.params.id}' not found.`, 404, "NOT_FOUND");
  }
  return sendSuccess(res, { ...doc.metadata, _id: doc._id }, 200);
});

const createCompany = asyncHandler(async (req, res) => {
  const { error, data } = normalizeAndValidateCompany(req.body, { partial: false });
  if (error) {
    throw new AppError(error, 400, "VALIDATION_ERROR");
  }

  const { statusCode, body } = await runMutation(req, async ({ session }) => {
    const key = `company:${data.companyCode}`;
    const existing = await ShortlistState.findOne({ key, isDeleted: false }).session(session).lean();
    if (existing) {
      throw new AppError(`Company code '${data.companyCode}' already exists.`, 409, "DUPLICATE");
    }

    const [created] = await ShortlistState.create(
      [
        {
          key,
          limit: null,
          studentIds: [],
          revision: 0,
          legacyImported: false,
          metadata: data,
          isDeleted: false
        }
      ],
      { session }
    );

    const plain = { ...created.metadata, _id: created._id };
    await writeAudit({
      collection: "shortliststates",
      recordId: created._id,
      action: "CREATE",
      oldValue: null,
      newValue: plain,
      session
    });

    return { statusCode: 201, data: plain };
  });

  return res.status(statusCode).json(body);
});

const updateCompany = asyncHandler(async (req, res) => {
  const { error, data } = normalizeAndValidateCompany(req.body, { partial: true });
  if (error) {
    throw new AppError(error, 400, "VALIDATION_ERROR");
  }
  if (Object.keys(data).length === 0) {
    throw new AppError("No valid updatable fields provided.", 400, "VALIDATION_ERROR");
  }

  const { statusCode, body } = await runMutation(req, async ({ session }) => {
    const doc = await findActiveCompanyByIdentifier(req.params.id, session);
    if (!doc) {
      throw new AppError(`Company '${req.params.id}' not found.`, 404, "NOT_FOUND");
    }

    const oldValue = { ...doc.metadata };
    doc.metadata = { ...doc.metadata, ...data };
    doc.markModified("metadata");
    await doc.save({ session });
    const newValue = { ...doc.metadata, _id: doc._id };

    await writeAudit({
      collection: "shortliststates",
      recordId: doc._id,
      action: "UPDATE",
      oldValue,
      newValue,
      session
    });

    return { statusCode: 200, data: newValue };
  });

  return res.status(statusCode).json(body);
});

const deleteCompany = asyncHandler(async (req, res) => {
  const { statusCode, body } = await runMutation(req, async ({ session }) => {
    const doc = await findActiveCompanyByIdentifier(req.params.id, session);
    if (!doc) {
      throw new AppError(`Company '${req.params.id}' not found.`, 404, "NOT_FOUND");
    }

    const oldValue = { ...doc.metadata };
    doc.isDeleted = true;
    await doc.save({ session });

    const allocDoc = await getAllocationsDoc(session);
    const items = Array.isArray(allocDoc.metadata?.items) ? allocDoc.metadata.items : [];
    allocDoc.metadata = {
      items: items.map(item =>
        item.companyCode === oldValue.companyCode ? { ...item, isDeleted: true } : item
      )
    };
    allocDoc.markModified("metadata");
    await allocDoc.save({ session });

    await writeAudit({
      collection: "shortliststates",
      recordId: doc._id,
      action: "DELETE",
      oldValue,
      newValue: { ...oldValue, isDeleted: true },
      session
    });

    return {
      statusCode: 200,
      data: { companyCode: oldValue.companyCode, isDeleted: true }
    };
  });

  return res.status(statusCode).json(body);
});

async function buildCompanyEligibilitySnapshot(identifier) {
  const doc = await findActiveCompanyByIdentifier(identifier);
  if (!doc) {
    throw new AppError(`Company '${identifier}' not found.`, 404, "NOT_FOUND");
  }
  const company = { ...doc.metadata, _id: doc._id };

  const [students, allocDoc] = await Promise.all([
    Student.find({ isDeleted: false }).lean(),
    getAllocationsDoc()
  ]);

  const allAllocItems = (allocDoc.metadata?.items || []).filter(i => !i.isDeleted);
  const activeItems = allAllocItems.filter(i => ["SELECTED", "ACCEPTED"].includes(i.status));
  const offerMap = new Map(activeItems.map(s => [s.studentId, s]));
  const companyAllocItems = allAllocItems.filter(i => i.companyCode === company.companyCode);
  const companyStatusMap = new Map(companyAllocItems.map(s => [s.studentId, s]));

  const eligible = [];
  const ineligible = [];

  for (const student of students) {
    const check = getEligibility(student, company);
    const existingOffer = offerMap.get(student.id);
    const driveEntry = companyStatusMap.get(student.id);

    if (check.eligible) {
      eligible.push({
        ...student,
        score: calculateScore(student, company),
        placedIn: existingOffer ? existingOffer.companyCode : null,
        placedCompanyName: existingOffer ? existingOffer.companyName : null,
        driveStatus: driveEntry ? driveEntry.status : null
      });
    } else {
      ineligible.push({
        ...student,
        reasons: check.reasons
      });
    }
  }

  eligible.sort(compareCandidates);
  const rankedEligible = eligible.map((student, index) => ({
    ...student,
    rank: index + 1
  }));

  return { company, eligible: rankedEligible, ineligible, students, companyAllocItems };
}

const getCompanyEligible = asyncHandler(async (req, res) => {
  const { company, eligible, ineligible } = await buildCompanyEligibilitySnapshot(req.params.id);
  return sendSuccess(res, { company, eligible, ineligible }, 200);
});

const exportCompanyCandidates = asyncHandler(async (req, res) => {
  const type = String(req.query.type || "eligible").trim().toLowerCase();
  if (!["eligible", "shortlisted", "allocated"].includes(type)) {
    throw new AppError("Export type must be 'eligible', 'shortlisted', or 'allocated'.", 400, "VALIDATION_ERROR");
  }

  const { company, eligible, students, companyAllocItems } = await buildCompanyEligibilitySnapshot(req.params.id);
  const studentMap = new Map(students.map(s => [s.id, s]));

  if (type === "eligible") {
    const headers = [
      "Rank",
      "Student ID",
      "Name",
      "Department",
      "CGPA",
      "Active Backlogs",
      "10th %",
      "12th %",
      "Aptitude",
      "Coding",
      "Communication",
      "Weighted Score",
      "Status",
      "Preferred Locations",
      "Company",
      "Location",
      "Work Mode",
      "CTC (LPA)",
      "Drive Date",
      "Time Slot"
    ];

    const rows = eligible.map(student => {
      const statusText = student.driveStatus
        ? student.driveStatus
        : student.placedIn === company.companyCode
          ? `Selected (${company.name})`
          : student.placedIn
            ? `Placed in ${student.placedCompanyName || student.placedIn}`
            : "Available";

      return [
        student.rank,
        student.id,
        student.name,
        student.department,
        student.cgpa,
        student.activeBacklogs ?? 0,
        student.tenthPercent ?? "",
        student.twelfthPercent ?? "",
        student.aptitude,
        student.coding,
        student.communication,
        Number.isFinite(Number(student.score)) ? Number(student.score).toFixed(2) : "",
        statusText,
        Array.isArray(student.preferredLocations) ? student.preferredLocations.join(" | ") : "",
        company.name,
        company.location || "Hyderabad",
        company.workMode || "HYBRID",
        company.ctcLpa ?? 0,
        company.driveDate || "",
        company.timeSlot || "10:00-13:00"
      ];
    });

    return sendCsv(res, `${company.companyCode.toLowerCase()}-eligible-candidates.csv`, headers, rows);
  }

  // type === "shortlisted" | "allocated"
  const activePipeline = companyAllocItems
    .filter(item => ["SELECTED", "ACCEPTED", "OFFERED", "SHORTLISTED", "WAITLISTED"].includes(item.status))
    .sort((a, b) => a.rank - b.rank);

  const headers = [
    "Rank",
    "Student ID",
    "Name",
    "Department",
    "CGPA",
    "Active Backlogs",
    "10th %",
    "12th %",
    "Weighted Score",
    "Stage / Status",
    "Preferred Locations",
    "Company",
    "Location",
    "Work Mode",
    "CTC (LPA)",
    "Drive Date",
    "Time Slot"
  ];

  const rows = activePipeline.map(item => {
    const st = studentMap.get(item.studentId) || {};
    return [
      item.rank,
      item.studentId,
      st.name || item.studentId,
      st.department || "",
      st.cgpa ?? "",
      st.activeBacklogs ?? 0,
      st.tenthPercent ?? "",
      st.twelfthPercent ?? "",
      Number.isFinite(Number(item.score)) ? Number(item.score).toFixed(2) : "",
      item.status,
      Array.isArray(st.preferredLocations) ? st.preferredLocations.join(" | ") : "",
      company.name,
      company.location || item.location || "Hyderabad",
      company.workMode || item.workMode || "HYBRID",
      company.ctcLpa ?? item.ctcLpa ?? 0,
      company.driveDate || item.driveDate || "",
      company.timeSlot || item.timeSlot || "10:00-13:00"
    ];
  });

  return sendCsv(res, `${company.companyCode.toLowerCase()}-shortlist.csv`, headers, rows);
});

module.exports = {
  getActiveCompaniesDocs,
  getAllocationsDoc,
  findActiveCompanyByIdentifier,
  listCompanies,
  getCompany,
  createCompany,
  updateCompany,
  deleteCompany,
  getCompanyEligible,
  exportCompanyCandidates
};
