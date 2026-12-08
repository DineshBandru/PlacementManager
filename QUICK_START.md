# PlacementManager - Quick Start Guide

## 🚀 Getting Started

### Option 1: Open Directly in Browser
1. Navigate to the `PlacementManager` folder
2. Double-click `index.html` to open in your default browser
3. The application will start with 6 sample students

### Option 2: Using Live Server (Recommended)
1. Open the `PlacementManager` folder in VS Code
2. Right-click on `index.html`
3. Select "Open with Live Server"
4. Application opens at `http://127.0.0.1:5500/index.html`

### Option 3: Using Python HTTP Server
```bash
cd PlacementManager
python -m http.server 8000
```
Then open `http://localhost:8000/index.html`

---

## 📊 Sample Data

The application comes pre-loaded with 6 students:

| ID  | Name  | Dept | CGPA | Apt | Cod | Comm | Status        |
|-----|-------|------|------|-----|-----|------|---------------|
| 101 | Rahul | CSE  | 8.5  | 80  | 90  | 75   | ✅ Eligible   |
| 102 | Priya | ECE  | 7.2  | 70  | 65  | 80   | ✅ Eligible   |
| 103 | Arjun | CSM  | 6.8  | 85  | 90  | 85   | ❌ Ineligible |
| 104 | Sneha | CSE  | 9.1  | 90  | 95  | 90   | ✅ Eligible   |
| 105 | Kiran | IT   | 7.5  | 55  | 80  | 70   | ❌ Ineligible |
| 106 | Meena | ECE  | 7.8  | 75  | 60  | 65   | ✅ Eligible   |

**Eligible**: 4 students (Sneha, Rahul, Priya, Meena)  
**Ineligible**: 2 students (Arjun - low CGPA, Kiran - low aptitude)

---

## 🎯 Quick Tour

### 1. Dashboard (index.html)
**What you'll see:**
- 3 statistic cards: Total (6), Eligible (4), Ineligible (2)
- Ranked eligible students table (sorted by score)
- Ineligible students with failure reasons
- Department-wise eligibility breakdown

**What you can do:**
- Click "Manage Students" to add new students
- Click "Manage Shortlist" to shortlist candidates

### 2. Students Page (students.html)
**What you'll see:**
- Add Student form with validation
- Table showing all students with their status
- Search box to filter by ID or name

**What you can do:**
- Add new students (all fields required)
- Search for existing students
- See eligibility status of each student

**Try this:**
1. Add a new student:
   - ID: 107
   - Name: Amit
   - Department: CSE
   - CGPA: 8.0
   - Aptitude: 75
   - Coding: 85
   - Communication: 70
2. See the success message
3. Student appears in the table with "Eligible" badge

### 3. Shortlist Page (shortlist.html)
**What you'll see:**
- Eligible students table with ranks and scores
- Ineligible students with failure reasons
- Shortlisted students table (initially empty)
- Shortlist counter

**What you can do:**
- Search eligible/ineligible students
- Shortlist eligible students (click "Shortlist" button)
- Remove shortlisted students (click "Remove" button)
- Set maximum shortlist capacity
- View detailed rankings

**Try this:**
1. Click "Shortlist" on Sneha (Rank 1) → Counter shows "1 / Unlimited"
2. Click "Shortlist" on Rahul (Rank 2) → Counter shows "2 / Unlimited"
3. Enter "3" in Maximum Shortlist box → Click "Apply"
4. Counter now shows "2 / 3"
5. Shortlist Priya → Counter shows "3 / 3"
6. Try to shortlist Meena → Button is disabled (at capacity)
7. Remove Priya → Can now shortlist Meena

---

## 🧪 Quick Test Scenarios

### Test 1: Add and View Student (2 minutes)
1. ✅ Open `index.html` → Dashboard shows 6 students, 4 eligible
2. ✅ Click "Manage Students" → Students page opens
3. ✅ Fill form with ID: 108, Name: "Test", Dept: "CSE", CGPA: 7.5, Marks: 70, 70, 70
4. ✅ Click "Add Student" → Success message appears
5. ✅ New student appears in table with "Eligible" badge
6. ✅ Click "Dashboard" in navbar → Total is now 7, Eligible is 5

### Test 2: Search Functionality (1 minute)
1. ✅ On Students page, type "Ra" in search box
2. ✅ Only "Rahul" appears in table
3. ✅ Clear search → All students reappear
4. ✅ Navigate to Shortlist page
5. ✅ Type "Sne" in search box
6. ✅ Only "Sneha" appears in eligible table

### Test 3: Shortlist Management (3 minutes)
1. ✅ On Shortlist page, shortlist Sneha, Rahul, and Priya
2. ✅ Shortlisted table shows 3 students with ranks 1, 2, 3
3. ✅ Enter "2" in limit box, click "Apply"
4. ✅ Warning dialog appears → Click "OK"
5. ✅ Only Sneha and Rahul remain (highest scores)
6. ✅ Priya returns to eligible table
7. ✅ Try to shortlist Priya → Button disabled
8. ✅ Remove Rahul → Can now shortlist Priya

### Test 4: Data Persistence (1 minute)
1. ✅ Shortlist 2-3 students
2. ✅ Set a limit (e.g., 5)
3. ✅ Refresh the page (F5)
4. ✅ Shortlist and limit are preserved
5. ✅ Navigate to Dashboard → Counts are correct
6. ✅ Navigate back to Shortlist → Data still there

---

## 💡 Tips & Tricks

### Keyboard Shortcuts
- **Tab**: Navigate between form fields
- **Enter**: Submit form (when focused on form)
- **Escape**: Close Bootstrap modals (if any)

### Browser DevTools
- **F12**: Open developer console
- Check console for any errors
- Use Application → Local Storage to see stored data

### Clear All Data
If you want to reset to sample data:
1. Open browser console (F12)
2. Type: `localStorage.clear()`
3. Refresh page → Sample data loads again

### View Storage
To see what's stored:
1. Open browser console
2. Type: `localStorage.getItem("placementmanager_students")`
3. See JSON data

---

## 🐛 Troubleshooting

### Issue: "No students found"
**Solution**: Check if localStorage is enabled in your browser

### Issue: Page not loading properly
**Solution**: 
- Clear browser cache (Ctrl+Shift+R)
- Check browser console for errors
- Ensure all files are in correct locations

### Issue: Navigation not working
**Solution**:
- Verify all three HTML files exist
- Check file names match exactly (case-sensitive)
- Try opening from `index.html`

### Issue: Shortlist not saving
**Solution**:
- Ensure using localhost or file:// protocol
- Check browser privacy settings
- Try different browser

---

## 📱 Responsive Testing

### Desktop View (Recommended)
- Full features visible
- Optimal experience
- Use Chrome, Firefox, Edge, or Safari

### Tablet View
- iPad or similar (768px+)
- Forms display in 2 columns
- Tables scroll if needed

### Mobile View
- iPhone or Android (< 768px)
- Forms stack vertically
- Navbar collapses to menu
- Tables scroll horizontally

**To test responsiveness:**
1. Open browser DevTools (F12)
2. Click device toolbar icon
3. Select different device sizes

---

## 🎓 Key Features to Demo

1. **Automatic Eligibility Check** (4 criteria)
   - CGPA ≥ 7.0
   - Aptitude ≥ 60
   - Coding ≥ 50
   - Communication ≥ 50

2. **Weighted Score Calculation**
   - Score = (Apt × 30% + Cod × 40% + Comm × 30%)
   - CGPA is eligibility criteria, not part of score

3. **Dynamic Ranking**
   - Sorted by score (descending)
   - Tie-break by ID (ascending)

4. **Manual Shortlisting**
   - Coordinator controls selection
   - Only eligible students can be shortlisted

5. **Flexible Capacity**
   - Set maximum shortlist limit
   - Automatic retention of top students
   - Re-ranking after capacity change

6. **Real-time Updates**
   - Add student → Appears everywhere
   - Shortlist student → Dashboard updates
   - Cross-tab synchronization

7. **Data Persistence**
   - Survives page refresh
   - Survives browser restart
   - Stored locally (no server needed)

---

## 📊 Expected Results

### Dashboard
- **Total**: 6 (initially)
- **Eligible**: 4
- **Ineligible**: 2
- **Top Student**: Sneha (92.00)

### Students Table
- All 6 students visible
- 4 with "Eligible" badge (green)
- 2 with "Not Eligible" badge (red)

### Shortlist Page
- **Eligible**: 4 students ranked
- **Ineligible**: 2 students with reasons
- **Shortlisted**: 0 initially
- **Limit**: Unlimited initially

---

## 🎯 Success Criteria

Your integration is successful if:
- ✅ All three pages load without errors
- ✅ Navigation between pages works
- ✅ Can add new students
- ✅ Can search students
- ✅ Can shortlist eligible students
- ✅ Can set shortlist limit
- ✅ Data persists after refresh
- ✅ No console errors

---

## 📞 Support

For issues or questions:
1. Check the INTEGRATION_REPORT.md for troubleshooting
2. Review the README.md for detailed specifications
3. Check INTEGRATION_CHECKLIST.md for testing guidance

---

## 🚀 You're Ready!

Open `index.html` and explore the fully integrated PlacementManager application!

**Enjoy!** 🎉
