# PlacementManager — Phase 2 (Express + MongoDB + Aggregation + Audit + Idempotency)

Campus Placement Eligibility, Analytics & Shortlisting System built with Node.js, Express, MongoDB/Mongoose, Bootstrap 5.3.3, and Vanilla JavaScript.

---

## 1. Quick Start

### Prerequisites
- Node.js >= 18.11 (tested on Node 24)
- MongoDB Atlas or MongoDB Replica Set URI (required for Mongoose transactions)

### Setup
1. Install dependencies:
   ```bash
   npm install
   ```
2. Create `.env` from `.env.example` and provide your MongoDB connection string:
   ```env
   PORT=3000
   NODE_ENV=development
   MONGODB_URI=mongodb+srv://<username>:<password>@<cluster>.mongodb.net/placementmanager?retryWrites=true&w=majority
   ```
3. Seed sample data (implemented by Developer 2 at `backend/seeds/seed.js`):
   ```bash
   npm run seed
   ```
4. Start the server:
   ```bash
   npm start
   # or for auto-reload during development:
   npm run dev
   ```
5. Run tests:
   ```bash
   npm test
   ```

The server validates `MONGODB_URI`, connects to MongoDB first, and only begins listening after a successful database connection.

---

## 2. Folder Ownership & Architecture (Phase 2)

```text
PlacementManager/
├── index.html                           # Dev 1: Analytics Dashboard
├── students.html                        # Dev 2: Student Management
├── shortlist.html                       # Dev 3: Eligibility & Shortlisting
├── css/
│   ├── dashboard.css                    # Dev 1: Shared CSS + Dashboard styles
│   ├── DEVELOPER2_students.css          # Dev 2
│   └── shortlist.css                    # Dev 3
├── js/
│   ├── api.js                           # Dev 1: Shared Fetch API client (window.api)
│   ├── dashboard.js                     # Dev 1: Shared UI helpers + API-driven dashboard
│   ├── DEVELOPER2_students.js           # Dev 2
│   └── shortlist.js                     # Dev 3
├── backend/
│   ├── server.js                        # Dev 1: Env load, DB connect, server startup
│   ├── app.js                           # Dev 1: Express app, static whitelist, middleware, 404
│   ├── config/
│   │   └── database.js                  # Dev 1: MONGODB_URI validation & Mongoose connect
│   ├── models/
│   │   ├── AuditLog.js                  # Dev 1: auditlogs collection
│   │   └── IdempotencyKey.js            # Dev 1: idempotencykeys collection (unique key)
│   ├── middleware/
│   │   ├── errorHandler.js              # Dev 1: Standardized error mapping
│   │   ├── requestLogger.js             # Dev 1: HTTP request logging
│   │   └── idempotency.js               # Dev 1: Idempotency-Key validation & replay
│   ├── services/
│   │   ├── auditService.js              # Dev 1: writeAudit & getAuditLogs
│   │   ├── idempotencyService.js        # Dev 1: Atomic key reservation & request hashing
│   │   ├── mutationService.js           # Dev 1: runMutation (transactions + idempotency)
│   │   └── reportService.js             # Dev 1: MongoDB aggregation dashboard & dept reports
│   ├── controllers/
│   │   ├── dashboardController.js       # Dev 1
│   │   └── auditController.js           # Dev 1
│   ├── routes/
│   │   ├── index.js                     # Dev 1: Root /api/v1 router + Dev 2/3 integration
│   │   ├── dashboardRoutes.js           # Dev 1
│   │   └── auditRoutes.js               # Dev 1
│   └── utils/
│       ├── AppError.js                  # Dev 1
│       ├── asyncHandler.js              # Dev 1
│       └── response.js                  # Dev 1
├── tests/
│   └── infrastructure.test.js           # Dev 1: Infrastructure acceptance tests
├── .env.example
├── .gitignore
├── package.json
└── package-lock.json
```

---

## 3. Published Contracts for Developers 2 & 3

### A. Error, Async & Response Utilities
- `AppError(message, statusCode, code)` (`backend/utils/AppError.js`)
- `asyncHandler(handler)` (`backend/utils/asyncHandler.js`)
- `sendSuccess(res, data, statusCode = 200)` (`backend/utils/response.js`)

Standard JSON envelopes:
```json
// Success
{ "success": true, "data": ... }

// Error
{ "success": false, "error": { "code": "VALIDATION_ERROR", "message": "..." } }
```

Automatic error mappings in `errorHandler`:
- Mongoose `ValidationError` -> `400 VALIDATION_ERROR`
- Malformed ObjectId / `CastError` -> `400 VALIDATION_ERROR`
- Missing resource (`AppError(..., 404, "NOT_FOUND")`) -> `404 NOT_FOUND`
- Unique index conflict (`11000`) -> `409 DUPLICATE`
- Unexpected error -> `500 INTERNAL_ERROR` (never leaks stack traces or credentials)

### B. Transactional Mutations & Idempotency (`backend/services/mutationService.js`)
All `POST` (and mutating) endpoints should use `runMutation`:
```js
const { runMutation } = require("../services/mutationService");
const { writeAudit } = require("../services/auditService");

const createStudent = asyncHandler(async (req, res) => {
  const { statusCode, body } = await runMutation(req, async ({ session }) => {
    const [student] = await Student.create([req.body], { session });

    await writeAudit({
      collection: "students",
      recordId: student._id,
      action: "CREATE",
      oldValue: null,
      newValue: student.toObject(),
      session
    });

    return {
      statusCode: 201,
      data: student
    };
  });

  return res.status(statusCode).json(body);
});
```
Important rules:
1. Pass `{ session }` to every Mongoose/MongoDB operation inside the `runMutation` callback.
2. `runMutation` automatically handles optional `Idempotency-Key` headers (atomic reservation, concurrency protection, identical replay, and `409 IDEMPOTENCY_CONFLICT` on mismatched payloads).
3. `session.withTransaction` provides built-in MongoDB transaction retry handling.

### C. Audit Logging (`backend/services/auditService.js`)
```js
await writeAudit({
  collection: "students", // "students" | "shortlists" | etc.
  recordId: doc._id,      // MongoDB ObjectId of modified document
  action: "UPDATE",       // "CREATE" | "UPDATE" | "DELETE"
  oldValue: previousDoc,  // null for CREATE
  newValue: updatedDoc,   // null when not applicable
  session                 // transaction session
});
```

### D. Route Registration (`backend/routes/index.js`)
`backend/routes/index.js` is mounted at `/api/v1` and automatically mounts:
- `backend/routes/studentRoutes.js` at `/api/v1/students` (Developer 2)
- `backend/routes/shortlistRoutes.js` at `/api/v1/shortlist` (Developer 3)

### E. Shared Frontend API Utility (`js/api.js`) & Obsolete Phase 1 Functions
Include `<script src="js/api.js?v=2"></script>` before page scripts in `students.html` and `shortlist.html`:
```js
await window.api.get("/api/v1/students");
await window.api.post("/api/v1/students", payload, { idempotencyKey });
await window.api.patch(`/api/v1/students/${id}`, payload);
await window.api.delete(`/api/v1/students/${id}`);
```

**Obsolete synchronous Phase 1 functions removed from `js/dashboard.js`:**
Developers 2 and 3 must replace calls to these removed LocalStorage/client-engine functions with `window.api` calls to their backend endpoints:
- `initStorage`, `getStudents`, `saveStudents`, `getShortlistedIds`, `saveShortlistedIds`, `getShortlistLimit`
- `getEligibility`, `calculateScore`, `getRankedStudents`, `getIneligibleStudents`, `getDepartmentStats`, `searchStudents`
- `getRankedShortlist`, `reconcileShortlist`, `toggleShortlist`, `setShortlistLimit`

**Retained shared UI helpers in `js/dashboard.js`:**
- `renderCommonUI()`
- `showMessage(message, type)`
- `appendTextRow(tbody, values)`
- `setCount(elementId, value)`
- `renderEmptyState(tbody, message, colSpan)`

---

## 4. Developer 1 API Endpoints

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/v1/health` | Server & database health status |
| `GET` | `/api/v1/dashboard` | Live MongoDB dashboard counts, ranked eligible students, ineligible reasons, department stats |
| `GET` | `/api/v1/reports/departments` | MongoDB aggregation pipeline report for overall and department-wise counts & averages |
| `GET` | `/api/v1/auditlogs` | Chronological audit logs (`?recordId=<mongodb-id>` optional filter) |

---

## 5. Dependencies Required by All Developers
Installed in `package.json`:
- `express` (`^4.21.2`)
- `mongoose` (`^8.9.5`)
- `dotenv` (`^16.4.7`)
