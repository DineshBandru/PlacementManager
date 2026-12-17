const express = require("express");
const {
  listStudents,
  getStudentById,
  createStudent,
  updateStudent,
  deleteStudent
} = require("../controllers/studentController");
const {
  validateCreateStudent,
  validateUpdateStudent
} = require("../middleware/validateStudent");

const router = express.Router();

router.get("/", listStudents);
router.get("/:id", getStudentById);
router.post("/", validateCreateStudent, createStudent);
router.patch("/:id", validateUpdateStudent, updateStudent);
router.delete("/:id", deleteStudent);

module.exports = router;
