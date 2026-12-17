# PlacementManager - Developer 3 Documentation
## Eligibility & Shortlisting Page

**Developer**: Developer 3  
**Branch**: `feature/shortlist`  
**Responsibility**: Eligibility & shortlisting page, manual selection, maximum limit, integration testing

---

## 📁 File Ownership

```
PlacementManager/
├── shortlist.html          ✅ Developer 3
├── css/
│   └── shortlist.css       ✅ Developer 3
└── js/
    └── shortlist.js        ✅ Developer 3
```

---

## 🎯 Responsibilities

1. **Eligible Students Table**
   - Display ranked eligible students
   - Show rank, ID, name, department, score
   - Provide "Shortlist" / "Remove" action buttons
   - Apply search filtering

2. **Ineligible Students Table**
   - Display students who failed eligibility criteria
   - Show ID, name, department, and failure reasons
   - Apply search filtering

3. **Shortlisted Students Table**
   - Display currently shortlisted students
   - Re-rank from 1 to N based on score
   - Show shortlist rank, ID, name, department, score
   - Provide "Remove" action button
   - NOT affected by search filter

4. **Search Functionality**
   - Search by student ID or name
   - Apply to eligible and ineligible tables only
   - Preserve global rank numbering

5. **Maximum Shortlist Limit** (Surprise Feature)
   - Allow coordinator to set maximum shortlist capacity
   - Blank input = unlimited
   - When capacity is reduced, retain highest-scoring students
   - Re-rank remaining shortlisted students
   - Persist limit across page refreshes

6. **Integration Testing**
   - Ensure all three pages work together
   - Verify data persistence across pages
   - Test cross-page navigation

---

## 🔑 DOM IDs (Exact Contract)

| Component | DOM ID | Purpose |
|-----------|--------|---------|
| Search input | `shortlistSearch` | Search by ID or name |
| Limit form | `shortlistLimitForm` | Submit maximum limit |
| Limit input | `shortlistLimit` | Number input (min=1, step=1) |
| Apply button | `applyLimitBtn` | Submit limit form |
| Counter display | `shortlistCount` | "X / Y" or "X / Unlimited" |
| Eligible tbody | `eligibleTableBody` | Ranked eligible students |
| Ineligible tbody | `rejectedTableBody` | Not eligible students |
| Shortlisted tbody | `shortlistedTableBody` | Shortlisted students |
| Message area | `pageMessage` | Alert messages |

**Warning**: DO NOT change these IDs. They are part of the team contract.

---

## 🏗️ Architecture

### Data Flow

```
localStorage (Shared Storage)
     ↓
dashboard.js (Shared Business Logic)
     ↓
getRankedStudents()       → Eligible students with score and rank
getIneligibleStudents()   → Ineligible students with reasons
getRankedShortlist()      → Shortlisted students re-ranked 1 to N
getShortlistedIds()       → Array of shortlisted IDs
getShortlistLimit()       → Current limit (number or null)
     ↓
shortlist.js (Page Logic)
     ↓
renderShortlist()         → Render all three tables
```

### Shared Functions Used (from dashboard.js)

#### Data Retrieval
- `getStudents()` - Get all students from storage
- `getRankedStudents([students])` - Get eligible students with score and rank
- `getIneligibleStudents([students])` - Get ineligible students with reasons
- `searchStudents(students, query)` - Filter by ID or name
- `getShortlistedIds()` - Get array of shortlisted IDs
- `getRankedShortlist()` - Get shortlisted students re-ranked 1 to N
- `getShortlistLimit()` - Get current limit (null = unlimited)

#### Actions
- `toggleShortlist(id)` - Add or remove student from shortlist
  - Returns: `{ ok: boolean, message: string }`
  - Validates: eligibility, capacity, duplicate
  
- `setShortlistLimit(limit)` - Set maximum capacity
  - Returns: `{ ok: boolean, message: string }`
  - Validates: positive integer or null
  - Calls `reconcileShortlist()` automatically
  
- `reconcileShortlist()` - Trim shortlist to capacity, keeping highest scores

#### UI
- `showMessage(message, type)` - Display alert
  - Types: "success", "danger", "warning", "info"

**Important**: NEVER modify these shared functions. They are owned by Developer 1.

---

## 🎨 UI Components

### 1. Search and Limit Controls

```html
<div class="app-card">
  <input id="shortlistSearch" placeholder="Search by ID or name">
  
  <form id="shortlistLimitForm">
    <input type="number" id="shortlistLimit" min="1" step="1">
    <button type="submit" id="applyLimitBtn">Apply</button>
  </form>
  
  Shortlisted: <span id="shortlistCount">0 / Unlimited</span>
</div>
```

### 2. Eligible Students Table

Columns: Rank | ID | Name | Department | Score | Action

- Rank: Circular badge (1, 2, 3...)
- Score: Monospace font, 2 decimals (e.g., 92.00)
- Action: "Shortlist" (primary) or "Remove" (outline-danger)

### 3. Ineligible Students Table

Columns: ID | Name | Department | Reason(s)

- Reasons: Multiple red badges (e.g., "CGPA below 7.0", "Aptitude below 60")

### 4. Shortlisted Students Table

Columns: Shortlist Rank | ID | Name | Department | Score | Action

- Shortlist Rank: 1, 2, 3... (independent of global rank)
- Always shows "Remove" button
- NOT affected by search filter

---

## 🔄 Core Logic Flow

### 1. Page Initialization

```javascript
function initShortlist() {
  if (document.body.dataset.page !== "shortlist") return;
  
  setupShortlistEventListeners();  // Attach once, not in render
  renderShortlist();
  
  window.addEventListener("storage", renderShortlist);
  window.addEventListener("pageshow", renderShortlist);
}
```

### 2. Event Listeners (Event Delegation)

```javascript
function setupShortlistEventListeners() {
  // Search
  document.getElementById("shortlistSearch")
    .addEventListener("input", (e) => {
      currentSearchQuery = e.target.value.trim();
      renderShortlist();
    });
  
  // Limit form
  document.getElementById("shortlistLimitForm")
    .addEventListener("submit", handleLimitSubmit);
  
  // Action buttons (event delegation)
  document.getElementById("eligibleTableBody")
    .addEventListener("click", handleShortlistAction);
  
  document.getElementById("shortlistedTableBody")
    .addEventListener("click", handleShortlistAction);
}
```

### 3. Action Button Creation

```javascript
function createShortlistButton(studentId, isShortlisted, atCapacity) {
  const button = document.createElement("button");
  button.type = "button";
  button.dataset.id = studentId;
  button.dataset.action = "toggle-shortlist";
  
  if (isShortlisted) {
    button.className = "btn btn-outline-danger btn-action";
    button.textContent = "Remove";
  } else {
    button.className = "btn btn-primary btn-action";
    button.textContent = "Shortlist";
    
    if (atCapacity) {
      button.disabled = true;
      button.title = "Maximum shortlist limit reached";
    }
  }
  
  return button;
}
```

### 4. Event Delegation Handler

```javascript
function handleShortlistAction(event) {
  const button = event.target.closest('button[data-action="toggle-shortlist"]');
  if (!button) return;
  
  try {
    const result = toggleShortlist(button.dataset.id);
    renderShortlist();
    showMessage(result.message, result.ok ? "success" : "warning");
  } catch (error) {
    showMessage(error.message, "danger");
  }
}
```

### 5. Main Render Function

```javascript
function renderShortlist() {
  try {
    // Get all data
    const allStudents = getStudents();
    const rankedEligible = getRankedStudents(allStudents);
    const ineligible = getIneligibleStudents(allStudents);
    const shortlistedIds = getShortlistedIds();
    const shortlistedRanked = getRankedShortlist();
    const limit = getShortlistLimit();
    
    // Apply search (after ranking, so rank numbers don't change)
    const searchedEligible = searchStudents(rankedEligible, currentSearchQuery);
    const searchedIneligible = searchStudents(ineligible, currentSearchQuery);
    
    // Render tables
    renderEligibleTable(searchedEligible, shortlistedIds, limit);
    renderIneligibleTable(searchedIneligible);
    renderShortlistedTable(shortlistedRanked);  // Not affected by search
    
    // Update counter
    updateShortlistCounter(shortlistedIds.length, limit);
    
  } catch (error) {
    showMessage("An error occurred while loading data.", "danger");
  }
}
```

---

## 🎯 Key Features Implementation

### Feature 1: Search Functionality

**Requirements**:
- Search by ID or name (case-insensitive)
- Apply to eligible and ineligible tables only
- Shortlisted table is NOT filtered
- Global rank numbers never change

**Implementation**:
```javascript
// Apply search AFTER ranking
const rankedEligible = getRankedStudents(allStudents);  // Has rank property
const searchedEligible = searchStudents(rankedEligible, currentSearchQuery);

// Student with rank 3 stays rank 3 even if ranks 1 and 2 are filtered out
```

### Feature 2: Shortlist Toggle

**Requirements**:
- Eligible students can be added
- Ineligible students cannot be added
- Respect maximum capacity
- Allow removal even at capacity

**Implementation**:
```javascript
function handleShortlistAction(event) {
  const button = event.target.closest('button[data-action="toggle-shortlist"]');
  if (!button) return;
  
  const result = toggleShortlist(button.dataset.id);
  
  // toggleShortlist handles all validation:
  // - Is student eligible?
  // - Is capacity exceeded?
  // - Is student already shortlisted?
  
  renderShortlist();
  showMessage(result.message, result.ok ? "success" : "warning");
}
```

### Feature 3: Maximum Shortlist Limit

**Requirements**:
- Blank input = unlimited
- Positive integers only
- Warn before reducing capacity
- Retain highest-scoring students
- Re-rank from 1 to N

**Implementation**:
```javascript
function handleLimitSubmit(event) {
  event.preventDefault();
  
  const inputValue = document.getElementById("shortlistLimit").value.trim();
  let limit = inputValue === "" ? null : Number(inputValue);
  
  // Validate
  if (limit !== null && (!Number.isSafeInteger(limit) || limit < 1)) {
    showMessage("Enter a positive whole number.", "danger");
    return;
  }
  
  // Warn if reducing capacity
  const currentCount = getShortlistedIds().length;
  if (limit !== null && currentCount > limit) {
    const willBeRemoved = currentCount - limit;
    const confirmMsg = `Warning: Setting limit to ${limit} will remove ${willBeRemoved} student(s) with the lowest scores. Continue?`;
    
    if (!confirm(confirmMsg)) return;
  }
  
  // Apply limit
  const result = setShortlistLimit(limit);
  
  // setShortlistLimit calls reconcileShortlist() which:
  // 1. Gets current shortlisted students
  // 2. Sorts by score (descending)
  // 3. Takes top N students (where N = limit)
  // 4. Saves only those IDs
  // 5. getRankedShortlist() re-ranks from 1 to N
  
  if (result.ok) {
    renderShortlist();
    showMessage(result.message, "success");
  }
}
```

**Example**:
- 4 students shortlisted: Sneha (92), Rahul (82.5), Priya (71), Meena (66)
- Set limit to 2
- System retains: Sneha (Shortlist Rank 1), Rahul (Shortlist Rank 2)
- Priya and Meena return to eligible table but remain eligible

---

## 🔒 Data Safety Rules

### DO:
✅ Use `textContent` for all user data  
✅ Call shared functions from `dashboard.js`  
✅ Clear tables with `tbody.replaceChildren()`  
✅ Create elements with `createElement()`  
✅ Attach event listeners ONCE (not in render loop)  
✅ Use event delegation for action buttons  
✅ Handle errors with try/catch  
✅ Show meaningful error messages  

### DON'T:
❌ Use `innerHTML` with user data (XSS risk)  
❌ Modify shared functions or data contracts  
❌ Store calculated values (score, rank) in localStorage  
❌ Attach new event listeners on every render  
❌ Change DOM IDs specified in the contract  
❌ Silently fail or show generic errors  
❌ Modify Developer 1 or 2's files  

---

## 📊 Sample Data Reference

### Eligible Students (from sample data)

| Rank | ID  | Name  | Dept | CGPA | Apt | Cod | Comm | Score |
|------|-----|-------|------|------|-----|-----|------|-------|
| 1    | 104 | Sneha | CSE  | 9.1  | 90  | 95  | 90   | 92.00 |
| 2    | 101 | Rahul | CSE  | 8.5  | 80  | 90  | 75   | 82.50 |
| 3    | 102 | Priya | ECE  | 7.2  | 70  | 65  | 80   | 71.00 |
| 4    | 106 | Meena | ECE  | 7.8  | 75  | 60  | 65   | 66.00 |

### Ineligible Students

| ID  | Name  | Dept | Reason(s) |
|-----|-------|------|-----------|
| 103 | Arjun | CSM  | CGPA below 7.0 |
| 105 | Kiran | IT   | Aptitude below 60 |

---

## 🧪 Testing Checklist

### Manual Testing Scenarios

#### Test 1: Initial Page Load
- [ ] Page loads without errors
- [ ] All three tables display
- [ ] Eligible table shows 4 students (ranked)
- [ ] Ineligible table shows 2 students (with reasons)
- [ ] Shortlisted table shows "No students shortlisted yet"
- [ ] Counter shows "0 / Unlimited"

#### Test 2: Shortlist Toggle
- [ ] Click "Shortlist" on Sneha (ID 104)
- [ ] Button changes to "Remove"
- [ ] Counter updates to "1 / Unlimited"
- [ ] Sneha appears in shortlisted table with Shortlist Rank 1
- [ ] Row highlights in eligible table
- [ ] Click "Remove" on Sneha
- [ ] Counter returns to "0 / Unlimited"
- [ ] Shortlisted table returns to empty state

#### Test 3: Multiple Shortlist
- [ ] Shortlist Sneha, Rahul, and Priya
- [ ] Counter shows "3 / Unlimited"
- [ ] Shortlisted table shows 3 students
- [ ] Shortlist ranks: 1=Sneha, 2=Rahul, 3=Priya (by score)

#### Test 4: Search Filtering
- [ ] Enter "Sneha" in search
- [ ] Eligible table shows only Sneha
- [ ] Ineligible table shows no results
- [ ] Shortlisted table still shows all shortlisted students
- [ ] Sneha's rank is still 1 (not 1 of 1)
- [ ] Clear search
- [ ] All students reappear

#### Test 5: Set Limit (No Reduction)
- [ ] Shortlist Sneha and Rahul
- [ ] Enter "5" in limit input
- [ ] Click "Apply"
- [ ] Counter shows "2 / 5"
- [ ] Success message appears
- [ ] All shortlisted students remain

#### Test 6: Set Limit (With Reduction)
- [ ] Shortlist all 4 eligible students
- [ ] Enter "2" in limit input
- [ ] Click "Apply"
- [ ] Warning dialog appears
- [ ] Accept warning
- [ ] Counter shows "2 / 2"
- [ ] Shortlisted table shows Sneha (Rank 1) and Rahul (Rank 2)
- [ ] Priya and Meena return to eligible table
- [ ] Try to shortlist Priya - button is disabled
- [ ] Can still remove Sneha or Rahul

#### Test 7: Unlimited Limit
- [ ] Leave limit input blank
- [ ] Click "Apply"
- [ ] Counter shows "X / Unlimited"
- [ ] Can shortlist all 4 eligible students

#### Test 8: Invalid Limit
- [ ] Enter "0" - Error message appears
- [ ] Enter "-5" - Error message appears
- [ ] Enter "1.5" - Error message appears
- [ ] Enter "abc" - Error message appears

#### Test 9: Cross-Page Navigation
- [ ] Click "Back to Dashboard"
- [ ] Shortlist count on dashboard matches
- [ ] Return to shortlist page
- [ ] Shortlist is preserved

#### Test 10: Browser Refresh
- [ ] Shortlist 2 students
- [ ] Set limit to 3
- [ ] Refresh page (F5)
- [ ] Shortlist is preserved
- [ ] Limit is preserved
- [ ] Counter is correct

---

## 🔗 Integration Points

### Dependencies on Other Developers

#### Developer 1 (dashboard.js)
**Must Provide**:
- Shared storage functions
- Eligibility and ranking logic
- Shortlist management functions
- Common UI (navbar, footer, messages)
- CSS variables and common styles

**Integration Risk**: HIGH  
**Mitigation**: Request early contract and sample implementation

#### Developer 2 (students.js)
**Must Provide**:
- Student addition functionality
- Students are stored in correct format

**Integration Risk**: LOW  
**Mitigation**: Minimal dependency; validate data format

### What We Provide to Others

- Complete shortlisting page
- Manual selection interface
- Maximum limit feature
- Integration testing results

---

## 📱 Responsive Design

### Mobile (< 768px)
- Tables scroll horizontally
- Action buttons remain full size
- Search and limit inputs stack vertically
- Rank badges scale to 28px

### Tablet (768px - 991px)
- Tables display comfortably
- Two-column layout maintained

### Desktop (> 992px)
- Full table display
- Optimal spacing and readability

---

## 🐛 Common Issues & Solutions

### Issue 1: Buttons Not Working
**Symptom**: Clicking "Shortlist" or "Remove" does nothing  
**Cause**: Event listener not attached or wrong selector  
**Solution**: Check event delegation setup, verify `data-action` attribute

### Issue 2: Search Not Filtering
**Symptom**: Search input doesn't filter tables  
**Cause**: Search not calling `renderShortlist()`  
**Solution**: Verify event listener on `shortlistSearch` input

### Issue 3: Rank Numbers Change When Searching
**Symptom**: Rank shows "1 of 1" when only one result  
**Cause**: Ranking applied after search  
**Solution**: Apply search AFTER ranking

### Issue 4: Shortlisted Table Filtered by Search
**Symptom**: Shortlisted students disappear when searching  
**Cause**: Search applied to shortlisted table  
**Solution**: Shortlisted table uses `getRankedShortlist()`, not search

### Issue 5: Limit Reduction Removes Wrong Students
**Symptom**: Random students removed instead of lowest-scoring  
**Cause**: `reconcileShortlist()` not sorting by score  
**Solution**: Check shared function implementation (Developer 1)

### Issue 6: "Shortlist" Button Still Enabled at Capacity
**Symptom**: Can click "Shortlist" when at capacity  
**Cause**: Button disable logic not checking capacity  
**Solution**: Check `atCapacity` condition in button creation

---

## 📚 Code Style Guidelines

### Variable Naming
- Use camelCase: `currentSearchQuery`, `shortlistedIds`
- Descriptive names: `renderEligibleTable` not `renderTable1`

### Function Naming
- Verbs for actions: `handleLimitSubmit`, `createShortlistButton`
- Get/Set for data: `getShortlistLimit`, `setShortlistLimit`

### Comments
- JSDoc for public functions
- Inline comments for complex logic
- TODO for future enhancements

### Error Handling
- Try/catch around render functions
- Meaningful error messages
- Log errors to console
- Show user-friendly alerts

---

## 🚀 Deployment Checklist

- [ ] All DOM IDs match contract
- [ ] Event delegation implemented correctly
- [ ] Search works on eligible and ineligible only
- [ ] Shortlist toggle validates eligibility
- [ ] Maximum limit feature complete
- [ ] Limit reduction warning implemented
- [ ] Browser refresh preserves state
- [ ] No console errors
- [ ] No XSS vulnerabilities (use textContent)
- [ ] Responsive design tested
- [ ] Cross-page navigation works
- [ ] Integration tested with Developer 1 & 2 files

---

## 📖 Additional Resources

### Shared Contracts Location
- Main README: `ReadMe.md` (sections 8-9, 12)
- Shared functions: `js/dashboard.js`
- Shared styles: `css/dashboard.css`

### Key Specification Sections
- Section 12: Developer 3 requirements
- Section 9.3: Shared shortlist functions
- Section 8: Data contract

### Bootstrap Documentation
- Forms: https://getbootstrap.com/docs/5.3/forms/overview/
- Tables: https://getbootstrap.com/docs/5.3/content/tables/
- Buttons: https://getbootstrap.com/docs/5.3/components/buttons/

---

## 🎓 Learning Outcomes

After implementing this page, you will understand:

1. **Event Delegation**: Efficient event handling for dynamic content
2. **Data Separation**: Business logic vs. presentation logic
3. **Shared Contracts**: Working with team-defined interfaces
4. **State Management**: localStorage persistence and synchronization
5. **Safe Rendering**: Preventing XSS with `textContent`
6. **User Feedback**: Meaningful messages and confirmation dialogs
7. **Responsive Design**: Mobile-first table layouts
8. **Integration**: Coordinating work with multiple developers

---

## 📝 Final Notes

This implementation follows the **exact specifications** from the main README:
- DOM IDs match the contract
- Shared functions are used correctly
- No business logic duplication
- Safe rendering practices
- Event delegation for performance
- Proper error handling
- Complete feature coverage

**Remember**: 
- Never modify Developer 1's shared functions
- Stick to the data contract
- Test integration early and often
- Communicate any blockers to the team

Good luck with the implementation! 🚀
