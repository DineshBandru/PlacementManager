# PlacementManager - System Prompt for Future Implementations

## 📋 Document Purpose

This document serves as a **comprehensive system prompt** for AI assistants, developers, or automated tools working on future enhancements to the PlacementManager system. It explains the **core architecture, design patterns, contracts, and implementation guidelines** that must be preserved for system integrity.

---

## 🎯 System Overview

**PlacementManager** is a frontend-only campus placement eligibility and shortlisting system built for a 120-minute team challenge involving three developers.

### Core Principles
1. **No Backend**: All data persists in browser `localStorage`
2. **Vanilla JavaScript**: No frameworks (React, Angular, Vue)
3. **Shared Business Logic**: One source of truth for calculations
4. **Contract-Driven**: Fixed DOM IDs and function signatures
5. **Safe Rendering**: XSS prevention through `textContent`
6. **Event Delegation**: Performance-optimized event handling

---

## 🏗️ System Architecture

### Three-Page Structure

```
┌─────────────────────────────────────────────────────────────┐
│                     PlacementManager                        │
├─────────────────────────────────────────────────────────────┤
│                                                             │
│  ┌──────────────────┐  ┌──────────────────┐  ┌──────────┐ │
│  │   index.html     │  │  students.html   │  │shortlist │ │
│  │   Dashboard      │  │  Student Mgmt    │  │  .html   │ │
│  │  (Developer 1)   │  │  (Developer 2)   │  │ (Dev 3)  │ │
│  └────────┬─────────┘  └────────┬─────────┘  └────┬─────┘ │
│           │                     │                  │        │
│           └─────────────────────┴──────────────────┘        │
│                             ↓                               │
│                   ┌─────────────────────┐                   │
│                   │   dashboard.js      │                   │
│                   │  SHARED FUNCTIONS   │                   │
│                   │  - Storage API      │                   │
│                   │  - Eligibility      │                   │
│                   │  - Ranking          │                   │
│                   │  - Shortlist Mgmt   │                   │
│                   │  - Search           │                   │
│                   │  - UI Helpers       │                   │
│                   └─────────────────────┘                   │
│                             ↓                               │
│                   ┌─────────────────────┐                   │
│                   │    localStorage     │                   │
│                   │  - students[]       │                   │
│                   │  - shortlisted[]    │                   │
│                   │  - limit (number)   │                   │
│                   └─────────────────────┘                   │
│                                                             │
└─────────────────────────────────────────────────────────────┘
```

---

## 📦 Data Contract (IMMUTABLE)

### Storage Keys

```javascript
const KEYS = Object.freeze({
  students: "placementmanager_students",
  shortlisted: "placementmanager_shortlisted",
  limit: "placementmanager_shortlist_limit"
});
```

### Student Record Schema

```typescript
interface Student {
  id: string;              // Numeric digits only, unique, can have leading zeros
  name: string;            // Any non-empty string
  department: string;      // Uppercase (e.g., "CSE", "ECE")
  cgpa: number;            // 0-10, can be decimal
  aptitude: number;        // 0-100, integer
  coding: number;          // 0-100, integer
  communication: number;   // 0-100, integer
}
```

**CRITICAL RULES**:
- ❌ NEVER store `eligible`, `score`, `rank`, or `reasons` in student records
- ✅ ALWAYS calculate these properties fresh from current data
- ❌ NEVER modify the student object schema
- ✅ ALWAYS use exact property names (case-sensitive)

### Why No Calculated Fields in Storage?

**Problem**: If you store `score` and `rank`, they become stale when:
- Another page adds a new student
- Eligibility criteria change
- Data is imported/exported

**Solution**: Calculate on demand from source data.

```javascript
// ❌ WRONG - Stale data risk
const student = {
  id: "101",
  name: "Rahul",
  score: 82.5,    // This becomes stale!
  rank: 2         // This becomes wrong when students are added!
};

// ✅ CORRECT - Always fresh
const student = {
  id: "101",
  name: "Rahul",
  cgpa: 8.5,
  aptitude: 80,
  coding: 90,
  communication: 75
};
// Calculate score when needed:
const score = calculateScore(student);  // Always accurate
```

---

## 🧮 Business Logic (CENTRALIZED)

### Eligibility Criteria (FROZEN)

```javascript
const CRITERIA = Object.freeze({
  cgpa: 7.0,          // Minimum CGPA
  aptitude: 60,       // Minimum aptitude score
  coding: 50,         // Minimum coding score
  communication: 50   // Minimum communication score
});
```

**All four conditions must pass**. CGPA is **NOT** part of the performance score.

### Performance Score Formula

```javascript
// Score = Aptitude × 0.30 + Coding × 0.40 + Communication × 0.30
function calculateScore(student) {
  if (!getEligibility(student).eligible) return null;
  return (
    student.aptitude * 0.30 +
    student.coding * 0.40 +
    student.communication * 0.30
  );
}
```

**Why this formula?**
- Coding weighted highest (40%) - most critical for placements
- Aptitude and Communication balanced (30% each)
- CGPA is a gate, not a weight (you're either eligible or not)

### Ranking Algorithm

```javascript
function getRankedStudents(students = getStudents()) {
  return students
    .filter(s => getEligibility(s).eligible)        // 1. Only eligible
    .map(s => ({ ...s, score: calculateScore(s) })) // 2. Add score
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;  // 3. Sort by score DESC
      return a.id.localeCompare(b.id);                     // 4. Tie-break by ID ASC
    })
    .map((s, index) => ({ ...s, rank: index + 1 })); // 5. Assign rank 1, 2, 3...
}
```

**Tie-Breaking Rule**: If two students have the same score, rank by ID lexicographically ascending. This ensures **deterministic ranking** (same input always produces same output).

**Example**:
- Student A: ID="101", Score=82.5
- Student B: ID="102", Score=82.5
- Result: A ranks before B (101 < 102)

---

## 🎲 Shortlist Management

### Core Functions

#### 1. Toggle Shortlist

```javascript
function toggleShortlist(id) {
  const ids = getShortlistedIds();
  
  // REMOVE case
  if (ids.includes(id)) {
    saveShortlistedIds(ids.filter(x => x !== id));
    return { ok: true, message: "Student removed from shortlist." };
  }
  
  // ADD case - validate first
  const student = getStudents().find(s => s.id === id);
  
  // Guard 1: Student must exist
  if (!student) {
    return { ok: false, message: "Student not found." };
  }
  
  // Guard 2: Student must be eligible
  if (!getEligibility(student).eligible) {
    return { ok: false, message: "Only eligible students can be shortlisted." };
  }
  
  // Guard 3: Must not exceed capacity
  const limit = getShortlistLimit();
  if (limit !== null && ids.length >= limit) {
    return { ok: false, message: "Maximum shortlist limit reached." };
  }
  
  // All guards passed - add to shortlist
  saveShortlistedIds([...ids, id]);
  return { ok: true, message: "Student shortlisted successfully." };
}
```

**Why Three Guards?**
- Prevents invalid data
- Enforces business rules at the API level
- UI cannot bypass validation (even with dev tools)

#### 2. Set Limit and Reconcile

```javascript
function setShortlistLimit(limit) {
  // Validate
  if (limit !== null && (!Number.isSafeInteger(limit) || limit < 1)) {
    return { ok: false, message: "Enter a positive whole number." };
  }
  
  // Save and reconcile
  localStorage.setItem(KEYS.limit, JSON.stringify(limit));
  reconcileShortlist();
  
  return { ok: true, message: "Shortlist limit updated and students re-ranked." };
}

function reconcileShortlist() {
  const limit = getShortlistLimit();
  const ranked = getRankedShortlist();  // Current shortlist, scored and sorted
  
  // If no limit, keep all
  if (limit === null) return;
  
  // Otherwise, keep only top N highest-scoring
  const retained = ranked.slice(0, limit);
  saveShortlistedIds(retained.map(s => s.id));
}
```

**Reconciliation Scenario**:
```
Current shortlist (4 students):
  104: Sneha  - 92.00
  101: Rahul  - 82.50
  102: Priya  - 71.00
  106: Meena  - 66.00

User sets limit to 2
        ↓
reconcileShortlist() runs
        ↓
Sorts by score, takes top 2:
  104: Sneha  - 92.00
  101: Rahul  - 82.50
        ↓
Saves: ["104", "101"]
        ↓
Priya and Meena return to eligible table
```

#### 3. Ranked Shortlist (Re-ranking)

```javascript
function getRankedShortlist() {
  const ids = new Set(getShortlistedIds());
  
  return getRankedStudents()                      // All eligible, with global rank
    .filter(s => ids.has(s.id))                   // Only shortlisted
    .map((s, index) => ({
      ...s,
      shortlistRank: index + 1                    // Re-rank from 1 to N
    }));
}
```

**Why Re-rank?**
- Global rank can be 1, 5, 7, 12 (if you skip some)
- Shortlist rank should always be 1, 2, 3, 4 (sequential)
- Makes it easier for coordinators to understand priority

---

## 🔍 Search Implementation

### Key Principle: Search After Ranking

```javascript
// ✅ CORRECT ORDER
function renderShortlist() {
  const rankedEligible = getRankedStudents();           // Step 1: Rank (global)
  const searchedEligible = searchStudents(              // Step 2: Search (filter)
    rankedEligible,
    currentSearchQuery
  );
  renderTable(searchedEligible);                        // Step 3: Display
}
```

**Why this order?**

```
❌ WRONG: Search then Rank
─────────────────────────
Students: Sneha (Rank 1), Rahul (Rank 2), Priya (Rank 3)
Search "Rahul" → [Rahul]
Rank → Rahul becomes Rank 1
Display: "Rank 1: Rahul"
Problem: Rank number changed! Confusing for users.

✅ CORRECT: Rank then Search
────────────────────────────
Students: Sneha, Rahul, Priya
Rank → Sneha (1), Rahul (2), Priya (3)
Search "Rahul" → [Rahul with rank=2]
Display: "Rank 2: Rahul"
Benefit: Rank preserved! User sees global position.
```

### Search Function

```javascript
function searchStudents(students, query) {
  if (!query || query.trim() === "") return students;
  
  const q = query.trim().toLowerCase();
  
  return students.filter(s =>
    s.id.toLowerCase().includes(q) ||
    s.name.toLowerCase().includes(q)
  );
}
```

**Search Applies To**:
- ✅ Eligible students table
- ✅ Ineligible students table
- ❌ Shortlisted students table (always shows full shortlist)

---

## 🎨 DOM Manipulation (SAFE PATTERNS)

### XSS Prevention

```javascript
// ❌ DANGEROUS - User input can execute scripts
cell.innerHTML = `<span>${student.name}</span>`;
// If name = "<script>alert('XSS')</script>", code executes!

// ✅ SAFE - User input treated as text
const span = document.createElement("span");
span.textContent = student.name;
cell.appendChild(span);
// Script tags displayed as text, not executed
```

**Rule**: NEVER use `innerHTML` with user-provided data.

### Efficient Table Rendering

```javascript
function renderTable(students) {
  const tbody = document.getElementById("tableBody");
  
  // Clear efficiently
  tbody.replaceChildren();
  
  // Check empty state
  if (students.length === 0) {
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = 6;
    cell.textContent = "No students found";
    cell.className = "text-center text-muted";
    row.appendChild(cell);
    tbody.appendChild(row);
    return;
  }
  
  // Render each student
  students.forEach(student => {
    const row = document.createElement("tr");
    
    // Create cells with textContent (safe)
    ["rank", "id", "name", "department", "score"].forEach(key => {
      const cell = document.createElement("td");
      cell.textContent = key === "score"
        ? student[key].toFixed(2)
        : student[key];
      row.appendChild(cell);
    });
    
    // Action button
    const actionCell = document.createElement("td");
    const button = createActionButton(student.id);
    actionCell.appendChild(button);
    row.appendChild(actionCell);
    
    tbody.appendChild(row);
  });
}
```

---

## ⚡ Event Delegation Pattern

### Why Event Delegation?

**Problem with Direct Listeners**:
```javascript
// ❌ BAD - Creates N listeners every render
function renderTable(students) {
  students.forEach(student => {
    const button = document.createElement("button");
    button.addEventListener("click", () => {  // NEW listener each time
      toggleShortlist(student.id);
    });
    tbody.appendChild(button);
  });
}
// Memory leak! Old listeners never removed.
// If you render 100 times, you have 100 × N listeners!
```

**Solution with Event Delegation**:
```javascript
// ✅ GOOD - ONE listener for all buttons
// Setup ONCE during page initialization
function setupEventListeners() {
  document.getElementById("eligibleTableBody")
    .addEventListener("click", handleShortlistAction);
}

// Handler checks if click was on a button
function handleShortlistAction(event) {
  const button = event.target.closest('button[data-action="toggle-shortlist"]');
  if (!button) return;  // Click was on something else, ignore
  
  toggleShortlist(button.dataset.id);
  renderShortlist();
}

// Render creates buttons with data attributes
function createButton(studentId) {
  const button = document.createElement("button");
  button.dataset.id = studentId;
  button.dataset.action = "toggle-shortlist";
  button.textContent = "Shortlist";
  return button;
}
```

**Benefits**:
- ONE listener, not N
- Works for dynamically added buttons
- No memory leaks
- Better performance

---

## 🎯 DOM ID Contract (FROZEN)

### Why Fixed DOM IDs?

**Team Coordination**: Three developers work in parallel. If Developer 3 expects `#eligibleTableBody` but Developer 1 creates `#eligibleTable`, integration breaks.

**Testing**: Automated tests rely on stable selectors.

**Documentation**: READMEs reference exact IDs.

### Shortlist Page IDs

| Component | DOM ID | NEVER CHANGE |
|-----------|--------|--------------|
| Search input | `shortlistSearch` | 🔒 |
| Limit form | `shortlistLimitForm` | 🔒 |
| Limit input | `shortlistLimit` | 🔒 |
| Apply button | `applyLimitBtn` | 🔒 |
| Counter | `shortlistCount` | 🔒 |
| Eligible tbody | `eligibleTableBody` | 🔒 |
| Ineligible tbody | `rejectedTableBody` | 🔒 |
| Shortlisted tbody | `shortlistedTableBody` | 🔒 |
| Message area | `pageMessage` | 🔒 |

**If you need a new element**, add it with a NEW ID. Don't repurpose existing IDs.

---

## 🎨 Design System

### CSS Architecture

```
css/
├── dashboard.css       # Shared by all pages (Developer 1)
│   ├── CSS variables
│   ├── Reset/normalize
│   ├── Common components (buttons, cards, tables)
│   └── Navbar/footer
├── students.css        # Page-specific overrides (Developer 2)
└── shortlist.css       # Page-specific overrides (Developer 3)
```

### CSS Variables (FROZEN)

```css
:root {
  --primary: #2563EB;         /* Blue - primary actions */
  --primary-hover: #1D4ED8;   /* Darker blue - hover state */
  --navbar: #0F172A;          /* Dark slate - navbar/footer */
  --background: #F8FAFC;      /* Light gray - page background */
  --surface: #FFFFFF;         /* White - cards/tables */
  --text: #1F2937;            /* Dark gray - main text */
  --muted: #64748B;           /* Medium gray - secondary text */
  --border: #E2E8F0;          /* Light gray - borders */
  --success: #15803D;         /* Green - eligible/success */
  --success-bg: #DCFCE7;      /* Light green - badges */
  --danger: #B91C1C;          /* Red - ineligible/error */
  --danger-bg: #FEE2E2;       /* Light red - badges */
  --warning: #92400E;         /* Brown - warnings */
  --warning-bg: #FEF3C7;      /* Light yellow - warnings */
}
```

**Why CSS Variables?**
- Consistent colors across all pages
- Easy theme changes (just update root)
- Semantic naming (`--primary`, not `--blue`)

### Component Patterns

#### 1. Statistic Card
```html
<div class="col-12 col-md-4">
  <div class="app-card h-100">
    <div class="stat-value">42</div>
    <div class="stat-label">Total Students</div>
  </div>
</div>
```

#### 2. Status Badge
```html
<span class="status-badge badge-eligible">Eligible</span>
<span class="status-badge badge-ineligible">CGPA below 7.0</span>
```

#### 3. Rank Badge
```html
<span class="rank-badge">1</span>
```

---

## 📱 Responsive Design Strategy

### Mobile-First Breakpoints

```css
/* Base: Mobile (< 768px) */
.app-container {
  padding: 16px;
}

/* Tablet (≥ 768px) */
@media (min-width: 768px) {
  .app-container {
    padding: 24px;
  }
}

/* Desktop (≥ 992px) */
@media (min-width: 992px) {
  .app-card {
    padding: 32px;
  }
}
```

### Table Responsiveness

```html
<div class="table-responsive">
  <table class="table table-hover">
    <!-- Scrolls horizontally on mobile -->
  </table>
</div>
```

---

## 🔄 Cross-Page Synchronization

### Storage Events

```javascript
// Listen for changes from other tabs/pages
window.addEventListener("storage", (event) => {
  if (event.key?.startsWith("placementmanager_")) {
    renderShortlist();  // Re-render when data changes
  }
});

// Listen for back/forward navigation
window.addEventListener("pageshow", (event) => {
  renderShortlist();  // Always render fresh data
});
```

**Why Both Events?**
- `storage`: Same origin, different tab
- `pageshow`: Same tab, back button

---

## 🧪 Testing Strategy

### Unit Test Example (Pseudo-code)

```javascript
describe("toggleShortlist", () => {
  it("should reject ineligible students", () => {
    const result = toggleShortlist("103");  // Arjun (CGPA = 6.8)
    expect(result.ok).toBe(false);
    expect(result.message).toContain("eligible");
  });
  
  it("should respect capacity limit", () => {
    setShortlistLimit(2);
    toggleShortlist("104");  // Sneha
    toggleShortlist("101");  // Rahul
    
    const result = toggleShortlist("102");  // Priya
    expect(result.ok).toBe(false);
    expect(result.message).toContain("limit");
  });
  
  it("should allow removal at capacity", () => {
    setShortlistLimit(1);
    toggleShortlist("104");  // Add Sneha
    
    const result = toggleShortlist("104");  // Remove Sneha
    expect(result.ok).toBe(true);
  });
});
```

### Manual Testing Checklist

✅ Initial page load without errors  
✅ Tables render with sample data  
✅ Search filters correct tables  
✅ Shortlist toggle works  
✅ Capacity enforcement works  
✅ Limit reduction warning appears  
✅ Browser refresh preserves state  
✅ Cross-page navigation works  
✅ No console errors  
✅ Responsive on mobile  

---

## 🚨 Common Pitfalls and Solutions

### Pitfall 1: Storing Calculated Fields

```javascript
// ❌ WRONG
const student = { id: "101", score: 82.5, rank: 2 };
saveStudents([student]);
// Problem: Score and rank become stale

// ✅ CORRECT
const student = { id: "101", cgpa: 8.5, aptitude: 80, coding: 90, communication: 75 };
saveStudents([student]);
const score = calculateScore(student);  // Always fresh
```

### Pitfall 2: Event Listener Memory Leaks

```javascript
// ❌ WRONG
function renderTable(students) {
  students.forEach(student => {
    button.addEventListener("click", handler);  // Memory leak!
  });
}

// ✅ CORRECT
setupEventListeners();  // Call ONCE during init
tbody.addEventListener("click", delegateHandler);  // ONE listener
```

### Pitfall 3: XSS Vulnerability

```javascript
// ❌ DANGEROUS
cell.innerHTML = `<span>${student.name}</span>`;

// ✅ SAFE
const span = document.createElement("span");
span.textContent = student.name;
cell.appendChild(span);
```

### Pitfall 4: Search Before Ranking

```javascript
// ❌ WRONG - Rank numbers change
const searched = searchStudents(students, query);
const ranked = getRankedStudents(searched);  // Rank 1, 2, 3... of search results

// ✅ CORRECT - Rank numbers preserved
const ranked = getRankedStudents(students);  // Global rank
const searched = searchStudents(ranked, query);  // Filter but keep rank
```

### Pitfall 5: Shortlisted Table Filtered by Search

```javascript
// ❌ WRONG
const shortlisted = getRankedShortlist();
const searched = searchStudents(shortlisted, query);  // Hides shortlisted students!

// ✅ CORRECT
const shortlisted = getRankedShortlist();  // Always show full shortlist
// Don't apply search to this table
```

---

## 🔮 Future Enhancement Guidelines

### Adding New Features

**Before Adding**:
1. ✅ Check if it conflicts with existing contracts
2. ✅ Ensure it doesn't break three-developer workflow
3. ✅ Document new DOM IDs (if any)
4. ✅ Update relevant README sections
5. ✅ Add test cases

**Example: Add "Export to CSV" Feature**

```javascript
// ✅ GOOD - Doesn't modify core contracts
function exportToCSV() {
  const students = getRankedStudents();  // Use existing function
  const csv = students.map(s =>
    `${s.rank},${s.id},${s.name},${s.score.toFixed(2)}`
  ).join("\n");
  
  // Download logic...
}
```

### Adding New Eligibility Criteria

**If criteria must change**:
1. Update `CRITERIA` object in `dashboard.js`
2. Update `getEligibility()` function
3. Update documentation (README, this file)
4. Add migration logic (if existing data)
5. Test with existing shortlists

```javascript
// Add new criterion
const CRITERIA = Object.freeze({
  cgpa: 7.0,
  aptitude: 60,
  coding: 50,
  communication: 50,
  projectScore: 40  // NEW
});

function getEligibility(student) {
  const reasons = [];
  if (student.cgpa < CRITERIA.cgpa) reasons.push("CGPA below 7.0");
  if (student.aptitude < CRITERIA.aptitude) reasons.push("Aptitude below 60");
  if (student.coding < CRITERIA.coding) reasons.push("Coding below 50");
  if (student.communication < CRITERIA.communication) reasons.push("Communication below 50");
  if (student.projectScore < CRITERIA.projectScore) reasons.push("Project score below 40");  // NEW
  
  return { eligible: reasons.length === 0, reasons };
}
```

---

## 📚 Reference Sample Data

```javascript
const SAMPLE_STUDENTS = [
  { id: "101", name: "Rahul", department: "CSE", cgpa: 8.5, aptitude: 80, coding: 90, communication: 75 },
  { id: "102", name: "Priya", department: "ECE", cgpa: 7.2, aptitude: 70, coding: 65, communication: 80 },
  { id: "103", name: "Arjun", department: "CSM", cgpa: 6.8, aptitude: 85, coding: 90, communication: 85 },
  { id: "104", name: "Sneha", department: "CSE", cgpa: 9.1, aptitude: 90, coding: 95, communication: 90 },
  { id: "105", name: "Kiran", department: "IT", cgpa: 7.5, aptitude: 55, coding: 80, communication: 70 },
  { id: "106", name: "Meena", department: "ECE", cgpa: 7.8, aptitude: 75, coding: 60, communication: 65 }
];
```

**Expected Results**:
- **Eligible**: 104, 101, 102, 106 (4 students)
- **Ineligible**: 103 (CGPA), 105 (Aptitude) (2 students)
- **Ranking**: Sneha (92.00), Rahul (82.50), Priya (71.00), Meena (66.00)

---

## 🎓 Key Takeaways for AI Assistants

When extending this system, always:

1. **Preserve Contracts**: DOM IDs, function signatures, storage keys
2. **Calculate Fresh**: Never store derived data (score, rank)
3. **Use textContent**: Prevent XSS with safe DOM manipulation
4. **Event Delegation**: ONE listener, not N listeners
5. **Rank Then Search**: Preserve global rank numbering
6. **Shortlist Separate**: Don't filter shortlisted table by search
7. **Validate in Logic**: UI cannot bypass business rules
8. **Document Changes**: Update README and this file
9. **Test Integration**: Ensure three pages work together
10. **Follow Design System**: Use CSS variables and patterns

---

## 📖 Related Documentation

- **Main README**: `ReadMe.md` - Complete project specification
- **Architecture**: `ARCHITECTURE.md` - System design diagrams
- **Developer 3 README**: `DEVELOPER3_README.md` - Shortlist page details
- **Developer 3 Summary**: `DEVELOPER3_SUMMARY.md` - Quick reference

---

## 🤖 Prompt Template for Future Work

When asking an AI assistant to extend PlacementManager:

```
You are working on PlacementManager, a frontend-only placement management system.

REQUIRED READING:
- Read SYSTEM_PROMPT.md for core architecture
- Read ReadMe.md sections 8-9 for data contracts
- Read ARCHITECTURE.md for design patterns

MUST PRESERVE:
- DOM IDs in sections 10.1, 11.1, 12.1
- Shared function signatures in dashboard.js
- Storage keys: placementmanager_*
- Student record schema
- Event delegation pattern
- Safe rendering (textContent, not innerHTML)

TASK:
[Describe your feature here]

CONSTRAINTS:
- No frameworks (Vanilla JS only)
- No backend (localStorage only)
- Follow existing CSS design system
- Maintain three-developer separation
- Document all changes
```

---

**Status**: ✅ Complete System Prompt for PlacementManager

**Version**: 1.0  
**Last Updated**: December 17, 2026  
**Maintained By**: Development Team

---

*This document ensures consistent implementations across all future enhancements to PlacementManager.*
