"use strict";

process.env.NODE_ENV = "test";

const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");
const mongoose = require("mongoose");

const Company = require("../backend/models/Company");
const Shortlist = require("../backend/models/Shortlist");
const { escapeCsvCell, buildCsv } = require("../backend/utils/csv");

function createInMemoryEnv() {
  const companies = [
    {
      _id: "comp_ms",
      key: "company:MICROSOFT",
      isDeleted: false,
      metadata: {
        companyCode: "MICROSOFT",
        name: "Microsoft",
        role: "SWE",
        location: "Chennai",
        workMode: "ONSITE",
        ctcLpa: 18,
        driveDate: "2026-12-17",
        timeSlot: "10:00-13:00",
        seats: 1,
        priority: 1,
        criteria: { cgpa: 7.0, aptitude: 60, coding: 50, communication: 50, maxBacklogs: 0, minTenth: 0, minTwelfth: 0, allowedDepartments: [] },
        weights: { aptitude: 0.4, coding: 0.4, communication: 0.2 },
        status: "OPEN"
      }
    },
    {
      _id: "comp_amz",
      key: "company:AMAZON",
      isDeleted: false,
      metadata: {
        companyCode: "AMAZON",
        name: "Amazon",
        role: "SDE-1",
        location: "Hyderabad",
        workMode: "HYBRID",
        ctcLpa: 16.5,
        driveDate: "2026-12-17",
        timeSlot: "12:00-14:00",
        seats: 1,
        priority: 2,
        criteria: { cgpa: 7.0, aptitude: 60, coding: 50, communication: 50, maxBacklogs: 0, minTenth: 0, minTwelfth: 0, allowedDepartments: [] },
        weights: { aptitude: 0.3, coding: 0.5, communication: 0.2 },
        status: "OPEN"
      }
    },
    {
      _id: "comp_ora",
      key: "company:ORACLE",
      isDeleted: false,
      metadata: {
        companyCode: "ORACLE",
        name: "Oracle",
        role: "App Dev",
        location: "Bengaluru",
        workMode: "HYBRID",
        ctcLpa: 12,
        driveDate: "2026-12-17",
        timeSlot: "14:00-16:00",
        seats: 1,
        priority: 3,
        criteria: { cgpa: 7.0, aptitude: 60, coding: 50, communication: 50, maxBacklogs: 0, minTenth: 0, minTwelfth: 0, allowedDepartments: [] },
        weights: { aptitude: 0.35, coding: 0.4, communication: 0.25 },
        status: "OPEN"
      }
    },
    {
      _id: "comp_wip",
      key: "company:WIPRO",
      isDeleted: false,
      metadata: {
        companyCode: "WIPRO",
        name: "Wipro",
        role: "Project Engineer",
        location: "Hyderabad",
        workMode: "ONSITE",
        ctcLpa: 5.5,
        driveDate: "2026-12-18",
        timeSlot: "10:00-12:00",
        seats: 2,
        priority: 4,
        criteria: { cgpa: 6.0, aptitude: 50, coding: 45, communication: 45, maxBacklogs: 1, minTenth: 0, minTwelfth: 0, allowedDepartments: [] },
        weights: { aptitude: 0.4, coding: 0.3, communication: 0.3 },
        status: "OPEN"
      }
    }
  ];

  const students = [
    { _id: "s1", id: "101", name: "Rahul", department: "CSE", cgpa: 8.5, aptitude: 82, coding: 90, communication: 78, activeBacklogs: 0, placementStatus: "ELIGIBLE_POOL", preferredLocations: ["Hyderabad"], declineCount: 0, isDeleted: false },
    { _id: "s2", id: "107", name: "Ananya", department: "CSE", cgpa: 8.9, aptitude: 88, coding: 91, communication: 84, activeBacklogs: 0, placementStatus: "ELIGIBLE_POOL", preferredLocations: ["Bengaluru"], declineCount: 0, isDeleted: false },
    { _id: "s3", id: "109", name: "Divya", department: "CSM", cgpa: 8.4, aptitude: 80, coding: 86, communication: 81, activeBacklogs: 0, placementStatus: "ELIGIBLE_POOL", preferredLocations: ["Chennai"], declineCount: 0, isDeleted: false }
  ];

  const allocDoc = {
    _id: new mongoose.Types.ObjectId(),
    key: "allocations",
    revision: 0,
    isDeleted: false,
    metadata: { items: [] },
    markModified() {},
    async save() {}
  };

  let txQueue = Promise.resolve();

  const mockShortlistState = {
    findOne(filter) {
      let result = null;
      if (filter.key === "allocations") result = allocDoc;
      else if (filter.key && typeof filter.key === "string") {
        result = companies.find(c => c.key === filter.key && !c.isDeleted) || null;
      }
      return {
        session() { return this; },
        lean: async () => (result ? JSON.parse(JSON.stringify(result)) : null),
        then: (res, rej) => Promise.resolve(result).then(res, rej)
      };
    },
    find(filter) {
      const list = companies.filter(c => !c.isDeleted);
      return {
        session() { return this; },
        lean: async () => list.map(c => JSON.parse(JSON.stringify(c)))
      };
    },
    async updateOne(filter, update) {
      const comp = companies.find(c => c.key === filter.key);
      if (comp && update.$set && update.$set["metadata.status"]) {
        comp.metadata.status = update.$set["metadata.status"];
      }
    }
  };

  const mockStudent = {
    find() {
      const list = students.filter(s => !s.isDeleted);
      return {
        session() { return this; },
        lean: async () => list.map(s => ({ ...s }))
      };
    },
    async findOneAndUpdate(filter, update) {
      const st = students.find(s => s.id === filter.id && !s.isDeleted);
      if (!st) return null;
      if (update.$inc && update.$inc.declineCount) {
        st.declineCount += update.$inc.declineCount;
      }
      return { ...st };
    },
    async updateOne(filter, update) {
      const st = students.find(s => s._id === filter._id || s.id === filter.id);
      if (st && update.$set) {
        Object.assign(st, update.$set);
      }
    }
  };

  // Load shortlistController with mocked models and serialized atomic runMutation
  const originalLoad = Module._load;
  Module._load = function patchedLoad(request, parent, isMain) {
    if (request.endsWith("/models/Student")) return mockStudent;
    if (request.endsWith("/models/ShortlistState")) return mockShortlistState;
    if (request.endsWith("/services/auditService")) {
      return { writeAudit: async () => ({}) };
    }
    if (request.endsWith("/services/mutationService")) {
      return {
        async runMutation(req, fn) {
          // Serialize transactions atomically like MongoDB session.withTransaction
          let result;
          const run = async () => {
            result = await fn({ session: {} });
          };
          const queued = txQueue.then(run, run);
          txQueue = queued.catch(() => {});
          await queued;
          return { statusCode: result.statusCode || 200, body: { success: true, data: result.data } };
        }
      };
    }
    return originalLoad.apply(this, arguments);
  };

  const ctrlPath = require.resolve("../backend/controllers/shortlistController");
  delete require.cache[ctrlPath];
  const compCtrlPath = require.resolve("../backend/controllers/companyController");
  delete require.cache[compCtrlPath];

  const controller = require("../backend/controllers/shortlistController");
  Module._load = originalLoad;

  return { controller, allocDoc, students, companies };
}

function invokeHandler(handler, { params = {}, body = {}, query = {} } = {}) {
  return new Promise((resolve, reject) => {
    const req = { method: "PATCH", originalUrl: "/api/v1/shortlists", params, body, query, headers: {} };
    const res = {
      statusCode: 200,
      status(code) { this.statusCode = code; return this; },
      json(payload) { resolve({ statusCode: this.statusCode, body: payload }); }
    };
    handler(req, res, reject);
  });
}

test("Company & Shortlist Mongoose schemas support location, workMode, timeSlot, and full 6-state lifecycle", () => {
  const companyDoc = new Company({
    companyCode: "AMAZON",
    name: "Amazon",
    location: "Hyderabad",
    workMode: "HYBRID",
    timeSlot: "12:00-14:00",
    seats: 2,
    priority: 1,
    criteria: { cgpa: 7.0, aptitude: 60, coding: 50, communication: 50 },
    weights: { aptitude: 0.3, coding: 0.4, communication: 0.3 }
  });
  assert.equal(companyDoc.validateSync(), undefined);

  for (const status of ["SHORTLISTED", "OFFERED", "ACCEPTED", "DECLINED", "REJECTED", "WAITLISTED"]) {
    const sl = new Shortlist({
      studentId: "101",
      companyId: new mongoose.Types.ObjectId(),
      companyCode: "AMAZON",
      companyName: "Amazon",
      score: 85,
      rank: 1,
      status
    });
    assert.equal(sl.validateSync(), undefined, `Expected status ${status} to validate`);
  }
});

test("Scenarios 1, 2, 3 & 8: Multi-drive shortlist, interview rejection isolation, location accept cascade, and time clash warning", async () => {
  const { controller, allocDoc } = createInMemoryEnv();

  // Scenario 1 + 8: Shortlist for Microsoft (10:00-13:00), Amazon (12:00-14:00, overlaps!), Oracle (14:00-16:00, back-to-back)
  const sMs = await invokeHandler(controller.shortlistForDrive, { body: { companyCode: "MICROSOFT" } });
  assert.equal(sMs.statusCode, 201);
  assert.equal(sMs.body.data.shortlistedCount, 3);

  const sAmz = await invokeHandler(controller.shortlistForDrive, { body: { companyCode: "AMAZON" } });
  assert.equal(sAmz.statusCode, 201);
  assert.ok(sAmz.body.data.timeClashes.length >= 1, "Overlapping 10:00-13:00 and 12:00-14:00 must report clash");

  const sOra = await invokeHandler(controller.shortlistForDrive, { body: { companyCode: "ORACLE" } });
  assert.equal(sOra.statusCode, 201);
  // Oracle (14:00-16:00) is back-to-back with Amazon (12:00-14:00), so Oracle should NOT clash with Amazon
  assert.equal(sOra.body.data.timeClashes.some(c => c.companyA === "ORACLE" || c.companyB === "ORACLE"), false);

  const findEntry = (studentId, code) =>
    allocDoc.metadata.items.find(i => i.studentId === studentId && i.companyCode === code);

  // Scenario 2: Rahul fails Microsoft interview -> Amazon & Oracle stay SHORTLISTED
  await invokeHandler(controller.rejectCandidate, { params: { id: findEntry("101", "MICROSOFT")._id } });
  assert.equal(findEntry("101", "MICROSOFT").status, "REJECTED");
  assert.equal(findEntry("101", "AMAZON").status, "SHORTLISTED");
  assert.equal(findEntry("101", "ORACLE").status, "SHORTLISTED");

  // Scenario 3: Rahul cracks Amazon (Hyderabad) & Oracle (Bengaluru) -> chooses Accept on Amazon (Hyderabad)
  await invokeHandler(controller.markOffer, { params: { id: findEntry("101", "AMAZON")._id } });
  await invokeHandler(controller.markOffer, { params: { id: findEntry("101", "ORACLE")._id } });

  const acceptRes = await invokeHandler(controller.acceptOffer, { params: { id: findEntry("101", "AMAZON")._id } });
  assert.equal(acceptRes.statusCode, 200);
  assert.equal(findEntry("101", "AMAZON").status, "ACCEPTED");
  assert.equal(findEntry("101", "ORACLE").status, "DECLINED");
  assert.match(findEntry("101", "ORACLE").reason, /Accepted Amazon \(Hyderabad\)/);
});

test("Scenario 4: Waitlist cascade skips already-placed Ananya and promotes unplaced Divya", async () => {
  const { controller, allocDoc } = createInMemoryEnv();

  // Setup: Ananya accepts Oracle; Microsoft has Rahul OFFERED, Ananya WAITLISTED #1, Divya WAITLISTED #2
  allocDoc.metadata.items.push(
    { _id: "e_ana_ora", studentId: "107", companyCode: "ORACLE", companyName: "Oracle", location: "Bengaluru", ctcLpa: 12, score: 90, rank: 1, status: "ACCEPTED", isDeleted: false },
    { _id: "e_rah_ms", studentId: "101", companyCode: "MICROSOFT", companyName: "Microsoft", location: "Chennai", ctcLpa: 18, score: 88, rank: 1, status: "OFFERED", isDeleted: false },
    { _id: "e_ana_ms", studentId: "107", companyCode: "MICROSOFT", companyName: "Microsoft", location: "Chennai", ctcLpa: 18, score: 87, rank: 2, status: "WAITLISTED", isDeleted: false },
    { _id: "e_div_ms", studentId: "109", companyCode: "MICROSOFT", companyName: "Microsoft", location: "Chennai", ctcLpa: 18, score: 84, rank: 3, status: "WAITLISTED", isDeleted: false }
  );

  const decRes = await invokeHandler(controller.declineOffer, {
    params: { id: "e_rah_ms" },
    body: { reason: "Location mismatch: Chennai" }
  });

  assert.equal(decRes.statusCode, 200);
  assert.equal(decRes.body.data.autoPromoted.studentId, "109");
  assert.equal(decRes.body.data.autoPromoted.status, "OFFERED");
  assert.equal(allocDoc.metadata.items.find(i => i._id === "e_ana_ms").status, "DECLINED");
});

test("Scenario 5: Concurrent last-seat accept allows only 1 winner and rejects 2nd with 409 LIMIT_REACHED", async () => {
  const { controller, allocDoc } = createInMemoryEnv();

  // Amazon has 1 seat; both Rahul and Divya hold OFFERED
  allocDoc.metadata.items.push(
    { _id: "e_rah_amz", studentId: "101", companyCode: "AMAZON", companyName: "Amazon", location: "Hyderabad", ctcLpa: 16.5, score: 88, rank: 1, status: "OFFERED", isDeleted: false },
    { _id: "e_div_amz", studentId: "109", companyCode: "AMAZON", companyName: "Amazon", location: "Hyderabad", ctcLpa: 16.5, score: 84, rank: 2, status: "OFFERED", isDeleted: false }
  );

  const results = await Promise.allSettled([
    invokeHandler(controller.acceptOffer, { params: { id: "e_rah_amz" } }),
    invokeHandler(controller.acceptOffer, { params: { id: "e_div_amz" } })
  ]);

  const fulfilled = results.filter(r => r.status === "fulfilled");
  const rejected = results.filter(r => r.status === "rejected");
  assert.equal(fulfilled.length, 1);
  assert.equal(rejected.length, 1);
  assert.equal(rejected[0].reason.statusCode, 409);
  assert.equal(rejected[0].reason.code, "LIMIT_REACHED");
});

test("Scenario 6 & 7: Max Decline Policy debars after 3 declines, and Dream-Offer Upgrade works when enabled", async () => {
  const { controller, allocDoc, students } = createInMemoryEnv();

  // Scenario 6: Rahul declines 3 offers -> DEBARRED
  allocDoc.metadata.items.push(
    { _id: "d1", studentId: "101", companyCode: "MICROSOFT", companyName: "Microsoft", ctcLpa: 18, score: 88, rank: 1, status: "OFFERED", isDeleted: false },
    { _id: "d2", studentId: "101", companyCode: "AMAZON", companyName: "Amazon", ctcLpa: 16.5, score: 86, rank: 1, status: "OFFERED", isDeleted: false },
    { _id: "d3", studentId: "101", companyCode: "ORACLE", companyName: "Oracle", ctcLpa: 12, score: 84, rank: 1, status: "OFFERED", isDeleted: false }
  );

  await invokeHandler(controller.declineOffer, { params: { id: "d1" }, body: { reason: "Location" } });
  const r2 = await invokeHandler(controller.declineOffer, { params: { id: "d2" }, body: { reason: "Role" } });
  assert.equal(r2.body.data.policyStatus, "WARNING_FINAL_DECLINE");

  const r3 = await invokeHandler(controller.declineOffer, { params: { id: "d3" }, body: { reason: "Shopping" } });
  assert.equal(r3.body.data.declineCount, 3);
  assert.equal(r3.body.data.policyStatus, "DEBARRED");
  assert.equal(students.find(s => s.id === "101").placementStatus, "DEBARRED");

  // Scenario 7: Ananya accepted Wipro (5.5 LPA), then offered Microsoft (18 LPA >= 2x 5.5)
  allocDoc.metadata.items.push(
    { _id: "e_ana_wip", studentId: "107", companyCode: "WIPRO", companyName: "Wipro", location: "Hyderabad", ctcLpa: 5.5, score: 89, rank: 1, status: "ACCEPTED", isDeleted: false },
    { _id: "e_ana_ms_dream", studentId: "107", companyCode: "MICROSOFT", companyName: "Microsoft", location: "Chennai", ctcLpa: 18, score: 90, rank: 1, status: "OFFERED", isDeleted: false }
  );

  // Strict single-offer blocks by default
  await assert.rejects(
    () => invokeHandler(controller.acceptOffer, { params: { id: "e_ana_ms_dream" } }),
    err => err.statusCode === 409 && err.code === "DUPLICATE"
  );

  // Dream-offer upgrade succeeds and releases Wipro
  const dreamRes = await invokeHandler(controller.acceptOffer, {
    params: { id: "e_ana_ms_dream" },
    body: { allowDreamUpgrade: true }
  });
  assert.equal(dreamRes.statusCode, 200);
  assert.equal(allocDoc.metadata.items.find(i => i._id === "e_ana_ms_dream").status, "ACCEPTED");
  assert.equal(allocDoc.metadata.items.find(i => i._id === "e_ana_wip").status, "DECLINED");
});

test("Soft-deleting an offered/placed student releases their seat and promotes next waitlisted student", async () => {
  const { allocDoc, students, companies } = createInMemoryEnv();

  allocDoc.metadata.items.push(
    { _id: "del_rah_amz", studentId: "101", companyCode: "AMAZON", companyName: "Amazon", location: "Hyderabad", ctcLpa: 16.5, score: 88, rank: 1, status: "ACCEPTED", isDeleted: false },
    { _id: "del_div_amz", studentId: "109", companyCode: "AMAZON", companyName: "Amazon", location: "Hyderabad", ctcLpa: 16.5, score: 84, rank: 2, status: "WAITLISTED", isDeleted: false }
  );

  const originalLoad = Module._load;
  const mockStudentModel = {
    find() {
      const list = students.filter(s => !s.isDeleted);
      return { session() { return this; }, lean: async () => list.map(s => ({ ...s })) };
    },
    findOne(filter) {
      const found = students.find(s => s.id === filter.id && !s.isDeleted) || null;
      return { session() { return this; }, lean: async () => (found ? { ...found } : null) };
    },
    findOneAndUpdate(filter, update) {
      const st = students.find(s => (s._id === filter._id || s.id === filter.id) && !s.isDeleted);
      if (st && update.$set) Object.assign(st, update.$set);
      return { lean: async () => (st ? { ...st } : null) };
    }
  };
  const mockShortlistState = {
    findOne(filter) {
      const res = filter.key === "allocations" ? allocDoc : null;
      return { session() { return this; }, lean: async () => null, then: (r, j) => Promise.resolve(res).then(r, j) };
    },
    find() {
      return { session() { return this; }, lean: async () => companies.map(c => JSON.parse(JSON.stringify(c))) };
    },
    async updateOne() {}
  };

  Module._load = function patched(request) {
    if (request.endsWith("/models/Student")) return mockStudentModel;
    if (request.endsWith("/models/ShortlistState")) return mockShortlistState;
    if (request.endsWith("/services/auditService")) return { writeAudit: async () => ({}) };
    if (request.endsWith("/services/shortlistService")) {
      return { getOrCreateShortlistState: async () => ({ _id: "sl_def" }), reconcileStudent: async () => null };
    }
    if (request.endsWith("/services/mutationService")) {
      return {
        runMutation: async (_req, fn) => {
          const out = await fn({ session: {} });
          return { statusCode: out.statusCode || 200, body: { success: true, data: out.data } };
        }
      };
    }
    return originalLoad.apply(this, arguments);
  };

  delete require.cache[require.resolve("../backend/controllers/studentController")];
  const studentController = require("../backend/controllers/studentController");
  Module._load = originalLoad;

  const delRes = await invokeHandler(studentController.deleteStudent, { params: { id: "101" } });
  assert.equal(delRes.statusCode, 200);
  assert.equal(allocDoc.metadata.items.find(i => i._id === "del_rah_amz").isDeleted, true);
  assert.equal(allocDoc.metadata.items.find(i => i._id === "del_div_amz").status, "OFFERED");
});

test("CSV utility escapes commas, quotes, newlines, adds UTF-8 BOM, and blocks formula injection", () => {
  assert.equal(escapeCsvCell("Rahul, Sharma"), '"Rahul, Sharma"');
  assert.equal(escapeCsvCell('Say "Hi"'), '"Say ""Hi"""');
  assert.equal(escapeCsvCell("=CMD('calc')"), "'=CMD('calc')");
  const csv = buildCsv(["ID", "Name", "Score"], [["101", "Rahul, Jr", 88.5]]);
  assert.ok(csv.startsWith("\uFEFFID,Name,Score\r\n101,\"Rahul, Jr\",88.5\r\n"));
});

test("Export endpoints generate valid CSV for company eligible, company shortlisted, and all shortlists", async () => {
  const { controller, allocDoc } = createInMemoryEnv();
  const companyController = require("../backend/controllers/companyController");

  await invokeHandler(controller.shortlistForDrive, { body: { companyCode: "AMAZON" } });

  const invokeCsv = (handler, { params = {}, query = {} } = {}) =>
    new Promise((resolve, reject) => {
      const headers = {};
      const req = { method: "GET", params, query, headers: {} };
      const res = {
        statusCode: 200,
        setHeader(k, v) { headers[k] = v; },
        status(code) { this.statusCode = code; return this; },
        send(body) { resolve({ statusCode: this.statusCode, headers, body }); }
      };
      handler(req, res, reject);
    });

  const eligCsv = await invokeCsv(companyController.exportCompanyCandidates, {
    params: { id: "AMAZON" },
    query: { type: "eligible" }
  });
  assert.equal(eligCsv.statusCode, 200);
  assert.match(eligCsv.headers["Content-Type"], /text\/csv/);
  assert.match(eligCsv.headers["Content-Disposition"], /amazon-eligible-candidates\.csv/);
  assert.match(eligCsv.body, /Rahul/);
  assert.match(eligCsv.body, /Hyderabad/);

  const shortCsv = await invokeCsv(controller.exportShortlists, { query: { companyCode: "AMAZON" } });
  assert.equal(shortCsv.statusCode, 200);
  assert.match(shortCsv.headers["Content-Disposition"], /amazon-shortlists\.csv/);
  assert.match(shortCsv.body, /SHORTLISTED/);
  assert.ok(allocDoc.metadata.items.length > 0);
});
