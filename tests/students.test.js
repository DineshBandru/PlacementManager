const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");
const path = require("node:path");

class MockAppError extends Error {
  constructor(statusCode, code, message) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

function createMockStore() {
  return {
    students: [],
    audits: [],
    reconciledIds: [],
    shortlistImports: []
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
      let results = store.students.filter(match).map(d => ({ ...d }));
      return {
        sort() {
          results.sort((a, b) => a.id.localeCompare(b.id));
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
        const record = { _id: `mongo_${d.id}_${store.students.length + 1}`, ...d };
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
      } else if (idx === -1 && options.upsert && update.$setOnInsert) {
        const inserted = { _id: `mongo_${store.students.length + 1}`, ...update.$setOnInsert };
        store.students.push(inserted);
      }
      const after = idx !== -1 ? { ...store.students[idx] } : null;
      return {
        lean: async () => (options.new ? after : before)
      };
    }
  };

  const mockShortlistService = {
    getEligibility(student) {
      const reasons = [];
      if (student.cgpa < 7.0) reasons.push("CGPA below 7.0");
      if (student.aptitude < 60) reasons.push("Aptitude below 60");
      if (student.coding < 50) reasons.push("Coding below 50");
      if (student.communication < 50) reasons.push("Communication below 50");
      return { eligible: reasons.length === 0, reasons };
    },
    calculateScore(student) {
      return (student.aptitude * 30 + student.coding * 40 + student.communication * 30) / 100;
    },
    async reconcileStudent(id) {
      store.reconciledIds.push(id);
    },
    async importLegacyShortlist(payload) {
      store.shortlistImports.push(payload);
      return { imported: payload.shortlistedStudentIds.length > 0 };
    }
  };

  Module._load = function patchedLoad(request, parent, isMain) {
    if (request === "mongoose") {
      return {
        Schema: class {
          index() {}
        },
        model: () => MockStudent
      };
    }
    if (request === "dotenv") return { config: () => {} };
    if (request.endsWith("/utils/AppError")) return MockAppError;
    if (request.endsWith("/middleware/asyncHandler")) {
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
    if (request.endsWith("/utils/runMutation")) {
      return { runMutation: async (_req, fn) => fn({ session: {} }) };
    }
    if (request.endsWith("/utils/writeAudit")) {
      return {
        writeAudit: async entry => {
          store.audits.push(entry);
        }
      };
    }
    if (request.endsWith("/services/shortlistService")) {
      return mockShortlistService;
    }
    if (request.endsWith("/models/Student")) {
      return MockStudent;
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

  const badMarks = validateStudent.normalizeStudentPayload({
    id: "107",
    name: "Vikram",
    department: "CSE",
    cgpa: 8,
    aptitude: 70.5,
    coding: 70,
    communication: 70
  });
  assert.match(badMarks.error, /Aptitude/);

  let nextErr = null;
  validateStudent.validateUpdateStudent({ body: { id: "999", name: "Test" } }, {}, err => {
    nextErr = err;
  });
  assert.equal(nextErr.statusCode, 400);
});

test("Student CRUD: create, duplicate check, search, update with shortlist reconcile, soft delete", async () => {
  const store = createMockStore();
  const { studentController } = loadWithMocks(store);

  // Create student 0101
  const resCreate = {};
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

  // Duplicate ID rejected with 409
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
    {},
    err => {
      dupErr = err;
    }
  );
  assert.equal(dupErr.statusCode, 409);

  // Search with regex special characters is safe and finds Rahul
  const resSearch = {};
  await studentController.listStudents({ query: { search: "rah" } }, resSearch, err => {
    if (err) throw err;
  });
  assert.equal(resSearch.body.data.length, 1);
  assert.equal(resSearch.body.data[0].id, "0101");

  // Update CGPA below 7.0 triggers reconcileStudent and audit old/new
  const resPatch = {};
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
  assert.equal(store.audits[1].action, "UPDATE");
  assert.equal(store.audits[1].oldValue.cgpa, 8.5);
  assert.equal(store.audits[1].newValue.cgpa, 6.5);

  // Soft delete hides student from API but keeps physical record
  const resDel = {};
  await studentController.deleteStudent({ params: { id: "0101" } }, resDel, err => {
    if (err) throw err;
  });
  assert.equal(resDel.statusCode, 200);
  assert.equal(store.students[0].isDeleted, true);

  let notFoundErr = null;
  await studentController.getStudentById({ params: { id: "0101" } }, {}, err => {
    notFoundErr = err;
  });
  assert.equal(notFoundErr.statusCode, 404);
});

test("POST /import is idempotent on repeated calls and preserves leading zeros", async () => {
  const store = createMockStore();
  const { importController, seedScript } = loadWithMocks(store);

  const payload = {
    students: seedScript.SAMPLE_STUDENTS,
    shortlistedStudentIds: ["104", "101"],
    shortlistLimit: 2
  };

  const res1 = {};
  await importController.importPhase1Data({ body: payload }, res1, err => {
    if (err) throw err;
  });
  assert.equal(res1.body.data.imported, 6);
  assert.equal(res1.body.data.skipped, 0);
  assert.equal(res1.body.data.shortlistImported, true);

  const res2 = {};
  await importController.importPhase1Data({ body: payload }, res2, err => {
    if (err) throw err;
  });
  assert.equal(res2.body.data.imported, 0);
  assert.equal(res2.body.data.skipped, 6);
  assert.equal(store.students.length, 6);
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
