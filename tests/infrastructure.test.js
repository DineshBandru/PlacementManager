"use strict";

process.env.NODE_ENV = "test";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const mongoose = require("mongoose");

const app = require("../backend/app");
const AppError = require("../backend/utils/AppError");
const asyncHandler = require("../backend/utils/asyncHandler");
const { sendSuccess } = require("../backend/utils/response");
const { mapError } = require("../backend/middleware/errorHandler");
const {
  validateDatabaseConfig,
  sanitizeErrorMessage
} = require("../backend/config/database");
const { parsePort } = require("../backend/server");
const {
  computeRequestHash,
  extractIdempotencyKey,
  reserveIdempotencyKey,
  completeIdempotencyKey,
  releaseIdempotencyKey
} = require("../backend/services/idempotencyService");
const { runMutation } = require("../backend/services/mutationService");
const { writeAudit, isValidObjectId } = require("../backend/services/auditService");
const {
  resolveEligibilityConfig,
  getDashboardData,
  getDepartmentReport
} = require("../backend/services/reportService");

async function withServer(fn) {
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  try {
    await fn(baseUrl);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

function createInMemoryIdempotencyModel() {
  const store = new Map();
  return {
    store,
    async create(doc) {
      if (store.has(doc.key)) {
        const dup = new Error("E11000 duplicate key error");
        dup.code = 11000;
        throw dup;
      }
      const saved = { ...doc };
      store.set(doc.key, saved);
      return saved;
    },
    findOne(query) {
      const record = store.get(query.key) || null;
      return {
        async lean() {
          return record ? { ...record } : null;
        }
      };
    },
    async updateOne(filter, update) {
      const record = store.get(filter.key);
      if (record && (!filter.status || record.status === filter.status)) {
        Object.assign(record, update.$set);
      }
    },
    async deleteOne(filter) {
      const record = store.get(filter.key);
      if (record && (!filter.status || record.status === filter.status)) {
        store.delete(filter.key);
      }
    }
  };
}

function createMockMongooseSessionDriver({ failOnOperation = false } = {}) {
  return {
    async startSession() {
      return {
        async withTransaction(fn) {
          if (failOnOperation) {
            throw new Error("Simulated database failure");
          }
          await fn();
        },
        async endSession() {}
      };
    }
  };
}

test("Config validation catches missing/invalid MONGODB_URI and PORT and redacts credentials", () => {
  assert.throws(() => validateDatabaseConfig({}), /Missing required environment variable: MONGODB_URI/);
  assert.throws(() => validateDatabaseConfig({ MONGODB_URI: "   " }), /Missing required environment variable: MONGODB_URI/);
  assert.throws(() => validateDatabaseConfig({ MONGODB_URI: "http://localhost" }), /Invalid MONGODB_URI format/);

  const valid = validateDatabaseConfig({ MONGODB_URI: "mongodb+srv://user:secretpass@cluster.example.net/db" });
  assert.match(valid, /^mongodb\+srv:\/\//);

  const sanitized = sanitizeErrorMessage("Failed connecting to mongodb+srv://admin:SuperSecret123@cluster0.mongodb.net/app");
  assert.equal(sanitized.includes("SuperSecret123"), false);
  assert.match(sanitized, /<redacted>@cluster0\.mongodb\.net/);

  assert.equal(parsePort(undefined), 3000);
  assert.equal(parsePort("4000"), 4000);
  assert.throws(() => parsePort("notaport"), /Invalid PORT/);
});

test("AppError, asyncHandler, sendSuccess, and errorHandler mapping follow standard contract", async () => {
  const errWithNew = new AppError("Not found", 404, "NOT_FOUND");
  const errWithoutNew = AppError("Bad input", 400, "VALIDATION_ERROR");
  assert.equal(errWithNew instanceof Error, true);
  assert.equal(errWithoutNew instanceof AppError, true);
  assert.equal(errWithoutNew.statusCode, 400);

  let capturedStatus = null;
  let capturedJson = null;
  const mockRes = {
    status(code) {
      capturedStatus = code;
      return this;
    },
    json(payload) {
      capturedJson = payload;
      return payload;
    }
  };
  sendSuccess(mockRes, { ok: true }, 201);
  assert.equal(capturedStatus, 201);
  assert.deepEqual(capturedJson, { success: true, data: { ok: true } });

  let nextErr = null;
  const wrapped = asyncHandler(async () => {
    throw new AppError("Boom", 400, "VALIDATION_ERROR");
  });
  await wrapped({}, {}, (err) => {
    nextErr = err;
  });
  assert.equal(nextErr.code, "VALIDATION_ERROR");

  assert.deepEqual(
    mapError({ name: "ValidationError", errors: { cgpa: { message: "CGPA invalid" } } }),
    { statusCode: 400, code: "VALIDATION_ERROR", message: "CGPA invalid" }
  );
  assert.deepEqual(
    mapError({ name: "CastError", path: "_id" }),
    { statusCode: 400, code: "VALIDATION_ERROR", message: 'Invalid identifier or value for field "_id".' }
  );
  assert.deepEqual(
    mapError({ code: 11000, keyPattern: { id: 1 } }),
    { statusCode: 409, code: "DUPLICATE", message: "Duplicate value for id." }
  );
  const unexpected = mapError(new Error("mongodb://user:pass@host/db internal crash"));
  assert.equal(unexpected.statusCode, 500);
  assert.equal(unexpected.code, "INTERNAL_ERROR");
  assert.equal(unexpected.message.includes("pass"), false);
});

test("HTTP infrastructure: health, HTML pages, static assets, 404s, and secret-path protection", async () => {
  await withServer(async (baseUrl) => {
    const healthRes = await fetch(`${baseUrl}/api/v1/health`);
    assert.equal(healthRes.status, 200);
    const healthJson = await healthRes.json();
    assert.equal(healthJson.success, true);
    assert.equal(healthJson.data.status, "ok");

    const rootDir = path.resolve(__dirname, "..");
    const htmlPages = ["/", "/index.html"];
    if (fs.existsSync(path.join(rootDir, "students.html"))) htmlPages.push("/students.html");
    if (fs.existsSync(path.join(rootDir, "shortlist.html"))) htmlPages.push("/shortlist.html");

    for (const page of htmlPages) {
      const res = await fetch(`${baseUrl}${page}`);
      assert.equal(res.status, 200, `Expected 200 for ${page}`);
      assert.match(res.headers.get("content-type") || "", /text\/html/);
    }

    for (const asset of ["/css/dashboard.css", "/js/api.js", "/js/dashboard.js"]) {
      const res = await fetch(`${baseUrl}${asset}`);
      assert.equal(res.status, 200, `Expected 200 for ${asset}`);
    }

    // Backend source, config, and dotfiles must NEVER be served statically
    for (const blockedPath of [
      "/backend/server.js",
      "/backend/config/database.js",
      "/.env",
      "/.env.example",
      "/package.json",
      "/.git/config"
    ]) {
      const res = await fetch(`${baseUrl}${blockedPath}`);
      assert.equal(res.status, 404, `Expected 404 for ${blockedPath}`);
      const body = await res.json();
      assert.equal(body.success, false);
      assert.equal(body.error.code, "NOT_FOUND");
    }

    // Unknown API route -> 404
    const unknownApi = await fetch(`${baseUrl}/api/v1/unknown-endpoint`);
    assert.equal(unknownApi.status, 404);
    const unknownJson = await unknownApi.json();
    assert.equal(unknownJson.error.code, "NOT_FOUND");

    // Malformed JSON body -> 400 VALIDATION_ERROR
    const badJsonRes = await fetch(`${baseUrl}/api/v1/auditlogs`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{bad-json"
    });
    assert.equal(badJsonRes.status, 400);
    const badJsonBody = await badJsonRes.json();
    assert.equal(badJsonBody.error.code, "VALIDATION_ERROR");

    // Invalid recordId in auditlogs -> 400 VALIDATION_ERROR
    const badAuditRes = await fetch(`${baseUrl}/api/v1/auditlogs?recordId=not-an-object-id`);
    assert.equal(badAuditRes.status, 400);
    const badAuditBody = await badAuditRes.json();
    assert.equal(badAuditBody.error.code, "VALIDATION_ERROR");

    // Database-backed endpoints when DB is disconnected must not return false 200 success
    if (mongoose.connection.readyState !== 1) {
      const dashRes = await fetch(`${baseUrl}/api/v1/dashboard`);
      assert.equal(dashRes.status, 503);
      const dashBody = await dashRes.json();
      assert.equal(dashBody.success, false);
      assert.equal(dashBody.error.code, "SERVICE_UNAVAILABLE");

      const reportRes = await fetch(`${baseUrl}/api/v1/reports/departments`);
      assert.equal(reportRes.status, 503);
    }
  });
});

test("Idempotency & runMutation: normal execution, replay, payload conflict, concurrency, and failure rollback", async () => {
  const model = createInMemoryIdempotencyModel();
  const mockMongoose = createMockMongooseSessionDriver();

  const idempotencyDeps = {
    extractIdempotencyKey,
    normalizeRequestPath: (req) => req.originalUrl.split("?")[0],
    computeRequestHash,
    reserveIdempotencyKey: (params) =>
      reserveIdempotencyKey(params, { IdempotencyKeyModel: model, pollIntervalMs: 10, waitTimeoutMs: 1000 }),
    completeIdempotencyKey: (params) =>
      completeIdempotencyKey(params, { IdempotencyKeyModel: model }),
    releaseIdempotencyKey: (params) =>
      releaseIdempotencyKey(params, { IdempotencyKeyModel: model })
  };

  // 1. Without key -> executes normally
  let unkeyedRuns = 0;
  const resNoKey = await runMutation(
    { method: "POST", originalUrl: "/api/v1/students", body: { id: "107" }, headers: {} },
    async ({ session }) => {
      assert.ok(session);
      unkeyedRuns += 1;
      return { statusCode: 201, data: { id: "107" } };
    },
    { mongoose: mockMongoose, idempotencyService: idempotencyDeps }
  );
  assert.equal(unkeyedRuns, 1);
  assert.equal(resNoKey.statusCode, 201);
  assert.deepEqual(resNoKey.body, { success: true, data: { id: "107" } });

  // 2. With new key + replay with different key order -> executes once, replays exact response
  let keyedRuns = 0;
  const req1 = {
    method: "POST",
    originalUrl: "/api/v1/students",
    body: { id: "108", name: "Ananya" },
    headers: { "idempotency-key": "key-108" }
  };
  const firstResult = await runMutation(
    req1,
    async () => {
      keyedRuns += 1;
      return { statusCode: 201, data: { id: "108", name: "Ananya" } };
    },
    { mongoose: mockMongoose, idempotencyService: idempotencyDeps }
  );
  assert.equal(keyedRuns, 1);
  assert.equal(firstResult.replayed, false);

  const reqReplay = {
    method: "POST",
    originalUrl: "/api/v1/students",
    body: { name: "Ananya", id: "108" },
    headers: { "idempotency-key": "key-108" }
  };
  const replayResult = await runMutation(
    reqReplay,
    async () => {
      keyedRuns += 1;
      return { statusCode: 201, data: { id: "999" } };
    },
    { mongoose: mockMongoose, idempotencyService: idempotencyDeps }
  );
  assert.equal(keyedRuns, 1);
  assert.equal(replayResult.replayed, true);
  assert.equal(replayResult.statusCode, 201);
  assert.deepEqual(replayResult.body, firstResult.body);

  // 3. Reusing key with different payload -> 409 IDEMPOTENCY_CONFLICT
  await assert.rejects(
    () =>
      runMutation(
        {
          method: "POST",
          originalUrl: "/api/v1/students",
          body: { id: "108", name: "Different" },
          headers: { "idempotency-key": "key-108" }
        },
        async () => ({ statusCode: 201, data: {} }),
        { mongoose: mockMongoose, idempotencyService: idempotencyDeps }
      ),
    (err) => err instanceof AppError && err.statusCode === 409 && err.code === "IDEMPOTENCY_CONFLICT"
  );

  // 4. Concurrent identical requests -> only 1 execution, both receive original response
  let concurrentRuns = 0;
  const concurrentReq = {
    method: "POST",
    originalUrl: "/api/v1/students",
    body: { id: "109" },
    headers: { "idempotency-key": "concurrent-key-109" }
  };
  const slowOperation = async () => {
    concurrentRuns += 1;
    await new Promise((r) => setTimeout(r, 40));
    return { statusCode: 201, data: { id: "109", created: true } };
  };
  const [c1, c2] = await Promise.all([
    runMutation(concurrentReq, slowOperation, { mongoose: mockMongoose, idempotencyService: idempotencyDeps }),
    runMutation(concurrentReq, slowOperation, { mongoose: mockMongoose, idempotencyService: idempotencyDeps })
  ]);
  assert.equal(concurrentRuns, 1);
  assert.deepEqual(c1.body, { success: true, data: { id: "109", created: true } });
  assert.deepEqual(c2.body, c1.body);
  assert.equal(c1.replayed !== c2.replayed, true);

  // 5. DB failure releases IN_PROGRESS lock and does not return false success
  const failingMongoose = createMockMongooseSessionDriver({ failOnOperation: true });
  await assert.rejects(
    () =>
      runMutation(
        {
          method: "POST",
          originalUrl: "/api/v1/students",
          body: { id: "110" },
          headers: { "idempotency-key": "fail-key-110" }
        },
        async () => ({ statusCode: 201, data: { id: "110" } }),
        { mongoose: failingMongoose, idempotencyService: idempotencyDeps }
      ),
    /Simulated database failure/
  );
  assert.equal(model.store.has("fail-key-110"), false);
});

test("Audit service validation and recursion guard", async () => {
  const skipped = await writeAudit({
    collection: "auditlogs",
    recordId: new mongoose.Types.ObjectId(),
    action: "CREATE",
    oldValue: null,
    newValue: {}
  });
  assert.equal(skipped, null);

  await assert.rejects(
    () =>
      writeAudit({
        collection: "students",
        recordId: "bad-id",
        action: "CREATE"
      }),
    (err) => err instanceof AppError && err.code === "VALIDATION_ERROR"
  );

  await assert.rejects(
    () =>
      writeAudit({
        collection: "students",
        recordId: new mongoose.Types.ObjectId(),
        action: "INVALID_ACTION"
      }),
    (err) => err instanceof AppError && err.code === "VALIDATION_ERROR"
  );

  assert.equal(isValidObjectId("507f1f77bcf86cd799439011"), true);
  assert.equal(isValidObjectId("123456789012"), false);
});

test("Shared MongoDB eligibility configuration matches Phase 1 criteria", () => {
  const { criteria, eligibilityExpr, scoreExpr } = resolveEligibilityConfig();
  assert.deepEqual(criteria, { cgpa: 7.0, aptitude: 60, coding: 50, communication: 50 });
  assert.ok(Array.isArray(eligibilityExpr.$and));
  assert.ok(scoreExpr.$divide || scoreExpr.$add);
});

test("Dashboard and department reports build MongoDB aggregation pipelines excluding isDeleted:true", async () => {
  const capturedPipelines = [];

  const mockStudentsCollection = {
    collectionName: "students",
    aggregate(pipeline) {
      capturedPipelines.push(pipeline);
      const isReport = pipeline.some(
        (stage) => stage.$facet && stage.$facet.departments && stage.$facet.summary
      );
      const isShortlistCheck = pipeline.some((stage) => stage.$count);
      return {
        async toArray() {
          if (isShortlistCheck) return [];
          if (isReport) {
            return [
              {
                summary: [{ totalStudents: 6, eligibleStudents: 4, ineligibleStudents: 2 }],
                departments: [{ department: "CSE", totalStudents: 2, eligibleStudents: 2, ineligibleStudents: 0 }]
              }
            ];
          }
          return [
            {
              summary: [{ totalStudents: 6, eligibleStudents: 4, ineligibleStudents: 2 }],
              rankedStudents: [{ id: "104", name: "Sneha", department: "CSE", score: 92 }],
              ineligibleStudentList: [{ id: "103", name: "Arjun", department: "CSM", reasons: ["CGPA below 7.0"] }],
              departmentStats: [{ department: "CSE", eligible: 2, ineligible: 0 }]
            }
          ];
        }
      };
    }
  };

  const mockMongoose = {
    models: {
      Student: { collection: mockStudentsCollection }
    },
    connection: {
      readyState: 1,
      db: {
        collection() {
          return mockStudentsCollection;
        },
        listCollections() {
          return {
            async toArray() {
              return [{ name: "students" }];
            }
          };
        }
      }
    }
  };

  const dash = await getDashboardData({ mongoose: mockMongoose });
  assert.equal(dash.totalStudents, 6);
  assert.equal(dash.eligibleStudents, 4);
  assert.equal(dash.ineligibleStudents, 2);
  assert.equal(dash.rankedStudents[0].rank, 1);
  assert.equal(dash.rankedStudents[0].id, "104");

  const report = await getDepartmentReport({ mongoose: mockMongoose });
  assert.equal(report.summary.totalStudents, 6);
  assert.equal(report.departments[0].department, "CSE");

  // Verify required aggregation stages ($match excluding deleted, $addFields, $facet with $group/$sum/$avg/$sort/$project)
  const mainDashPipeline = capturedPipelines[0];
  assert.deepEqual(mainDashPipeline[0], { $match: { isDeleted: { $ne: true } } });
  assert.ok(mainDashPipeline[1].$addFields);
  assert.ok(mainDashPipeline[2].$facet);

  const reportPipeline = capturedPipelines[2];
  assert.deepEqual(reportPipeline[0], { $match: { isDeleted: { $ne: true } } });
  assert.ok(reportPipeline[1].$addFields);
  assert.ok(reportPipeline[2].$facet.departments.some((s) => s.$group && s.$group.averageCgpa.$avg));
  assert.ok(reportPipeline[2].$facet.departments.some((s) => s.$sort));
  assert.ok(reportPipeline[2].$facet.departments.some((s) => s.$project));
});
