"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");
const path = require("node:path");

class MockAppError extends Error {
  constructor(message, statusCode = 500, code = "INTERNAL_ERROR") {
    let resolvedMessage = message;
    let resolvedStatusCode = statusCode;
    let resolvedCode = code;
    if (typeof message === "number") {
      resolvedStatusCode = message;
      resolvedCode = statusCode;
      resolvedMessage = code;
    }
    super(resolvedMessage);
    this.statusCode = resolvedStatusCode;
    this.code = resolvedCode;
  }
}

function createMockStore() {
  return {
    students: [],
    audits: [],
    reconciledIds: [],
    shortlistState: {
      _id: "507f1f77bcf86cd799439011",
      key: "placement-default",
      limit: null,
      studentIds: [],
      revision: 0,
      legacyImported: false,
      isDeleted: false
    }
  };
}

function loadWithMocks(store) {
  const originalLoad = Module._load;

  const MockStudent = {
    find(filter = {}) {
      const match = doc => {
        if (filter.isDeleted !== undefined && doc.isDeleted !== filter.isDeleted) return false;
        if (Array.isArray(filter.$or)) {
          return filter.$or.some(cond => {
            if (cond.id instanceof RegExp) return cond.id.test(doc.id);
            if (cond.name instanceof RegExp) return cond.name.test(doc.name);
            return false;
          });
        }
        return true;
      };
      const results = store.students.filter(match).map(d => ({ ...d }));
      return {
        sort() {
          results.sort((a, b) => a.id.localeCompare(b.id));
          return this;
        },
        select() {
          return this;
        },
        session() {
          return this;
        },
        lean: async () => results
      };
    },
    findOne(filter = {}) {
      const found = store.students.find(
        doc =>
          (filter.id === undefined || doc.id === filter.id) &&
          (filter._id === undefined || doc._id === filter._id) &&
          (filter.isDeleted === undefined || doc.isDeleted === filter.isDeleted)
      );
      const wrap = obj =>
        obj
          ? {
              ...obj,
              toObject() {
                return { ...this, toObject: undefined, save: undefined };
              },
              async save() {
                const idx = store.students.findIndex(s => s._id === obj._id);
                if (idx !== -1) {
                  const clean = { ...this };
                  delete clean.toObject;
                  delete clean.save;
                  store.students[idx] = clean;
                }
              }
            }
          : null;
      return {
        session() {
          return this;
        },
        lean: async () => (found ? { ...found } : null),
        then: (resolve, reject) => Promise.resolve(wrap(found)).then(resolve, reject)
      };
    },
    async create(docs) {
      const arr = Array.isArray(docs) ? docs : [docs];
      return arr.map(d => {
        const hex = (store.students.length + 1).toString(16).padStart(24, "0");
        const record = { _id: hex, ...d };
        store.students.push(record);
        return {
          ...record,
          toObject: () => ({ ...record })
        };
      });
    },
    findOneAndUpdate(filter, update, options = {}) {
      const idx = store.students.findIndex(
        doc =>
          (filter._id === undefined || doc._id === filter._id) &&
          (filter.id === undefined || doc.id === filter.id) &&
          (filter.isDeleted === undefined || doc.isDeleted === filter.isDeleted)
      );
      const before = idx !== -1 ? { ...store.students[idx] } : null;
      if (idx !== -1 && update.$set) {
        store.students[idx] = { ...store.students[idx], ...update.$set };
      }
      const after = idx !== -1 ? { ...store.students[idx] } : null;
      return {
        lean: async () => (options.new ? after : before)
      };
    }
  };

  const mockEligibilityService = {
    getEligibility(student) {
      const reasons = [];
      if (student.cgpa < 7.0) reasons.push("CGPA below 7.0");
      if (student.aptitude < 60) reasons.push("Aptitude below 60");
      if (student.coding < 50) reasons.push("Coding below 50");
      if (student.communication < 50) reasons.push("Communication below 50");
      return { eligible: reasons.length === 0, reasons };
    },
    calculateScore(student) {
      if (!mockEligibilityService.getEligibility(student).eligible) return null;
      return (student.aptitude * 30 + student.coding * 40 + student.communication * 30) / 100;
    }
  };

  const mockShortlistService = {
    async getOrCreateShortlistState() {
      return store.shortlistState;
    },
    async reconcileStudent(id) {
      store.reconciledIds.push(id);
      if (store.shortlistState.studentIds.includes(id)) {
        store.shortlistState.studentIds = store.shortlistState.studentIds.filter(x => x !== id);
        return { action: "removed", studentId: id };
      }
      return null;
    },
    async importLegacyShortlist(payload) {
      store.shortlistState.studentIds = payload.shortlistedStudentIds || [];
      store.shortlistState.limit = payload.shortlistLimit ?? null;
      store.shortlistState.legacyImported = true;
      return { imported: store.shortlistState.studentIds.length };
    }
  };

  Module._load = function patchedLoad(request, parent, isMain) {
    if (request === "mongoose") {
      class MockSchema {
        index() {}
      }
      MockSchema.Types = { ObjectId: String, Mixed: Object };
      return {
        Schema: MockSchema,
        models: {},
        model: () => MockStudent
      };
    }
    if (request === "dotenv") return { config: () => {} };
    if (request.endsWith("/utils/AppError")) return MockAppError;
    if (request.endsWith("/utils/asyncHandler")) {
      return fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
    }
    if (request.endsWith("/utils/response")) {
      return {
        sendSuccess: (res, data, status = 200) => {
          res.statusCode = status;
          res.body = { success: true, data };
          return res;
        }
      };
    }
    if (request.endsWith("/services/mutationService")) {
      return {
        runMutation: async (_req, fn) => {
          const result = await fn({ session: {} });
          return {
            statusCode: result.statusCode || 200,
            body: { success: true, data: result.data },
            replayed: false
          };
        }
      };
    }
    if (request.endsWith("/services/auditService")) {
      return {
        writeAudit: async entry => {
          store.audits.push(entry);
        }
      };
    }
    if (request.endsWith("/services/eligibilityService")) {
      return mockEligibilityService;
    }
    if (request.endsWith("/services/shortlistService")) {
      return mockShortlistService;
    }
    if (request.endsWith("/models/Student")) {
      return MockStudent;
    }
    if (request.endsWith("/models/Shortlist")) {
      return {
        find: () => ({ lean: async () => [] }),
        findOne: () => ({ lean: async () => null }),
        updateMany: async () => ({})
      };
    }
    if (request.endsWith("/models/Company")) {
      return {};
    }
    if (request.endsWith("/models/AllocationLock")) {
      return {};
    }
    if (request.endsWith("/models/ShortlistState")) {
      return {
        findOne: () => ({
          session() {
            return this;
          },
          lean: async () => null
        })
      };
    }
    return originalLoad.call(this, request, parent, isMain);
  };

  try {
    const clear = rel => {
      delete require.cache[require.resolve(path.resolve(__dirname, rel))];
    };
    clear("../backend/middleware/validateStudent");
    clear("../backend/controllers/studentController");
    clear("../backend/controllers/importController");
    clear("../backend/scripts/seed");
    clear("../backend/scripts/explainIndexes");

    return {
      validateStudent: require("../backend/middleware/validateStudent"),
      studentController: require("../backend/controllers/studentController"),
      importController: require("../backend/controllers/importController"),
      seedScript: require("../backend/scripts/seed"),
      explainScript: require("../backend/scripts/explainIndexes")
    };
  } finally {
    Module._load = originalLoad;
  }
}

function createMockRes() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    }
  };
}

test("validateStudent preserves leading zeros and rejects invalid CGPA/marks/id edits", () => {
  const store = createMockStore();
  const { validateStudent } = loadWithMocks(store);

  const valid = validateStudent.normalizeStudentPayload({
    id: "007",
    name: "  Riya  ",
    department: " cse ",
    cgpa: 8.5,
    aptitude: 80,
    coding: 90,
    communication: 75
  });
  assert.equal(valid.error, null);
  assert.equal(valid.data.id, "007");
  assert.equal(valid.data.department, "CSE");

  const badCgpa = validateStudent.normalizeStudentPayload({
    id: "107",
    name: "Vikram",
    department: "CSE",
    cgpa: 10.5,
    aptitude: 70,
    coding: 70,
    communication: 70
  });
  assert.match(badCgpa.error, /CGPA/);

  let nextErr = null;
  validateStudent.validateUpdateStudent({ body: { id: "999", name: "Test" } }, {}, err => {
    nextErr = err;
  });
  assert.equal(nextErr.statusCode, 400);
});

test("Student CRUD: create, duplicate check, search, update with reconcile, soft delete", async () => {
  const store = createMockStore();
  const { studentController } = loadWithMocks(store);

  const resCreate = createMockRes();
  await studentController.createStudent(
    {
      validatedStudent: {
        id: "0101",
        name: "Rahul",
        department: "CSE",
        cgpa: 8.5,
        aptitude: 80,
        coding: 90,
        communication: 75
      }
    },
    resCreate,
    err => {
      if (err) throw err;
    }
  );
  assert.equal(resCreate.statusCode, 201);
  assert.equal(resCreate.body.data.id, "0101");
  assert.equal(resCreate.body.data.eligible, true);
  assert.equal(store.audits.length, 1);

  let dupErr = null;
  await studentController.createStudent(
    {
      validatedStudent: {
        id: "0101",
        name: "Dup",
        department: "CSE",
        cgpa: 8,
        aptitude: 70,
        coding: 70,
        communication: 70
      }
    },
    createMockRes(),
    err => {
      dupErr = err;
    }
  );
  assert.equal(dupErr.statusCode, 409);

  const resSearch = createMockRes();
  await studentController.listStudents({ query: { search: "rah" } }, resSearch, err => {
    if (err) throw err;
  });
  assert.equal(resSearch.body.data.length, 1);
  assert.equal(resSearch.body.data[0].id, "0101");

  const resPatch = createMockRes();
  await studentController.updateStudent(
    { params: { id: "0101" }, validatedStudentUpdate: { cgpa: 6.5 } },
    resPatch,
    err => {
      if (err) throw err;
    }
  );
  assert.equal(resPatch.statusCode, 200);
  assert.equal(resPatch.body.data.eligible, false);
  assert.deepEqual(store.reconciledIds, ["0101"]);

  const resDel = createMockRes();
  await studentController.deleteStudent({ params: { id: "0101" } }, resDel, err => {
    if (err) throw err;
  });
  assert.equal(resDel.statusCode, 200);
  assert.equal(store.students[0].isDeleted, true);
});

test("POST /import is idempotent on repeated calls and preserves leading zeros", async () => {
  const store = createMockStore();
  const { importController, seedScript } = loadWithMocks(store);

  const payload = {
    students: seedScript.SAMPLE_STUDENTS,
    shortlistedStudentIds: ["104", "101"],
    shortlistLimit: 2
  };

  const res1 = createMockRes();
  await importController.importPhase1Data({ body: payload }, res1, err => {
    if (err) throw err;
  });
  assert.equal(res1.statusCode, 200);
  assert.equal(res1.body.data.imported, seedScript.SAMPLE_STUDENTS.length);
  assert.equal(res1.body.data.skipped, 0);
  assert.equal(res1.body.data.shortlistImported, true);

  const res2 = createMockRes();
  await importController.importPhase1Data({ body: payload }, res2, err => {
    if (err) throw err;
  });
  assert.equal(res2.statusCode, 200);
  assert.equal(res2.body.data.imported, 0);
  assert.equal(res2.body.data.skipped, seedScript.SAMPLE_STUDENTS.length);
  assert.equal(res2.body.data.shortlistImported, false);
  assert.equal(store.students.length, seedScript.SAMPLE_STUDENTS.length);
});

test("explainIndexes summarizeExecution formats executionStats cleanly", () => {
  const store = createMockStore();
  const { explainScript } = loadWithMocks(store);

  const summary = explainScript.summarizeExecution({
    executionStats: { nReturned: 2, totalDocsExamined: 2, totalKeysExamined: 2 },
    queryPlanner: { winningPlan: { stage: "FETCH", inputStage: { stage: "IXSCAN" } } }
  });
  assert.deepEqual(summary, {
    nReturned: 2,
    totalDocsExamined: 2,
    totalKeysExamined: 2,
    winningPlanStage: "FETCH"
  });
});

test("bulkImportStudents returns exact Phase 2 rejections and static 10th/12th + activeBacklogs validation", async () => {
  const store = createMockStore();
  const { studentController, validateStudent } = loadWithMocks(store);

  await studentController.createStudent(
    {
      validatedStudent: {
        id: "101",
        name: "Rahul",
        department: "CSE",
        cgpa: 8.5,
        activeBacklogs: 0,
        aptitude: 80,
        coding: 90,
        communication: 75,
        tenthPercent: 90,
        twelfthPercent: 88,
        placementStatus: "ELIGIBLE_POOL"
      }
    },
    createMockRes(),
    err => {
      if (err) throw err;
    }
  );

  const resImport = createMockRes();
  await studentController.bulkImportStudents(
    {
      body: {
        students: [
          { id: "107", name: "Vikram", department: "CSE", cgpa: 11, aptitude: 70, coding: 70, communication: 70 },
          { id: "101", name: "Anil", department: "ECE", cgpa: 8.0, aptitude: 70, coding: 70, communication: 70 }
        ]
      }
    },
    resImport,
    err => {
      if (err) throw err;
    }
  );
  assert.equal(resImport.statusCode, 200);
  assert.deepEqual(resImport.body.data, {
    added: 0,
    rejected: [
      { id: "107", reason: "CGPA must be 0 to 10" },
      { id: "101", reason: "Duplicate student ID" }
    ]
  });

  const backlogCheck = validateStudent.normalizeStudentPayload({
    id: "109",
    name: "Neha",
    department: "CSE",
    cgpa: 8.2,
    activeBacklogs: -1,
    aptitude: 75,
    coding: 75,
    communication: 75
  });
  assert.match(backlogCheck.error, /Active backlogs/);
});
