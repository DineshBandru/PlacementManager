# PlacementManager - Phase 2 Developer 3 Guide

## 📋 Document Purpose

This guide provides **complete implementation instructions** for Developer 3 to extend PlacementManager from a frontend-only application (Phase 1) to a full-stack application (Phase 2) during a 4-hour hackathon challenge.

---

## 🎯 Developer 3 Responsibilities

### Core Responsibilities
1. **Eligibility Service** - Centralized business logic for student eligibility
2. **Shortlist Service** - Atomic shortlist state management
3. **Shortlist Database Model** - MongoDB schema for shortlist persistence
4. **Shortlist API Controller** - REST endpoints for shortlist operations
5. **Shortlist Frontend Migration** - Replace localStorage with API calls
6. **Concurrency Protection** - Atomic updates for simultaneous requests
7. **Postman Collection** - Complete API documentation and testing

---

## 📁 File Ownership (STRICT)

### ✅ You MAY Create/Modify:

```
PlacementManager/
├── shortlist.html                              ← Frontend (update API calls)
├── css/shortlist.css                           ← Styles (preserve)
├── js/shortlist.js                             ← Frontend logic (API migration)
├── backend/
│   ├── models/
│   │   └── ShortlistState.js                   ← NEW: Shortlist schema
│   ├── services/
│   │   ├── eligibilityService.js               ← NEW: Eligibility logic
│   │   └── shortlistService.js                 ← NEW: Shortlist operations
│   ├── controllers/
│   │   └── shortlistController.js              ← NEW: API handlers
│   └── routes/
│       └── shortlistRoutes.js                  ← NEW: API routes
├── tests/
│   └── shortlist.test.js                       ← NEW: Test suite
└── postman/
    └── PlacementManager.json                   ← NEW: API collection
```

### ❌ You MUST NOT Modify:

```
PlacementManager/
├── index.html                                  ← Developer 1
├── students.html                               ← Developer 2
├── js/
│   ├── dashboard.js                            ← Developer 1
│   ├── students.js                             ← Developer 2
│   └── api.js                                  ← Developer 1
├── backend/
│   ├── models/Student.js                       ← Developer 2
│   ├── server.js                               ← Developer 1
│   ├── app.js                                  ← Developer 1
│   ├── middleware/                             ← Developer 1
│   └── utils/                                  ← Developer 1
├── package.json                                ← Developer 1
└── package-lock.json                           ← Developer 1
```

---

## 🔧 Phase 2 New Requirements

### Mandatory Hard Rules (All Teams)

| # | Rule | Implementation | Testing |
|---|------|----------------|---------|
| 1 | **No Double Booking** | Atomic updates/transactions | 10 simultaneous requests |
| 2 | **Safe Retries** | Idempotency-Key header | Same key twice = 1 record |
| 3 | **Audit Trail** | Log all create/update/delete | GET /auditlogs |
| 4 | **Soft Delete** | isDeleted: true | Hidden in app, visible in Compass |
| 5 | **Central Error Handling** | 400/404/409/500 with messages | Bad data, wrong IDs |
| 6 | **Migration** | Import localStorage data | Import twice = no duplicates |
| 7 | **Performance** | Unique + query indexes | explain("executionStats") |
| 8 | **Reports** | Aggregation pipeline | Show pipeline code |

---

## 📊 Data Schema

### Student Model (Owned by Developer 2)

```javascript
// backend/models/Student.js (READ ONLY for you)
const studentSchema = new mongoose.Schema({
  id: {
    type: String,              // Natural identifier (e.g., "101", "102")
    required: true,
    unique: true,
    trim: true,
    match: /^\d+$/             // Digits only
  },
  name: {
    type: String,
    required: true,
    trim: true
  },
  department: {
    type: String,
    required: true,
    uppercase: true,
    trim: true
  },
  cgpa: {
    type: Number,
    required: true,
    min: 0,
    max: 10
  },
  aptitude: {
    type: Number,
    required: true,
    min: 0,
    max: 100
  },
  coding: {
    type: Number,
    required: true,
    min: 0,
    max: 100
  },
  communication: {
    type: Number,
    required: true,
    min: 0,
    max: 100
  },
  isDeleted: {
    type: Boolean,
    default: false
  }
}, { timestamps: true });
```

**CRITICAL**: Do NOT store `eligible`, `score`, `rank` in Student model. Calculate fresh!

### ShortlistState Model (YOUR RESPONSIBILITY)

```javascript
// backend/models/ShortlistState.js (YOU CREATE THIS)
const mongoose = require('mongoose');

const shortlistStateSchema = new mongoose.Schema({
  key: {
    type: String,
    required: true,
    unique: true,
    default: 'placement-default'    // Single shortlist for now
  },
  limit: {
    type: Number,
    default: null,                  // null = unlimited
    min: 1,
    validate: {
      validator: function(v) {
        return v === null || (Number.isSafeInteger(v) && v >= 1);
      },
      message: 'Limit must be null or a positive integer'
    }
  },
  studentIds: {
    type: [String],                 // Array of natural student IDs
    default: [],
    validate: {
      validator: function(arr) {
        // Check uniqueness
        return arr.length === new Set(arr).size;
      },
      message: 'Duplicate student IDs are not allowed'
    }
  },
  revision: {
    type: Number,
    default: 0                      // For atomic concurrency control
  },
  legacyImported: {
    type: Boolean,
    default: false                  // Track if Phase 1 data was imported
  },
  isDeleted: {
    type: Boolean,
    default: false
  }
}, { timestamps: true });

// Indexes
shortlistStateSchema.index({ key: 1 }, { unique: true });

// Methods
shortlistStateSchema.methods.isFull = function() {
  if (this.limit === null) return false;
  return this.studentIds.length >= this.limit;
};

shortlistStateSchema.methods.hasStudent = function(studentId) {
  return this.studentIds.includes(studentId);
};

module.exports = mongoose.model('ShortlistState', shortlistStateSchema);
```

---

## 🧮 Eligibility Service (CENTRALIZED BUSINESS LOGIC)

```javascript
// backend/services/eligibilityService.js (YOU CREATE THIS)

const CRITERIA = Object.freeze({
  cgpa: 7.0,
  aptitude: 60,
  coding: 50,
  communication: 50
});

/**
 * Check if a student meets all eligibility criteria
 * @param {Object} student - Student object
 * @returns {Object} { eligible: Boolean, reasons: String[] }
 */
function getEligibility(student) {
  const reasons = [];
  
  if (student.cgpa < CRITERIA.cgpa) {
    reasons.push('CGPA below 7.0');
  }
  if (student.aptitude < CRITERIA.aptitude) {
    reasons.push('Aptitude below 60');
  }
  if (student.coding < CRITERIA.coding) {
    reasons.push('Coding below 50');
  }
  if (student.communication < CRITERIA.communication) {
    reasons.push('Communication below 50');
  }
  
  return {
    eligible: reasons.length === 0,
    reasons
  };
}

/**
 * Calculate performance score for eligible students
 * @param {Object} student - Student object
 * @returns {Number|null} Score or null if ineligible
 */
function calculateScore(student) {
  if (!getEligibility(student).eligible) {
    return null;
  }
  
  // Score = Aptitude × 0.30 + Coding × 0.40 + Communication × 0.30
  return (
    student.aptitude * 0.30 +
    student.coding * 0.40 +
    student.communication * 0.30
  );
}

/**
 * Get ranked eligible students
 * @param {Array} students - Array of student objects
 * @returns {Array} Ranked students with score and rank
 */
function getRankedStudents(students) {
  return students
    .filter(s => !s.isDeleted && getEligibility(s).eligible)
    .map(s => ({
      ...s.toObject ? s.toObject() : s,
      score: calculateScore(s)
    }))
    .sort((a, b) => {
      // Sort by score descending
      if (b.score !== a.score) {
        return b.score - a.score;
      }
      // Tie-break by ID ascending
      return a.id.localeCompare(b.id);
    })
    .map((s, index) => ({
      ...s,
      rank: index + 1
    }));
}

/**
 * Get ineligible students with reasons
 * @param {Array} students - Array of student objects
 * @returns {Array} Ineligible students with failure reasons
 */
function getIneligibleStudents(students) {
  return students
    .filter(s => !s.isDeleted && !getEligibility(s).eligible)
    .map(s => ({
      ...s.toObject ? s.toObject() : s,
      reasons: getEligibility(s).reasons
    }));
}

/**
 * Get MongoDB aggregation expression for eligibility
 * Used by Developer 1's dashboard aggregation pipelines
 * @returns {Object} MongoDB aggregation expression
 */
function getEligibilityExpression() {
  return {
    $and: [
      { cgpa: { $gte: CRITERIA.cgpa } },
      { aptitude: { $gte: CRITERIA.aptitude } },
      { coding: { $gte: CRITERIA.coding } },
      { communication: { $gte: CRITERIA.communication } }
    ]
  };
}

module.exports = {
  CRITERIA,
  getEligibility,
  calculateScore,
  getRankedStudents,
  getIneligibleStudents,
  getEligibilityExpression
};
```

---

## 🎲 Shortlist Service (ATOMIC OPERATIONS)

```javascript
// backend/services/shortlistService.js (YOU CREATE THIS)

const ShortlistState = require('../models/ShortlistState');
const Student = require('../models/Student');
const { getEligibility, getRankedStudents } = require('./eligibilityService');
const AppError = require('../utils/AppError');

/**
 * Get or create the default shortlist state
 * @param {Object} options - { session } for transactions
 * @returns {Object} ShortlistState document
 */
async function getOrCreateShortlistState({ session } = {}) {
  let state = await ShortlistState.findOne({ key: 'placement-default' }).session(session);
  
  if (!state) {
    state = await ShortlistState.create([{
      key: 'placement-default',
      limit: null,
      studentIds: [],
      revision: 0
    }], { session });
    state = state[0];
  }
  
  return state;
}

/**
 * Lock shortlist state for atomic update (increment revision)
 * @param {Object} options - { session } for transactions
 * @returns {Object} Locked ShortlistState document
 */
async function lockShortlistState({ session } = {}) {
  const state = await ShortlistState.findOneAndUpdate(
    { key: 'placement-default' },
    { $inc: { revision: 1 } },
    { new: true, upsert: true, session }
  );
  
  return state;
}

/**
 * Get current shortlist with student details
 * @returns {Object} { limit, count, students }
 */
async function getShortlist() {
  const state = await getOrCreateShortlistState();
  
  if (state.studentIds.length === 0) {
    return {
      limit: state.limit,
      count: 0,
      students: []
    };
  }
  
  // Get all students
  const students = await Student.find({
    id: { $in: state.studentIds },
    isDeleted: false
  });
  
  // Rank them
  const ranked = getRankedStudents(students);
  
  // Add shortlist rank
  const shortlisted = ranked.map((s, index) => ({
    ...s,
    shortlistRank: index + 1
  }));
  
  return {
    limit: state.limit,
    count: shortlisted.length,
    students: shortlisted
  };
}

/**
 * Add student to shortlist (atomic, concurrency-safe)
 * @param {String} studentId - Natural student ID
 * @param {Object} options - { session } for transactions
 * @returns {Object} Updated shortlist
 */
async function addStudent(studentId, { session } = {}) {
  // Lock shortlist state
  const state = await lockShortlistState({ session });
  
  // Check if already shortlisted
  if (state.hasStudent(studentId)) {
    throw new AppError('Student is already shortlisted', 409, 'DUPLICATE');
  }
  
  // Get student
  const student = await Student.findOne({ id: studentId, isDeleted: false }).session(session);
  
  if (!student) {
    throw new AppError('Student not found', 404, 'NOT_FOUND');
  }
  
  // Check eligibility
  const { eligible } = getEligibility(student);
  if (!eligible) {
    throw new AppError('Only eligible students can be shortlisted', 409, 'NOT_ELIGIBLE');
  }
  
  // Check capacity
  if (state.isFull()) {
    throw new AppError('Maximum shortlist limit reached', 409, 'LIMIT_REACHED');
  }
  
  // Add to shortlist
  state.studentIds.push(studentId);
  await state.save({ session });
  
  return getShortlist();
}

/**
 * Remove student from shortlist
 * @param {String} studentId - Natural student ID
 * @param {Object} options - { session } for transactions
 * @returns {Object} Updated shortlist
 */
async function removeStudent(studentId, { session } = {}) {
  const state = await lockShortlistState({ session });
  
  if (!state.hasStudent(studentId)) {
    throw new AppError('Student not in shortlist', 404, 'NOT_FOUND');
  }
  
  state.studentIds = state.studentIds.filter(id => id !== studentId);
  await state.save({ session });
  
  return getShortlist();
}

/**
 * Update shortlist limit and reconcile membership
 * @param {Number|null} limit - New limit (null = unlimited)
 * @param {Object} options - { session } for transactions
 * @returns {Object} Updated shortlist
 */
async function updateLimit(limit, { session } = {}) {
  // Validate limit
  if (limit !== null && (!Number.isSafeInteger(limit) || limit < 1)) {
    throw new AppError('Limit must be null or a positive integer', 400, 'VALIDATION_ERROR');
  }
  
  const state = await lockShortlistState({ session });
  state.limit = limit;
  
  // Reconcile if limit is reduced
  if (limit !== null && state.studentIds.length > limit) {
    // Get all shortlisted students
    const students = await Student.find({
      id: { $in: state.studentIds },
      isDeleted: false
    }).session(session);
    
    // Rank them
    const ranked = getRankedStudents(students);
    
    // Keep only top N
    const retained = ranked.slice(0, limit).map(s => s.id);
    state.studentIds = retained;
  }
  
  await state.save({ session });
  
  return getShortlist();
}

/**
 * Reconcile a student's shortlist membership after update/delete
 * Called by Developer 2 when student is modified
 * @param {String} studentId - Natural student ID
 * @param {Object} options - { session } for transactions
 */
async function reconcileStudent(studentId, { session } = {}) {
  const state = await ShortlistState.findOne({ key: 'placement-default' }).session(session);
  
  if (!state || !state.hasStudent(studentId)) {
    return; // Not shortlisted, nothing to do
  }
  
  const student = await Student.findOne({ id: studentId }).session(session);
  
  // Remove if deleted or ineligible
  if (!student || student.isDeleted || !getEligibility(student).eligible) {
    state.studentIds = state.studentIds.filter(id => id !== studentId);
    state.revision += 1;
    await state.save({ session });
  }
}

/**
 * Import legacy Phase 1 shortlist from localStorage
 * @param {Object} payload - { shortlistedStudentIds, shortlistLimit }
 * @param {Object} options - { session } for transactions
 */
async function importLegacyShortlist(payload, { session } = {}) {
  const state = await getOrCreateShortlistState({ session });
  
  // Check if already imported
  if (state.legacyImported) {
    throw new AppError('Legacy shortlist already imported', 409, 'DUPLICATE');
  }
  
  const { shortlistedStudentIds = [], shortlistLimit = null } = payload;
  
  // Remove duplicates
  const uniqueIds = [...new Set(shortlistedStudentIds)];
  
  // Validate students exist and are eligible
  const students = await Student.find({
    id: { $in: uniqueIds },
    isDeleted: false
  }).session(session);
  
  const validIds = [];
  for (const student of students) {
    if (getEligibility(student).eligible) {
      validIds.push(student.id);
    }
  }
  
  // Apply capacity if limit is set
  let finalIds = validIds;
  if (shortlistLimit !== null && validIds.length > shortlistLimit) {
    const ranked = getRankedStudents(students.filter(s => validIds.includes(s.id)));
    finalIds = ranked.slice(0, shortlistLimit).map(s => s.id);
  }
  
  // Update state
  state.studentIds = finalIds;
  state.limit = shortlistLimit;
  state.legacyImported = true;
  state.revision += 1;
  await state.save({ session });
  
  return {
    imported: finalIds.length,
    skipped: uniqueIds.length - finalIds.length,
    limit: shortlistLimit
  };
}

module.exports = {
  getOrCreateShortlistState,
  lockShortlistState,
  getShortlist,
  addStudent,
  removeStudent,
  updateLimit,
  reconcileStudent,
  importLegacyShortlist
};
```

---

## 🎮 Shortlist Controller

```javascript
// backend/controllers/shortlistController.js (YOU CREATE THIS)

const shortlistService = require('../services/shortlistService');
const eligibilityService = require('../services/eligibilityService');
const Student = require('../models/Student');
const asyncHandler = require('../utils/asyncHandler');
const AppError = require('../utils/AppError');

/**
 * GET /api/v1/eligibility
 * Get all eligible and ineligible students
 */
exports.getEligibility = asyncHandler(async (req, res) => {
  const students = await Student.find({ isDeleted: false });
  
  const eligible = eligibilityService.getRankedStudents(students);
  const ineligible = eligibilityService.getIneligibleStudents(students);
  
  res.status(200).json({
    success: true,
    data: {
      eligible,
      ineligible
    }
  });
});

/**
 * GET /api/v1/shortlist
 * Get current shortlist with student details
 */
exports.getShortlist = asyncHandler(async (req, res) => {
  const shortlist = await shortlistService.getShortlist();
  
  res.status(200).json({
    success: true,
    data: shortlist
  });
});

/**
 * POST /api/v1/shortlist
 * Add student to shortlist (with idempotency support)
 */
exports.addToShortlist = asyncHandler(async (req, res) => {
  const { id } = req.body;
  
  if (!id) {
    throw new AppError('Student ID is required', 400, 'VALIDATION_ERROR');
  }
  
  // Use Developer 1's withTransaction and idempotency middleware
  const shortlist = await req.withTransaction(async (session) => {
    return await shortlistService.addStudent(id, { session });
  });
  
  res.status(201).json({
    success: true,
    data: shortlist
  });
});

/**
 * DELETE /api/v1/shortlist/:id
 * Remove student from shortlist
 */
exports.removeFromShortlist = asyncHandler(async (req, res) => {
  const { id } = req.params;
  
  const shortlist = await req.withTransaction(async (session) => {
    return await shortlistService.removeStudent(id, { session });
  });
  
  res.status(200).json({
    success: true,
    data: shortlist
  });
});

/**
 * PATCH /api/v1/shortlist/limit
 * Update shortlist capacity limit
 */
exports.updateLimit = asyncHandler(async (req, res) => {
  const { limit } = req.body;
  
  const shortlist = await req.withTransaction(async (session) => {
    return await shortlistService.updateLimit(limit, { session });
  });
  
  res.status(200).json({
    success: true,
    data: shortlist
  });
});

module.exports = exports;
```

---

## 🛣️ Shortlist Routes

```javascript
// backend/routes/shortlistRoutes.js (YOU CREATE THIS)

const express = require('express');
const router = express.Router();
const shortlistController = require('../controllers/shortlistController');

// GET /api/v1/eligibility
router.get('/eligibility', shortlistController.getEligibility);

// GET /api/v1/shortlist
router.get('/shortlist', shortlistController.getShortlist);

// POST /api/v1/shortlist (with idempotency)
router.post('/shortlist', shortlistController.addToShortlist);

// DELETE /api/v1/shortlist/:id
router.delete('/shortlist/:id', shortlistController.removeFromShortlist);

// PATCH /api/v1/shortlist/limit
router.patch('/shortlist/limit', shortlistController.updateLimit);

module.exports = router;
```

**Note**: Developer 1 will register this router in `backend/app.js`.

---

## 🎨 Frontend Migration (shortlist.js)

Replace localStorage logic with API calls:

```javascript
// js/shortlist.js (YOU UPDATE THIS)

let currentSearchQuery = '';

/**
 * Initialize shortlist page
 */
async function initShortlist() {
  if (document.body.dataset.page !== 'shortlist') return;
  
  setupShortlistEventListeners();
  await renderShortlist();
  
  // Listen for storage events (cross-tab sync)
  window.addEventListener('storage', renderShortlist);
  window.addEventListener('pageshow', renderShortlist);
}

/**
 * Setup event listeners (ONCE, not in render loop)
 */
function setupShortlistEventListeners() {
  // Search
  document.getElementById('shortlistSearch')
    .addEventListener('input', (e) => {
      currentSearchQuery = e.target.value.trim();
      renderShortlist();
    });
  
  // Limit form
  document.getElementById('shortlistLimitForm')
    .addEventListener('submit', handleLimitSubmit);
  
  // Action buttons (event delegation)
  document.getElementById('eligibleTableBody')
    .addEventListener('click', handleShortlistAction);
  
  document.getElementById('shortlistedTableBody')
    .addEventListener('click', handleShortlistAction);
}

/**
 * Main render function - fetch data from API
 */
async function renderShortlist() {
  try {
    showLoading(true);
    
    // Fetch eligibility and shortlist data from API
    const [eligibilityData, shortlistData] = await Promise.all([
      window.api.get('/eligibility'),
      window.api.get('/shortlist')
    ]);
    
    const { eligible, ineligible } = eligibilityData;
    const { limit, count, students: shortlisted } = shortlistData;
    
    const shortlistedIds = shortlisted.map(s => s.id);
    
    // Apply search (after ranking!)
    const searchedEligible = searchStudents(eligible, currentSearchQuery);
    const searchedIneligible = searchStudents(ineligible, currentSearchQuery);
    
    // Render tables
    renderEligibleTable(searchedEligible, shortlistedIds, limit);
    renderIneligibleTable(searchedIneligible);
    renderShortlistedTable(shortlisted); // Not affected by search
    
    // Update counter
    updateShortlistCounter(count, limit);
    
    showLoading(false);
  } catch (error) {
    showLoading(false);
    showMessage(error.message || 'Failed to load shortlist data', 'danger');
  }
}

/**
 * Handle shortlist toggle (add/remove)
 */
async function handleShortlistAction(event) {
  const button = event.target.closest('button[data-action="toggle-shortlist"]');
  if (!button) return;
  
  const studentId = button.dataset.id;
  const isShortlisted = button.dataset.shortlisted === 'true';
  
  try {
    button.disabled = true;
    
    if (isShortlisted) {
      // Remove from shortlist
      await window.api.delete(`/shortlist/${studentId}`);
      showMessage('Student removed from shortlist', 'success');
    } else {
      // Add to shortlist
      await window.api.post('/shortlist', { id: studentId });
      showMessage('Student shortlisted successfully', 'success');
    }
    
    // Refresh data
    await renderShortlist();
  } catch (error) {
    button.disabled = false;
    
    if (error.code === 'LIMIT_REACHED') {
      showMessage('Maximum shortlist limit reached', 'warning');
    } else if (error.code === 'NOT_ELIGIBLE') {
      showMessage('Only eligible students can be shortlisted', 'warning');
    } else if (error.code === 'DUPLICATE') {
      showMessage('Student is already shortlisted', 'warning');
    } else {
      showMessage(error.message || 'Failed to update shortlist', 'danger');
    }
  }
}

/**
 * Handle limit form submission
 */
async function handleLimitSubmit(event) {
  event.preventDefault();
  
  const inputValue = document.getElementById('shortlistLimit').value.trim();
  const limit = inputValue === '' ? null : Number(inputValue);
  
  // Validate
  if (limit !== null && (!Number.isSafeInteger(limit) || limit < 1)) {
    showMessage('Enter a positive whole number', 'danger');
    return;
  }
  
  try {
    // Get current shortlist
    const { count } = await window.api.get('/shortlist');
    
    // Warn if reducing capacity
    if (limit !== null && count > limit) {
      const willBeRemoved = count - limit;
      const confirmMsg = `Warning: Setting limit to ${limit} will remove ${willBeRemoved} student(s) with the lowest scores. Continue?`;
      
      if (!confirm(confirmMsg)) return;
    }
    
    // Update limit
    await window.api.patch('/shortlist/limit', { limit });
    showMessage('Shortlist limit updated successfully', 'success');
    
    // Refresh data
    await renderShortlist();
  } catch (error) {
    showMessage(error.message || 'Failed to update limit', 'danger');
  }
}

/**
 * Render eligible students table
 */
function renderEligibleTable(students, shortlistedIds, limit) {
  const tbody = document.getElementById('eligibleTableBody');
  tbody.replaceChildren();
  
  if (students.length === 0) {
    const row = document.createElement('tr');
    const cell = document.createElement('td');
    cell.colSpan = 6;
    cell.textContent = 'No eligible students found';
    cell.className = 'text-center text-muted py-4';
    row.appendChild(cell);
    tbody.appendChild(row);
    return;
  }
  
  const atCapacity = limit !== null && shortlistedIds.length >= limit;
  
  students.forEach(student => {
    const row = document.createElement('tr');
    
    // Rank badge
    const rankCell = document.createElement('td');
    const rankBadge = document.createElement('span');
    rankBadge.className = 'rank-badge';
    rankBadge.textContent = student.rank;
    rankCell.appendChild(rankBadge);
    row.appendChild(rankCell);
    
    // ID, Name, Department
    ['id', 'name', 'department'].forEach(key => {
      const cell = document.createElement('td');
      cell.textContent = student[key];
      row.appendChild(cell);
    });
    
    // Score
    const scoreCell = document.createElement('td');
    scoreCell.textContent = student.score.toFixed(2);
    scoreCell.className = 'font-monospace';
    row.appendChild(scoreCell);
    
    // Action button
    const actionCell = document.createElement('td');
    const isShortlisted = shortlistedIds.includes(student.id);
    const button = createShortlistButton(student.id, isShortlisted, atCapacity);
    actionCell.appendChild(button);
    row.appendChild(actionCell);
    
    tbody.appendChild(row);
  });
}

/**
 * Create shortlist action button
 */
function createShortlistButton(studentId, isShortlisted, atCapacity) {
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.id = studentId;
  button.dataset.action = 'toggle-shortlist';
  button.dataset.shortlisted = isShortlisted;
  
  if (isShortlisted) {
    button.className = 'btn btn-outline-danger btn-sm';
    button.textContent = 'Remove';
  } else {
    button.className = 'btn btn-primary btn-sm';
    button.textContent = 'Shortlist';
    
    if (atCapacity) {
      button.disabled = true;
      button.title = 'Maximum shortlist limit reached';
    }
  }
  
  return button;
}

/**
 * Render ineligible students table
 */
function renderIneligibleTable(students) {
  const tbody = document.getElementById('rejectedTableBody');
  tbody.replaceChildren();
  
  if (students.length === 0) {
    const row = document.createElement('tr');
    const cell = document.createElement('td');
    cell.colSpan = 4;
    cell.textContent = 'No ineligible students';
    cell.className = 'text-center text-muted py-4';
    row.appendChild(cell);
    tbody.appendChild(row);
    return;
  }
  
  students.forEach(student => {
    const row = document.createElement('tr');
    
    // ID, Name, Department
    ['id', 'name', 'department'].forEach(key => {
      const cell = document.createElement('td');
      cell.textContent = student[key];
      row.appendChild(cell);
    });
    
    // Reasons
    const reasonCell = document.createElement('td');
    student.reasons.forEach(reason => {
      const badge = document.createElement('span');
      badge.className = 'status-badge badge-ineligible me-1';
      badge.textContent = reason;
      reasonCell.appendChild(badge);
    });
    row.appendChild(reasonCell);
    
    tbody.appendChild(row);
  });
}

/**
 * Render shortlisted students table
 */
function renderShortlistedTable(students) {
  const tbody = document.getElementById('shortlistedTableBody');
  tbody.replaceChildren();
  
  if (students.length === 0) {
    const row = document.createElement('tr');
    const cell = document.createElement('td');
    cell.colSpan = 6;
    cell.textContent = 'No students shortlisted yet';
    cell.className = 'text-center text-muted py-4';
    row.appendChild(cell);
    tbody.appendChild(row);
    return;
  }
  
  students.forEach(student => {
    const row = document.createElement('tr');
    
    // Shortlist Rank
    const rankCell = document.createElement('td');
    const rankBadge = document.createElement('span');
    rankBadge.className = 'rank-badge';
    rankBadge.textContent = student.shortlistRank;
    rankCell.appendChild(rankBadge);
    row.appendChild(rankCell);
    
    // ID, Name, Department
    ['id', 'name', 'department'].forEach(key => {
      const cell = document.createElement('td');
      cell.textContent = student[key];
      row.appendChild(cell);
    });
    
    // Score
    const scoreCell = document.createElement('td');
    scoreCell.textContent = student.score.toFixed(2);
    scoreCell.className = 'font-monospace';
    row.appendChild(scoreCell);
    
    // Remove button
    const actionCell = document.createElement('td');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn btn-outline-danger btn-sm';
    button.textContent = 'Remove';
    button.dataset.id = student.id;
    button.dataset.action = 'toggle-shortlist';
    button.dataset.shortlisted = 'true';
    actionCell.appendChild(button);
    row.appendChild(actionCell);
    
    tbody.appendChild(row);
  });
}

/**
 * Update shortlist counter display
 */
function updateShortlistCounter(count, limit) {
  const counter = document.getElementById('shortlistCount');
  counter.textContent = limit === null 
    ? `${count} / Unlimited`
    : `${count} / ${limit}`;
}

/**
 * Search students by ID or name
 */
function searchStudents(students, query) {
  if (!query) return students;
  
  const q = query.toLowerCase();
  return students.filter(s =>
    s.id.toLowerCase().includes(q) ||
    s.name.toLowerCase().includes(q)
  );
}

/**
 * Show loading state
 */
function showLoading(isLoading) {
  // Implement loading spinner if needed
}

// Initialize on page load
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initShortlist);
} else {
  initShortlist();
}
```

---

## 📮 Postman Collection

```json
{
  "info": {
    "name": "PlacementManager API",
    "schema": "https://schema.getpostman.com/json/collection/v2.1.0/collection.json"
  },
  "variable": [
    {
      "key": "baseUrl",
      "value": "http://localhost:5000/api/v1"
    }
  ],
  "item": [
    {
      "name": "01 - Health",
      "item": [
        {
          "name": "Health Check",
          "request": {
            "method": "GET",
            "url": "{{baseUrl}}/health"
          }
        }
      ]
    },
    {
      "name": "03 - Eligibility",
      "item": [
        {
          "name": "Get Eligibility Status",
          "request": {
            "method": "GET",
            "url": "{{baseUrl}}/eligibility"
          }
        }
      ]
    },
    {
      "name": "04 - Shortlist",
      "item": [
        {
          "name": "Get Shortlist",
          "request": {
            "method": "GET",
            "url": "{{baseUrl}}/shortlist"
          }
        },
        {
          "name": "Add to Shortlist",
          "request": {
            "method": "POST",
            "url": "{{baseUrl}}/shortlist",
            "header": [
              {
                "key": "Content-Type",
                "value": "application/json"
              }
            ],
            "body": {
              "mode": "raw",
              "raw": "{\n  \"id\": \"104\"\n}"
            }
          }
        },
        {
          "name": "Add with Idempotency Key",
          "request": {
            "method": "POST",
            "url": "{{baseUrl}}/shortlist",
            "header": [
              {
                "key": "Content-Type",
                "value": "application/json"
              },
              {
                "key": "Idempotency-Key",
                "value": "test-key-001"
              }
            ],
            "body": {
              "mode": "raw",
              "raw": "{\n  \"id\": \"101\"\n}"
            }
          }
        },
        {
          "name": "Remove from Shortlist",
          "request": {
            "method": "DELETE",
            "url": "{{baseUrl}}/shortlist/104"
          }
        },
        {
          "name": "Update Limit",
          "request": {
            "method": "PATCH",
            "url": "{{baseUrl}}/shortlist/limit",
            "header": [
              {
                "key": "Content-Type",
                "value": "application/json"
              }
            ],
            "body": {
              "mode": "raw",
              "raw": "{\n  \"limit\": 3\n}"
            }
          }
        },
        {
          "name": "Set Unlimited",
          "request": {
            "method": "PATCH",
            "url": "{{baseUrl}}/shortlist/limit",
            "header": [
              {
                "key": "Content-Type",
                "value": "application/json"
              }
            ],
            "body": {
              "mode": "raw",
              "raw": "{\n  \"limit\": null\n}"
            }
          }
        }
      ]
    },
    {
      "name": "08 - Error Cases",
      "item": [
        {
          "name": "Add Ineligible Student",
          "request": {
            "method": "POST",
            "url": "{{baseUrl}}/shortlist",
            "header": [
              {
                "key": "Content-Type",
                "value": "application/json"
              }
            ],
            "body": {
              "mode": "raw",
              "raw": "{\n  \"id\": \"103\"\n}"
            }
          }
        },
        {
          "name": "Add Nonexistent Student",
          "request": {
            "method": "POST",
            "url": "{{baseUrl}}/shortlist",
            "header": [
              {
                "key": "Content-Type",
                "value": "application/json"
              }
            ],
            "body": {
              "mode": "raw",
              "raw": "{\n  \"id\": \"999\"\n}"
            }
          }
        },
        {
          "name": "Invalid Limit",
          "request": {
            "method": "PATCH",
            "url": "{{baseUrl}}/shortlist/limit",
            "header": [
              {
                "key": "Content-Type",
                "value": "application/json"
              }
            ],
            "body": {
              "mode": "raw",
              "raw": "{\n  \"limit\": -1\n}"
            }
          }
        }
      ]
    },
    {
      "name": "09 - Concurrency Tests",
      "item": [
        {
          "name": "Concurrent Add 1",
          "request": {
            "method": "POST",
            "url": "{{baseUrl}}/shortlist",
            "header": [
              {
                "key": "Content-Type",
                "value": "application/json"
              }
            ],
            "body": {
              "mode": "raw",
              "raw": "{\n  \"id\": \"102\"\n}"
            }
          }
        },
        {
          "name": "Concurrent Add 2",
          "request": {
            "method": "POST",
            "url": "{{baseUrl}}/shortlist",
            "header": [
              {
                "key": "Content-Type",
                "value": "application/json"
              }
            ],
            "body": {
              "mode": "raw",
              "raw": "{\n  \"id\": \"102\"\n}"
            }
          }
        }
      ]
    }
  ]
}
```

---

## 🧪 Testing Checklist

### Unit Tests (Optional, if time permits)

```javascript
// tests/shortlist.test.js

const { expect } = require('chai');
const { getEligibility, calculateScore, getRankedStudents } = require('../backend/services/eligibilityService');

describe('Eligibility Service', () => {
  it('should mark eligible student correctly', () => {
    const student = {
      cgpa: 8.5,
      aptitude: 80,
      coding: 90,
      communication: 75
    };
    
    const result = getEligibility(student);
    expect(result.eligible).to.be.true;
    expect(result.reasons).to.be.empty;
  });
  
  it('should calculate score correctly', () => {
    const student = {
      cgpa: 8.5,
      aptitude: 80,
      coding: 90,
      communication: 75
    };
    
    const score = calculateScore(student);
    expect(score).to.equal(82.5); // 80*0.3 + 90*0.4 + 75*0.3
  });
  
  it('should return all failure reasons', () => {
    const student = {
      cgpa: 6.5,
      aptitude: 50,
      coding: 90,
      communication: 75
    };
    
    const result = getEligibility(student);
    expect(result.eligible).to.be.false;
    expect(result.reasons).to.have.lengthOf(2);
    expect(result.reasons).to.include('CGPA below 7.0');
    expect(result.reasons).to.include('Aptitude below 60');
  });
});
```

### Manual Testing

#### Test 1: Eligibility Calculation
```bash
GET /api/v1/eligibility

Expected:
- 4 eligible students (Sneha, Rahul, Priya, Meena)
- 2 ineligible students (Arjun, Kiran)
- Scores: Sneha=92.00, Rahul=82.50, Priya=71.00, Meena=66.00
```

#### Test 2: Shortlist Operations
```bash
# Add student
POST /api/v1/shortlist
{ "id": "104" }

# Check shortlist
GET /api/v1/shortlist
Expected: count=1, students=[Sneha]

# Remove student
DELETE /api/v1/shortlist/104

# Check shortlist
GET /api/v1/shortlist
Expected: count=0, students=[]
```

#### Test 3: Capacity Enforcement
```bash
# Set limit
PATCH /api/v1/shortlist/limit
{ "limit": 2 }

# Add 2 students
POST /api/v1/shortlist { "id": "104" }
POST /api/v1/shortlist { "id": "101" }

# Try to add 3rd (should fail)
POST /api/v1/shortlist { "id": "102" }
Expected: 409 LIMIT_REACHED
```

#### Test 4: Concurrency (CRITICAL)
```javascript
// Use Postman Runner or write a script
const requests = [];
for (let i = 0; i < 10; i++) {
  requests.push(
    fetch('http://localhost:5000/api/v1/shortlist', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: '102' })
    })
  );
}

const results = await Promise.allSettled(requests);
const successes = results.filter(r => r.status === 'fulfilled' && r.value.ok);

// Expected: Only 1 success (others get DUPLICATE or LIMIT_REACHED)
console.log('Successes:', successes.length); // Should be 1
```

#### Test 5: Idempotency
```bash
# Send same request twice with same key
POST /api/v1/shortlist
Headers: Idempotency-Key: test-key-123
{ "id": "101" }

POST /api/v1/shortlist
Headers: Idempotency-Key: test-key-123
{ "id": "101" }

# Expected: Both return same response, only 1 student added
```

---

## ⏱️ Time Plan (Developer 3)

| Minutes | Checkpoint | Tasks | Git Commit |
|---------|-----------|-------|------------|
| 0-20 | Setup | - Push Phase 1 code<br>- Create backend folder structure<br>- Design API endpoints<br>- Design ShortlistState schema | "Initial Phase 2 setup" |
| 20-50 | Models & Services | - Create ShortlistState.js<br>- Create eligibilityService.js<br>- Create shortlistService.js<br>- Test eligibility calculations | "Shortlist models and services" |
| 50-80 | Controllers & Routes | - Create shortlistController.js<br>- Create shortlistRoutes.js<br>- Test API endpoints with Postman | "Shortlist API endpoints" |
| 80-120 | Concurrency & Validation | - Implement atomic updates<br>- Add idempotency support<br>- Add error handling<br>- Test concurrent requests | "Concurrency and validation" |
| 120-150 | Frontend Migration | - Update shortlist.js with API calls<br>- Replace localStorage logic<br>- Test UI integration | "Frontend API integration" |
| 150-180 | Testing & Refinement | - Create Postman collection<br>- Run all test scenarios<br>- Fix bugs<br>- Document edge cases | "Testing and bug fixes" |
| 180-200 | Integration | - Coordinate with Dev 1 & 2<br>- Test cross-module features<br>- Verify audit trail<br>- Test migration | "Integration complete" |
| 200-220 | Documentation & PPT | - Update README<br>- Prepare demo scenarios<br>- Create PPT slides with notes | "Documentation complete" |
| 220-240 | Final Testing & Submission | - Run full test suite<br>- Verify all hard rules<br>- Final commit and push<br>- Prepare for live demo | "Final submission" |

---

## 🚨 Common Pitfalls

### Pitfall 1: Not Using Atomic Updates
```javascript
// ❌ WRONG - Race condition
const state = await ShortlistState.findOne({ key: 'placement-default' });
if (state.studentIds.length < state.limit) {
  state.studentIds.push(studentId);
  await state.save();
}

// ✅ CORRECT - Atomic update
const state = await ShortlistState.findOneAndUpdate(
  {
    key: 'placement-default',
    $where: 'this.studentIds.length < this.limit'
  },
  { $push: { studentIds: studentId }, $inc: { revision: 1 } },
  { new: true }
);
```

### Pitfall 2: Forgetting Session Parameter
```javascript
// ❌ WRONG - Not using transaction session
await shortlistService.addStudent(id);

// ✅ CORRECT - Pass session
await shortlistService.addStudent(id, { session });
```

### Pitfall 3: Storing Calculated Fields
```javascript
// ❌ WRONG - Storing score
const student = { id: '101', name: 'Rahul', score: 82.5 };
await student.save();

// ✅ CORRECT - Calculate on demand
const student = { id: '101', name: 'Rahul', cgpa: 8.5, ... };
const score = calculateScore(student); // Fresh calculation
```

---

## ✅ Acceptance Criteria

Before marking as complete, verify:

- [ ] Eligibility service calculates correctly
- [ ] Shortlist state persists in MongoDB
- [ ] Atomic concurrency protection works
- [ ] Idempotency prevents duplicate operations
- [ ] Soft delete removes students from shortlist
- [ ] Audit trail logs all shortlist changes
- [ ] Capacity enforcement works under load
- [ ] Limit reduction retains highest-scoring students
- [ ] Frontend migrated from localStorage to API
- [ ] Search preserves global rank numbers
- [ ] Shortlist table not affected by search
- [ ] Error messages are clear and consistent
- [ ] Postman collection covers all endpoints
- [ ] Concurrency test passes (10 simultaneous requests)
- [ ] Idempotency test passes (same key twice)
- [ ] No console errors on frontend
- [ ] All DOM IDs preserved from Phase 1
- [ ] Code committed at every checkpoint
- [ ] README updated with API documentation
- [ ] PPT ready with demo scenarios

---

## 📞 Integration Points with Other Developers

### Developer 1 (Shared Infrastructure)
**You need**:
- `backend/utils/AppError.js` - Custom error class
- `backend/utils/asyncHandler.js` - Async wrapper
- `backend/middleware/errorHandler.js` - Central error handling
- `backend/middleware/idempotency.js` - Idempotency support
- `backend/middleware/transaction.js` - Transaction wrapper
- `backend/middleware/audit.js` - Audit logging
- `js/api.js` - Shared Fetch utility

**You provide**:
- `eligibilityService.getEligibilityExpression()` - For dashboard aggregation
- `shortlistService.reconcileStudent()` - Called by Student CRUD

### Developer 2 (Student CRUD)
**You need**:
- `backend/models/Student.js` - Student schema
- Student CRUD endpoints working

**You provide**:
- `shortlistService.reconcileStudent(id, { session })` - Call when student updated/deleted
- `shortlistService.importLegacyShortlist()` - Called by import endpoint

---

## 📚 Additional Resources

- [Mongoose Transactions](https://mongoosejs.com/docs/transactions.html)
- [MongoDB Atomic Operations](https://docs.mongodb.com/manual/core/write-operations-atomicity/)
- [Express Error Handling](https://expressjs.com/en/guide/error-handling.html)
- [Fetch API Documentation](https://developer.mozilla.org/en-US/docs/Web/API/Fetch_API)

---

**Status**: Phase 2 Developer 3 Guide Complete

**Version**: 1.0  
**Challenge Duration**: 4 hours  
**Last Updated**: December 17, 2026

---

*Follow this guide step-by-step to successfully extend PlacementManager to full-stack. Good luck with the hackathon! 🚀*
