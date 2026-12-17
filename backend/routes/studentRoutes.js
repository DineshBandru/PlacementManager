"use strict";

const express = require("express");
const {
  listStudents,
  getStudentById,
  createStudent,
  updateStudent,
  deleteStudent,
  bulkImportStudents
} = require("../controllers/studentController");
const {
  validateCreateStudent,
  validateUpdateStudent
} = require("../middleware/validateStudent");

const router = express.Router();

router.get("/", listStudents);
router.post("/import", bulkImportStudents);
router.get("/:id", getStudentById);
router.post("/", validateCreateStudent, createStudent);
router.patch("/:id", validateUpdateStudent, updateStudent);
router.delete("/:id", deleteStudent);

module.exports = router;
