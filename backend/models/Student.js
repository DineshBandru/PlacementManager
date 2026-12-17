const mongoose = require("mongoose");

const studentSchema = new mongoose.Schema(
  {
    id: {
      type: String,
      required: [true, "Student ID is required."],
      trim: true,
      match: [/^\d+$/, "Student ID must contain only digits."]
    },
    name: {
      type: String,
      required: [true, "Name is required."],
      trim: true,
      minlength: [1, "Name cannot be empty."]
    },
    department: {
      type: String,
      required: [true, "Department is required."],
      trim: true,
      uppercase: true,
      minlength: [1, "Department cannot be empty."]
    },
    cgpa: {
      type: Number,
      required: [true, "CGPA is required."],
      min: [0, "CGPA must be between 0 and 10."],
      max: [10, "CGPA must be between 0 and 10."]
    },
    aptitude: {
      type: Number,
      required: [true, "Aptitude score is required."],
      min: [0, "Aptitude must be between 0 and 100."],
      max: [100, "Aptitude must be between 0 and 100."],
      validate: {
        validator: Number.isInteger,
        message: "Aptitude must be a whole number between 0 and 100."
      }
    },
    coding: {
      type: Number,
      required: [true, "Coding score is required."],
      min: [0, "Coding must be between 0 and 100."],
      max: [100, "Coding must be between 0 and 100."],
      validate: {
        validator: Number.isInteger,
        message: "Coding must be a whole number between 0 and 100."
      }
    },
    communication: {
      type: Number,
      required: [true, "Communication score is required."],
      min: [0, "Communication must be between 0 and 100."],
      max: [100, "Communication must be between 0 and 100."],
      validate: {
        validator: Number.isInteger,
        message: "Communication must be a whole number between 0 and 100."
      }
    },
    isDeleted: {
      type: Boolean,
      default: false
    }
  },
  {
    collection: "students",
    timestamps: true,
    versionKey: false
  }
);

// Partial unique index on natural student id for active (non-deleted) records.
studentSchema.index(
  { id: 1 },
  {
    unique: true,
    partialFilterExpression: {
      isDeleted: false
    }
  }
);

// Query index for active student department filtering and reporting.
studentSchema.index({
  isDeleted: 1,
  department: 1
});

module.exports = mongoose.model("Student", studentSchema);
