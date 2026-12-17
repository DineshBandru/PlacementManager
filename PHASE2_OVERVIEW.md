# PlacementManager - Phase 2 Overview

## 🎯 Challenge Summary

**Type**: 4-Hour Full-Stack Hackathon  
**Team Size**: 3-4 members  
**Objective**: Extend Phase 1 (frontend-only) to Phase 2 (full-stack with MongoDB)

---

## 🔄 What Changes from Phase 1

| Aspect | Phase 1 | Phase 2 |
|--------|---------|---------|
| **Data Storage** | LocalStorage (browser) | MongoDB (server) |
| **Business Logic** | Browser JavaScript | Express server + browser validation |
| **API** | None | REST API with Fetch |
| **Features** | 6 requirements + surprise | All Phase 1 + new requirements |
| **Backend** | None | Node.js + Express + MongoDB |

---

## 🛠️ Technology Stack

### Frontend (Preserved)
- ✅ HTML5, CSS3, Bootstrap 5
- ✅ JavaScript ES6+
- ✅ DOM manipulation
- ✅ Fetch API for API calls
- ✅ Form validation
- ❌ No React, Angular, Vue

### Backend (New)
- ✅ Node.js
- ✅ Express.js
- ✅ MongoDB with Mongoose
- ✅ REST APIs
- ✅ Middleware (error handling, logging, transactions)
- ✅ CommonJS modules (require/module.exports)
- ❌ No authentication/JWT needed

### Tools
- Git & GitHub (every member commits)
- Postman (API testing and collection)
- MongoDB Compass (data verification)

---

## 📋 Mandatory Hard Rules (30 Marks)

### Rule 1: No Double Booking (6 marks)
**Requirement**: Use atomic updates or transactions  
**Testing**: 10 simultaneous requests

```javascript
// Use findOneAndUpdate with conditions or transactions
const state = await ShortlistState.findOneAndUpdate(
  {
    key: 'placement-default',
    $expr: { $lt: [{ $size: '$studentIds' }, '$limit'] }
  },
  { $push: { studentIds: id }, $inc: { revision: 1 } },
  { new: true, session }
);
```

### Rule 2: Safe Retries (4 marks)
**Requirement**: Accept Idempotency-Key header  
**Testing**: Same key sent twice creates 1 record

```javascript
// Save key in idempotencykeys collection
POST /api/v1/shortlist
Headers: Idempotency-Key: xyz-123
Body: { "id": "104" }

// Second identical request returns cached response
```

### Rule 3: Audit Trail (4 marks)
**Requirement**: Log all create/update/delete  
**Testing**: GET /auditlogs?recordId=...

```javascript
// auditlogs collection
{
  collection: 'shortliststates',
  recordId: ObjectId('...'),
  action: 'UPDATE',
  oldValue: { studentIds: ['104'] },
  newValue: { studentIds: ['104', '101'] },
  timestamp: ISODate('...')
}
```

### Rule 4: Soft Delete (4 marks)
**Requirement**: Set isDeleted: true, exclude from lists  
**Testing**: Hidden in app, visible in Compass

```javascript
// Find query
Student.find({ isDeleted: { $ne: true } })
```

### Rule 5: Central Error Handling (3 marks)
**Requirement**: Return 400/404/409/500 with clear messages  
**Testing**: Bad data, wrong IDs

```javascript
// Error response format
{
  "success": false,
  "error": {
    "code": "NOT_ELIGIBLE",
    "message": "Only eligible students can be shortlisted"
  }
}
```

### Rule 6: Migration (3 marks)
**Requirement**: POST /import accepts localStorage data, no duplicates  
**Testing**: Import twice, verify no duplicates

```javascript
POST /api/v1/import
{
  "students": [...],
  "shortlistedStudentIds": ["104", "101"],
  "shortlistLimit": 3
}
```

### Rule 7: Performance Indexes (3 marks)
**Requirement**: Create unique index + query index  
**Testing**: explain("executionStats") with and without index

```javascript
// Unique index
studentSchema.index({ id: 1 }, { unique: true, partialFilterExpression: { isDeleted: false } });

// Query index
studentSchema.index({ department: 1, isDeleted: 1 });
```

### Rule 8: Aggregation Reports (3 marks)
**Requirement**: Use aggregation pipeline for totals/counts  
**Testing**: Show pipeline code

```javascript
const stats = await Student.aggregate([
  { $match: { isDeleted: false } },
  {
    $group: {
      _id: '$department',
      eligible: {
        $sum: {
          $cond: [
            { $and: [
              { $gte: ['$cgpa', 7.0] },
              { $gte: ['$aptitude', 60] },
              { $gte: ['$coding', 50] },
              { $gte: ['$communication', 50] }
            ]},
            1,
            0
          ]
        }
      },
      ineligible: {
        $sum: {
          $cond: [/* opposite condition */, 1, 0]
        }
      }
    }
  }
]);
```

---

## 🎯 Developer Responsibilities

### Developer 1: Shared Infrastructure & Dashboard
**Branch**: `feature/infrastructure`

**Responsibilities**:
- Express server setup (server.js, app.js)
- MongoDB connection
- Shared middleware (error, logging, audit, transactions, idempotency)
- Shared utilities (AppError, asyncHandler)
- Dashboard API and aggregation reports
- Frontend API utility (js/api.js)
- Route registration

**Files**:
- `backend/server.js`
- `backend/app.js`
- `backend/config/db.js`
- `backend/middleware/*`
- `backend/utils/*`
- `backend/controllers/dashboardController.js`
- `backend/routes/dashboardRoutes.js`
- `js/api.js`
- `index.html` (update with API calls)

### Developer 2: Student CRUD & Migration
**Branch**: `feature/students`

**Responsibilities**:
- Student model and schema
- Student CRUD APIs (GET, POST, PATCH, DELETE)
- Student search
- LocalStorage migration endpoint
- Student frontend integration
- Call Developer 3's reconcileStudent() when needed

**Files**:
- `backend/models/Student.js`
- `backend/controllers/studentController.js`
- `backend/routes/studentRoutes.js`
- `backend/controllers/importController.js`
- `students.html` (update with API calls)
- `js/students.js` (update with API calls)

### Developer 3: Eligibility & Shortlist
**Branch**: `feature/shortlist`

**Responsibilities**:
- Eligibility service (centralized business logic)
- Shortlist model and service
- Shortlist APIs (GET, POST, DELETE, PATCH)
- Atomic concurrency protection
- Shortlist frontend integration
- Postman collection

**Files**:
- `backend/models/ShortlistState.js`
- `backend/services/eligibilityService.js`
- `backend/services/shortlistService.js`
- `backend/controllers/shortlistController.js`
- `backend/routes/shortlistRoutes.js`
- `shortlist.html` (update with API calls)
- `js/shortlist.js` (update with API calls)
- `postman/PlacementManager.json`

---

## 📊 API Endpoints

### Base URL
```
/api/v1
```

### Developer 1 Endpoints
```
GET    /api/v1/health
GET    /api/v1/dashboard
GET    /api/v1/reports/departments
GET    /api/v1/auditlogs?recordId=<id>
```

### Developer 2 Endpoints
```
GET    /api/v1/students
GET    /api/v1/students/:id
POST   /api/v1/students
PATCH  /api/v1/students/:id
DELETE /api/v1/students/:id
GET    /api/v1/students?search=<query>
POST   /api/v1/import
```

### Developer 3 Endpoints
```
GET    /api/v1/eligibility
GET    /api/v1/shortlist
POST   /api/v1/shortlist
DELETE /api/v1/shortlist/:id
PATCH  /api/v1/shortlist/limit
```

---

## 📦 Project Structure

```
PlacementManager/
├── frontend/
│   ├── index.html                      # Dashboard
│   ├── students.html                   # Student management
│   ├── shortlist.html                  # Shortlist
│   ├── css/
│   │   ├── dashboard.css               # Shared styles
│   │   ├── students.css
│   │   └── shortlist.css
│   └── js/
│       ├── api.js                      # Shared Fetch utility (Dev 1)
│       ├── dashboard.js                # Dashboard logic (Dev 1)
│       ├── students.js                 # Student logic (Dev 2)
│       └── shortlist.js                # Shortlist logic (Dev 3)
├── backend/
│   ├── server.js                       # Server entry point (Dev 1)
│   ├── app.js                          # Express app (Dev 1)
│   ├── config/
│   │   └── db.js                       # MongoDB connection (Dev 1)
│   ├── models/
│   │   ├── Student.js                  # Student schema (Dev 2)
│   │   └── ShortlistState.js           # Shortlist schema (Dev 3)
│   ├── services/
│   │   ├── eligibilityService.js       # Eligibility logic (Dev 3)
│   │   └── shortlistService.js         # Shortlist logic (Dev 3)
│   ├── controllers/
│   │   ├── dashboardController.js      # Dashboard APIs (Dev 1)
│   │   ├── studentController.js        # Student CRUD (Dev 2)
│   │   ├── importController.js         # Migration (Dev 2)
│   │   └── shortlistController.js      # Shortlist APIs (Dev 3)
│   ├── routes/
│   │   ├── dashboardRoutes.js          # Dashboard routes (Dev 1)
│   │   ├── studentRoutes.js            # Student routes (Dev 2)
│   │   └── shortlistRoutes.js          # Shortlist routes (Dev 3)
│   ├── middleware/
│   │   ├── errorHandler.js             # Central error handling (Dev 1)
│   │   ├── audit.js                    # Audit logging (Dev 1)
│   │   ├── transaction.js              # Transaction wrapper (Dev 1)
│   │   └── idempotency.js              # Idempotency check (Dev 1)
│   └── utils/
│       ├── AppError.js                 # Custom error class (Dev 1)
│       └── asyncHandler.js             # Async wrapper (Dev 1)
├── postman/
│   └── PlacementManager.json           # API collection (Dev 3)
├── tests/
│   └── shortlist.test.js               # Tests (Dev 3)
├── .env.example                        # Environment template
├── .env                                # Actual credentials (not committed)
├── .gitignore
├── package.json
├── package-lock.json
└── README.md
```

---

## ⏱️ Time Plan (240 minutes)

| Minutes | Checkpoint | All Developers | Git Commit |
|---------|-----------|----------------|------------|
| 0-20 | Setup | - Push Phase 1 code<br>- Create backend structure<br>- Design API contracts<br>- Design schemas | "Initial Phase 2 setup" |
| 20-80 | CRUD APIs | - Implement models<br>- Implement CRUD controllers<br>- Test with Postman | "CRUD complete" |
| 80-120 | Hard Rules | - Add validation<br>- Error handling<br>- Audit trail<br>- Transactions | "Errors and audit" |
| 120-170 | Business Logic | - Eligibility service<br>- Shortlist service<br>- Concurrency protection<br>- Project-specific rules | "Project rules" |
| 170-200 | Frontend | - Migrate to API calls<br>- Test integration<br>- Import localStorage data | "Frontend connected" |
| 200-220 | Performance | - Add indexes<br>- Aggregation pipelines<br>- Testing<br>- Bug fixes | "Reports and indexes" |
| 220-240 | Submission | - PPT with slide notes<br>- Final testing<br>- Commit and push<br>- Prepare demo | "Final submission" |

---

## 🎓 Evaluation Criteria (100 marks)

| Area | Marks | Details |
|------|-------|---------|
| **New Project Rules** | 30 | PlacementManager-specific requirements working |
| **Hard Rules 1-8** | 30 | Concurrency, idempotency, audit, etc. |
| **REST APIs & MongoDB** | 20 | Proper CRUD, schema design, queries |
| **Phase 1 Features** | 10 | All Phase 1 functionality preserved |
| **Presentation & Demo** | 10 | PPT, live changes, teamwork, Git history |

**Important**:
- Judges test with their own inputs
- Hardcoded outputs score zero
- Each member must explain:
  - Screen → API → Route → Controller → DB → Response flow
  - Their own code
  - At least one teammate's code
  - Make a small live change

---

## 🚨 Critical Success Factors

### DO:
✅ Preserve all Phase 1 DOM IDs and functionality  
✅ Use transactions for multi-step operations  
✅ Validate on both frontend and backend  
✅ Use atomic updates for concurrency  
✅ Implement idempotency for POST requests  
✅ Log all mutations to audit trail  
✅ Create proper MongoDB indexes  
✅ Use aggregation for reports  
✅ Commit at every checkpoint  
✅ Test with concurrent requests  
✅ Document APIs in Postman  
✅ Update README with setup instructions  

### DON'T:
❌ Break existing Phase 1 features  
❌ Hardcode test data in responses  
❌ Store calculated fields (score, rank)  
❌ Use localStorage as primary storage  
❌ Implement authentication (not required)  
❌ Use React, Angular, or other frameworks  
❌ Commit credentials to Git  
❌ Force-push or rewrite Git history  
❌ Work on another developer's files  
❌ Skip testing concurrent requests  
❌ Leave console errors unfixed  
❌ Skip documentation  

---

## 🧪 Testing Strategy

### 1. Unit Tests (Optional, if time)
- Test eligibility calculations
- Test score calculations
- Test ranking logic

### 2. API Tests (Postman)
- Valid requests (200, 201)
- Invalid requests (400, 404, 409)
- Concurrent requests
- Idempotency

### 3. Integration Tests
- Frontend → API → Database
- Cross-module operations
- Migration from localStorage

### 4. Performance Tests
- Query with/without indexes
- Explain execution stats
- Response time under load

### 5. Acceptance Tests
- All hard rules working
- All Phase 1 features working
- All project-specific rules working

---

## 📝 Final Checklist

Before submission:

**Code**:
- [ ] All endpoints return correct status codes
- [ ] All endpoints return correct response format
- [ ] Validation on frontend and backend
- [ ] Error messages are clear
- [ ] No console errors
- [ ] No hardcoded values

**Hard Rules**:
- [ ] Concurrent requests don't create duplicates
- [ ] Idempotency works (same key = same response)
- [ ] Audit logs all create/update/delete
- [ ] Soft delete hides records
- [ ] Central error handler catches all errors
- [ ] Migration works without duplicates
- [ ] Indexes created and tested
- [ ] Aggregation pipeline for reports

**Integration**:
- [ ] All three pages work together
- [ ] Data persists correctly
- [ ] Cross-page navigation works
- [ ] Browser refresh preserves state
- [ ] MongoDB Atlas shows correct data

**Documentation**:
- [ ] Postman collection complete
- [ ] README updated with setup steps
- [ ] API endpoints documented
- [ ] Environment variables documented
- [ ] PPT ready with slide notes

**Git**:
- [ ] All checkpoints committed
- [ ] Each member has commits
- [ ] No credentials in repo
- [ ] Clean commit history
- [ ] Final push successful

**Demo Preparation**:
- [ ] Can explain full data flow
- [ ] Can explain own code
- [ ] Can explain teammate's code
- [ ] Can make live change
- [ ] Can handle judge's questions

---

**Good luck with the Phase 2 hackathon! 🚀**

**Remember**: 
- Work together but respect file ownership
- Communicate frequently
- Test early and often
- Commit regularly
- Ask for help when stuck
- Stay calm under time pressure
- Trust your Phase 1 implementation

**You've got this!** 💪
