/**
 * PlacementManager - Shortlist Page Logic
 * Developer 3 - Eligibility & Shortlisting
 */

// Current search query
let currentSearchQuery = "";

/**
 * Initialize shortlist page
 * This function only runs on the shortlist page
 */
function initShortlist() {
  if (document.body.dataset.page !== "shortlist") {
    return;
  }

  // Setup event listeners (attach once, not in render function)
  setupShortlistEventListeners();

  // Initial render
  renderShortlist();

  // Listen for storage changes from other tabs
  window.addEventListener("storage", renderShortlist);

  // Listen for page show (browser back/forward navigation)
  window.addEventListener("pageshow", renderShortlist);
}

/**
 * Setup all event listeners for the shortlist page
 * Event delegation is used for action buttons
 */
function setupShortlistEventListeners() {
  // Search input listener
  const searchInput = document.getElementById("shortlistSearch");
  if (searchInput) {
    searchInput.addEventListener("input", (event) => {
      currentSearchQuery = event.target.value.trim();
      renderShortlist();
    });
  }

  // Shortlist limit form submission
  const limitForm = document.getElementById("shortlistLimitForm");
  if (limitForm) {
    limitForm.addEventListener("submit", handleLimitSubmit);
  }

  // Event delegation for shortlist action buttons
  const eligibleTableBody = document.getElementById("eligibleTableBody");
  if (eligibleTableBody) {
    eligibleTableBody.addEventListener("click", handleShortlistAction);
  }

  const shortlistedTableBody = document.getElementById("shortlistedTableBody");
  if (shortlistedTableBody) {
    shortlistedTableBody.addEventListener("click", handleShortlistAction);
  }
}

/**
 * Handle shortlist limit form submission
 */
function handleLimitSubmit(event) {
  event.preventDefault();

  try {
    const limitInput = document.getElementById("shortlistLimit");
    const inputValue = limitInput.value.trim();

    // Blank input means unlimited (null)
    let limit = null;
    
    if (inputValue !== "") {
      limit = Number(inputValue);
      
      // Validate the limit
      if (!Number.isSafeInteger(limit) || limit < 1) {
        showMessage("Please enter a positive whole number for the limit.", "danger");
        return;
      }
    }

    // Check if reducing the limit will remove students
    const currentShortlisted = getShortlistedIds();
    if (limit !== null && currentShortlisted.length > limit) {
      const willBeRemoved = currentShortlisted.length - limit;
      const confirmMsg = `Warning: Setting limit to ${limit} will remove ${willBeRemoved} student(s) with the lowest scores from the shortlist. Continue?`;
      
      if (!confirm(confirmMsg)) {
        return;
      }
    }

    // Apply the limit
    const result = setShortlistLimit(limit);
    
    if (result.ok) {
      renderShortlist();
      showMessage(result.message, "success");
    } else {
      showMessage(result.message, "danger");
    }

  } catch (error) {
    console.error("Error setting shortlist limit:", error);
    showMessage("An error occurred while setting the limit.", "danger");
  }
}

/**
 * Handle shortlist action buttons (using event delegation)
 */
function handleShortlistAction(event) {
  const button = event.target.closest('button[data-action="toggle-shortlist"]');
  if (!button) return;

  try {
    const studentId = button.dataset.id;
    const result = toggleShortlist(studentId);
    
    renderShortlist();
    showMessage(result.message, result.ok ? "success" : "warning");
    
  } catch (error) {
    console.error("Error toggling shortlist:", error);
    showMessage(error.message || "An error occurred.", "danger");
  }
}

/**
 * Main render function for the shortlist page
 */
function renderShortlist() {
  try {
    // Get all data needed
    const allStudents = getStudents();
    const rankedEligible = getRankedStudents(allStudents);
    const ineligible = getIneligibleStudents(allStudents);
    const shortlistedIds = getShortlistedIds();
    const shortlistedRanked = getRankedShortlist();
    const limit = getShortlistLimit();

    // Apply search filter to eligible and ineligible lists
    const searchedEligible = searchStudents(rankedEligible, currentSearchQuery);
    const searchedIneligible = searchStudents(ineligible, currentSearchQuery);

    // Render the three tables
    renderEligibleTable(searchedEligible, shortlistedIds, limit);
    renderIneligibleTable(searchedIneligible);
    renderShortlistedTable(shortlistedRanked);

    // Update shortlist counter
    updateShortlistCounter(shortlistedIds.length, limit);

    // Update the limit input field
    const limitInput = document.getElementById("shortlistLimit");
    if (limitInput) {
      limitInput.value = limit === null ? "" : limit;
    }

  } catch (error) {
    console.error("Error rendering shortlist:", error);
    showMessage("An error occurred while loading data.", "danger");
  }
}

/**
 * Render the eligible students table
 */
function renderEligibleTable(students, shortlistedIds, limit) {
  const tbody = document.getElementById("eligibleTableBody");
  if (!tbody) return;

  // Clear existing rows
  tbody.replaceChildren();

  if (students.length === 0) {
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = 6;
    cell.className = "empty-state";
    cell.textContent = currentSearchQuery 
      ? "No eligible students match your search." 
      : "No eligible students found.";
    row.appendChild(cell);
    tbody.appendChild(row);
    return;
  }

  // Check if at capacity
  const atCapacity = limit !== null && shortlistedIds.length >= limit;

  students.forEach((student) => {
    const row = document.createElement("tr");
    const isShortlisted = shortlistedIds.includes(student.id);

    // Add highlight class if shortlisted
    if (isShortlisted) {
      row.className = "row-shortlisted";
    }

    // Rank
    const rankCell = document.createElement("td");
    const rankBadge = document.createElement("span");
    rankBadge.className = "rank-badge";
    rankBadge.textContent = student.rank;
    rankCell.appendChild(rankBadge);
    row.appendChild(rankCell);

    // ID
    const idCell = document.createElement("td");
    idCell.textContent = student.id;
    row.appendChild(idCell);

    // Name
    const nameCell = document.createElement("td");
    nameCell.textContent = student.name;
    row.appendChild(nameCell);

    // Department
    const deptCell = document.createElement("td");
    deptCell.textContent = student.department;
    row.appendChild(deptCell);

    // Score
    const scoreCell = document.createElement("td");
    const scoreSpan = document.createElement("span");
    scoreSpan.className = "score-value";
    scoreSpan.textContent = student.score.toFixed(2);
    scoreCell.appendChild(scoreSpan);
    row.appendChild(scoreCell);

    // Action button
    const actionCell = document.createElement("td");
    const button = createShortlistButton(student.id, isShortlisted, atCapacity);
    actionCell.appendChild(button);
    row.appendChild(actionCell);

    tbody.appendChild(row);
  });
}

/**
 * Render the ineligible students table
 */
function renderIneligibleTable(students) {
  const tbody = document.getElementById("rejectedTableBody");
  if (!tbody) return;

  // Clear existing rows
  tbody.replaceChildren();

  if (students.length === 0) {
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = 4;
    cell.className = "empty-state";
    cell.textContent = currentSearchQuery 
      ? "No ineligible students match your search." 
      : "All students are eligible!";
    row.appendChild(cell);
    tbody.appendChild(row);
    return;
  }

  students.forEach((student) => {
    const row = document.createElement("tr");

    // ID
    const idCell = document.createElement("td");
    idCell.textContent = student.id;
    row.appendChild(idCell);

    // Name
    const nameCell = document.createElement("td");
    nameCell.textContent = student.name;
    row.appendChild(nameCell);

    // Department
    const deptCell = document.createElement("td");
    deptCell.textContent = student.department;
    row.appendChild(deptCell);

    // Reasons
    const reasonsCell = document.createElement("td");
    student.reasons.forEach((reason) => {
      const badge = document.createElement("span");
      badge.className = "reason-badge";
      badge.textContent = reason;
      reasonsCell.appendChild(badge);
    });
    row.appendChild(reasonsCell);

    tbody.appendChild(row);
  });
}

/**
 * Render the shortlisted students table
 */
function renderShortlistedTable(students) {
  const tbody = document.getElementById("shortlistedTableBody");
  if (!tbody) return;

  // Clear existing rows
  tbody.replaceChildren();

  if (students.length === 0) {
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = 6;
    cell.className = "empty-state";
    cell.textContent = "No students have been shortlisted yet.";
    row.appendChild(cell);
    tbody.appendChild(row);
    return;
  }

  students.forEach((student) => {
    const row = document.createElement("tr");

    // Shortlist Rank
    const rankCell = document.createElement("td");
    const rankBadge = document.createElement("span");
    rankBadge.className = "rank-badge";
    rankBadge.textContent = student.shortlistRank;
    rankCell.appendChild(rankBadge);
    row.appendChild(rankCell);

    // ID
    const idCell = document.createElement("td");
    idCell.textContent = student.id;
    row.appendChild(idCell);

    // Name
    const nameCell = document.createElement("td");
    nameCell.textContent = student.name;
    row.appendChild(nameCell);

    // Department
    const deptCell = document.createElement("td");
    deptCell.textContent = student.department;
    row.appendChild(deptCell);

    // Score
    const scoreCell = document.createElement("td");
    const scoreSpan = document.createElement("span");
    scoreSpan.className = "score-value";
    scoreSpan.textContent = student.score.toFixed(2);
    scoreCell.appendChild(scoreSpan);
    row.appendChild(scoreCell);

    // Action button (always "Remove" for shortlisted table)
    const actionCell = document.createElement("td");
    const button = createShortlistButton(student.id, true, false);
    actionCell.appendChild(button);
    row.appendChild(actionCell);

    tbody.appendChild(row);
  });
}

/**
 * Create a shortlist action button
 */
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
    
    // Disable "Shortlist" button if at capacity (but keep "Remove" enabled)
    if (atCapacity) {
      button.disabled = true;
      button.title = "Maximum shortlist limit reached";
    }
  }
  
  return button;
}

/**
 * Update the shortlist counter display
 */
function updateShortlistCounter(count, limit) {
  const counterElement = document.getElementById("shortlistCount");
  if (!counterElement) return;

  const limitText = limit === null ? "Unlimited" : limit;
  counterElement.textContent = `${count} / ${limitText}`;
}

/**
 * Initialize when DOM is ready
 */
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initShortlist);
} else {
  initShortlist();
}
