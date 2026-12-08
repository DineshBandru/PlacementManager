# PlacementManager - System Architecture

## 📊 System Overview

```
┌─────────────────────────────────────────────────────────────────┐
│                     PlacementManager System                     │
│                                                                 │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐        │
│  │   Developer 1 │  │   Developer 2 │  │   Developer 3 │        │
│  │   Dashboard   │  │   Students    │  │   Shortlist   │        │
│  │   index.html  │  │students.html  │  │shortlist.html │        │
│  └──────────────┘  └──────────────┘  └──────────────┘        │
│         │                  │                  │                 │
│         └──────────────────┴──────────────────┘                 │
│                            ↓                                    │
│                 ┌─────────────────────┐                         │
│                 │   dashboard.js      │                         │
│                 │  Shared Functions   │                         │
│                 │  Business Logic     │                         │
│                 └─────────────────────┘                         │
│                            ↓                                    │
│                 ┌─────────────────────┐                         │
│                 │   localStorage      │                         │
│                 │  Data Persistence   │                         │
│                 └─────────────────────┘                         │
└─────────────────────────────────────────────────────────────────┘
```

---

## 🎯 Developer 3 - Shortlist Page Architecture

### Component Hierarchy

```
shortlist.html
│
├─ <head>
│  ├─ Bootstrap 5.3.3 CSS
│  ├─ css/dashboard.css (Shared)
│  └─ css/shortlist.css (Page-specific)
│
├─ <body class="shortlist-page" data-page="shortlist">
│  │
│  ├─ Navbar (Rendered by dashboard.js)
│  │
│  ├─ Main Container
│  │  │
│  │  ├─ Page Header
│  │  │  ├─ Title: "Eligibility & Shortlisting"
│  │  │  └─ Subtitle
│  │  │
│  │  ├─ Message Area (#pageMessage)
│  │  │
│  │  ├─ Controls Card
│  │  │  ├─ Search Input (#shortlistSearch)
│  │  │  ├─ Limit Form (#shortlistLimitForm)
│  │  │  │  ├─ Limit Input (#shortlistLimit)
│  │  │  │  └─ Apply Button (#applyLimitBtn)
│  │  │  └─ Counter Display (#shortlistCount)
│  │  │
│  │  ├─ Eligible Students Table
│  │  │  └─ tbody (#eligibleTableBody)
│  │  │     └─ Rows with action buttons
│  │  │
│  │  ├─ Ineligible Students Table
│  │  │  └─ tbody (#rejectedTableBody)
│  │  │     └─ Rows with reason badges
│  │  │
│  │  ├─ Shortlisted Students Table
│  │  │  └─ tbody (#shortlistedTableBody)
│  │  │     └─ Rows with remove buttons
│  │  │
│  │  └─ Navigation Buttons
│  │
│  └─ Footer (Rendered by dashboard.js)
│
└─ <scripts>
   ├─ Bootstrap 5.3.3 JS
   ├─ js/dashboard.js (Shared)
   └─ js/shortlist.js (Page-specific)
```

---

## 🔄 Data Flow Diagram

### Complete Flow

```
┌─────────────────────────────────────────────────────────────────┐
│                        USER ACTIONS                              │
└─────────────────────────────────────────────────────────────────┘
                              ↓
                    ┌──────────────────┐
                    │  Event Listeners │
                    └──────────────────┘
                              ↓
        ┌────────────────────┼────────────────────┐
        ↓                    ↓                    ↓
   Search Input      Shortlist Toggle      Set Limit Form
        │                    │                    │
        └────────────────────┴────────────────────┘
                              ↓
                    ┌──────────────────┐
                    │ shortlist.js     │
                    │ Event Handlers   │
                    └──────────────────┘
                              ↓
                    ┌──────────────────┐
                    │ dashboard.js     │
                    │ Shared Functions │
                    └──────────────────┘
                              ↓
                    ┌──────────────────┐
                    │  localStorage    │
                    │  Data Storage    │
                    └──────────────────┘
                              ↓
                    ┌──────────────────┐
                    │ renderShortlist()│
                    └──────────────────┘
                              ↓
        ┌────────────────────┼────────────────────┐
        ↓                    ↓                    ↓
  Eligible Table    Ineligible Table    Shortlisted Table
        │                    │                    │
        └────────────────────┴────────────────────┘
                              ↓
                    ┌──────────────────┐
                    │  Updated UI      │
                    └──────────────────┘
```

---

## 🎨 Render Pipeline

### Main Render Function Flow

```
renderShortlist()
│
├─ 1. GET DATA
│  ├─ getStudents() → All students from storage
│  ├─ getRankedStudents() → Eligible with score and rank
│  ├─ getIneligibleStudents() → Ineligible with reasons
│  ├─ getShortlistedIds() → Array of selected IDs
│  ├─ getRankedShortlist() → Shortlisted with re-rank
│  └─ getShortlistLimit() → Current capacity
│
├─ 2. APPLY SEARCH (after ranking!)
│  ├─ searchStudents(eligible, query) → Filtered eligible
│  └─ searchStudents(ineligible, query) → Filtered ineligible
│
├─ 3. RENDER TABLES
│  ├─ renderEligibleTable(searched, ids, limit)
│  │  ├─ Clear tbody with replaceChildren()
│  │  ├─ Check if empty → show empty state
│  │  ├─ For each student:
│  │  │  ├─ Create row with createElement
│  │  │  ├─ Add cells with textContent
│  │  │  ├─ Create action button
│  │  │  └─ Append to tbody
│  │  └─ Done
│  │
│  ├─ renderIneligibleTable(searched)
│  │  ├─ Clear tbody
│  │  ├─ Check if empty → show empty state
│  │  ├─ For each student:
│  │  │  ├─ Create row
│  │  │  ├─ Add cells
│  │  │  ├─ Create reason badges
│  │  │  └─ Append to tbody
│  │  └─ Done
│  │
│  └─ renderShortlistedTable(ranked)
│     ├─ Clear tbody
│     ├─ Check if empty → show empty state
│     ├─ For each student:
│     │  ├─ Create row
│     │  ├─ Add cells with shortlistRank
│     │  ├─ Create remove button
│     │  └─ Append to tbody
│     └─ Done
│
└─ 4. UPDATE COUNTER
   └─ updateShortlistCounter(count, limit)
```

---

## 🔧 Function Interaction Map

### shortlist.js Functions

```
┌─────────────────────────────────────────────────────────────────┐
│                        shortlist.js                              │
├─────────────────────────────────────────────────────────────────┤
│                                                                  │
│  ┌─ Initialization ─────────────────────────────────────────┐  │
│  │  initShortlist()                                          │  │
│  │  setupShortlistEventListeners()                           │  │
│  └───────────────────────────────────────────────────────────┘  │
│                                                                  │
│  ┌─ Event Handlers ─────────────────────────────────────────┐  │
│  │  handleShortlistAction(event)                             │  │
│  │  handleLimitSubmit(event)                                 │  │
│  └───────────────────────────────────────────────────────────┘  │
│                                                                  │
│  ┌─ Render Functions ───────────────────────────────────────┐  │
│  │  renderShortlist()           ← Main render function       │  │
│  │  renderEligibleTable(...)                                 │  │
│  │  renderIneligibleTable(...)                               │  │
│  │  renderShortlistedTable(...)                              │  │
│  └───────────────────────────────────────────────────────────┘  │
│                                                                  │
│  ┌─ Helper Functions ───────────────────────────────────────┐  │
│  │  createShortlistButton(id, isShortlisted, atCapacity)     │  │
│  │  updateShortlistCounter(count, limit)                     │  │
│  └───────────────────────────────────────────────────────────┘  │
│                                                                  │
│  ┌─ Calls to dashboard.js ──────────────────────────────────┐  │
│  │  getStudents()                                            │  │
│  │  getRankedStudents()                                      │  │
│  │  getIneligibleStudents()                                  │  │
│  │  searchStudents(students, query)                          │  │
│  │  getShortlistedIds()                                      │  │
│  │  getRankedShortlist()                                     │  │
│  │  getShortlistLimit()                                      │  │
│  │  toggleShortlist(id)                                      │  │
│  │  setShortlistLimit(limit)                                 │  │
│  │  showMessage(message, type)                               │  │
│  └───────────────────────────────────────────────────────────┘  │
│                                                                  │
└─────────────────────────────────────────────────────────────────┘
```

---

## 📦 localStorage Structure

### Storage Keys

```javascript
localStorage
│
├─ "placementmanager_students"
│  └─ Array of student objects
│     [
│       {
│         id: "101",
│         name: "Rahul",
│         department: "CSE",
│         cgpa: 8.5,
│         aptitude: 80,
│         coding: 90,
│         communication: 75
│       },
│       ...
│     ]
│
├─ "placementmanager_shortlisted"
│  └─ Array of student IDs (strings)
│     ["104", "101"]
│
└─ "placementmanager_shortlist_limit"
   └─ Number or null
      3  or  null (unlimited)
```

**Important**: 
- ❌ Never store `score`, `rank`, `eligible`, or `reasons` in localStorage
- ✅ Calculate them fresh from student data each time
- ✅ Only persist: students, shortlisted IDs, and limit

---

## 🎯 Event Delegation Pattern

### Why Event Delegation?

```
❌ BAD: Attach listener to each button
─────────────────────────────────────
function renderEligibleTable(students) {
  students.forEach(student => {
    const button = createButton();
    button.addEventListener("click", () => {  // NEW listener each render
      toggleShortlist(student.id);
    });
  });
}
// Problem: Creates N listeners every render, memory leak!

✅ GOOD: Attach ONE listener to parent
─────────────────────────────────────
// Setup ONCE during initialization
eligibleTableBody.addEventListener("click", handleShortlistAction);

function handleShortlistAction(event) {
  const button = event.target.closest('button[data-action="toggle-shortlist"]');
  if (!button) return;
  toggleShortlist(button.dataset.id);
}
// Solution: ONE listener, works for all current and future buttons
```

---

## 🔐 Security Pattern: Safe Rendering

### XSS Prevention

```
❌ DANGEROUS: Using innerHTML
─────────────────────────────
cell.innerHTML = `<span>${student.name}</span>`;
// If student.name contains: <script>alert('XSS')</script>
// Result: Script executes! 🚨

✅ SAFE: Using textContent
──────────────────────────
const span = document.createElement("span");
span.textContent = student.name;
cell.appendChild(span);
// If student.name contains: <script>alert('XSS')</script>
// Result: Displayed as text, not executed ✅
```

---

## 🎲 Shortlist Limit Logic

### Capacity Enforcement Flow

```
User sets limit to 3
        ↓
Current shortlist: [104, 101, 102, 106] (4 students)
        ↓
setShortlistLimit(3) called
        ↓
reconcileShortlist() triggered
        ↓
Get current shortlist with scores:
  104: Sneha  - 92.00
  101: Rahul  - 82.50
  102: Priya  - 71.00
  106: Meena  - 66.00
        ↓
Sort by score (descending)
        ↓
Take top 3:
  104: Sneha  - 92.00
  101: Rahul  - 82.50
  102: Priya  - 71.00
        ↓
Save to storage: ["104", "101", "102"]
        ↓
getRankedShortlist() re-ranks:
  Rank 1: Sneha  - 92.00
  Rank 2: Rahul  - 82.50
  Rank 3: Priya  - 71.00
        ↓
Meena returns to eligible table (still eligible, just not shortlisted)
```

---

## 🔍 Search Behavior

### Why Search After Ranking?

```
Sample Data:
  Rank 1: Sneha  (104)
  Rank 2: Rahul  (101)
  Rank 3: Priya  (102)
  Rank 4: Meena  (106)

User searches: "Rahul"

❌ WRONG: Search then rank
─────────────────────────
1. Search first → [Rahul]
2. Rank → Rahul becomes Rank 1
3. Display: Rank 1: Rahul
// Problem: Rank changed! Confusing for user.

✅ CORRECT: Rank then search
────────────────────────────
1. Rank first → All get permanent ranks
2. Search → Filter by name
3. Display: Rank 2: Rahul
// Solution: Rank preserved! Clear and consistent.
```

---

## 🧩 Integration Points

### Cross-Page Data Synchronization

```
┌──────────────┐
│ students.html│
│              │
│ User adds    │
│ new student  │
└──────┬───────┘
       │
       ↓ saveStudents()
       │
   ┌───┴───────────────┐
   │   localStorage    │
   └───┬───────────────┘
       │
       ↓ storage event / pageshow event
       │
┌──────┴───────┐       ┌──────────────┐
│ index.html   │       │shortlist.html│
│              │       │              │
│ Dashboard    │       │ Shortlist    │
│ auto-updates │       │ auto-updates │
└──────────────┘       └──────────────┘
```

---

## 📱 Responsive Strategy

### Breakpoints

```
Mobile (< 768px)
├─ Tables scroll horizontally
├─ Forms stack vertically
├─ Buttons full-width
└─ Rank badges: 28px

Tablet (768px - 991px)
├─ Tables fit comfortably
├─ Two-column forms
└─ Normal button sizes

Desktop (≥ 992px)
├─ Full table display
├─ Optimal spacing
└─ All features visible
```

---

## ⚡ Performance Optimizations

1. **Event Delegation**
   - ONE listener per table instead of N listeners per button
   - No memory leaks from render loops

2. **Smart Rendering**
   - Only clear and re-render changed tables
   - Use `replaceChildren()` for efficient cleanup

3. **Computed on Demand**
   - Don't store score/rank in localStorage
   - Calculate fresh from source data
   - Prevents stale data issues

4. **Storage Events**
   - Auto-sync across tabs
   - Cross-page communication without polling

---

## 🎓 Key Design Decisions

### Decision 1: Event Delegation
**Why**: Performance and memory efficiency  
**Benefit**: Scales to any number of students  

### Decision 2: Search After Ranking
**Why**: Preserve global rank numbering  
**Benefit**: Consistent user experience  

### Decision 3: Shortlisted Table Not Searched
**Why**: Shortlist is a separate selection, not a filtered view  
**Benefit**: User always sees full shortlist  

### Decision 4: Capacity Enforced in Shared Function
**Why**: UI can't be trusted (dev tools, bugs)  
**Benefit**: Business rules always enforced  

### Decision 5: textContent Over innerHTML
**Why**: XSS prevention  
**Benefit**: Secure by default  

---

## 🔮 Future Enhancements (Out of Scope)

- Drag-and-drop reordering of shortlist
- Export shortlist to CSV/PDF
- Undo/redo functionality
- Bulk shortlist operations
- Filter by department in shortlist
- Save multiple shortlist presets
- Email shortlist to stakeholders

---

This architecture ensures:
- ✅ Clean separation of concerns
- ✅ Type safety through contracts
- ✅ Performance through event delegation
- ✅ Security through safe rendering
- ✅ Maintainability through documentation
- ✅ Scalability through smart data management

**Status**: Production-ready architecture for 120-minute team challenge.
