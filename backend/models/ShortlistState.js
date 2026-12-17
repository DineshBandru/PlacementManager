// backend/models/ShortlistState.js
// Developer 3 - Shortlist state management model

const mongoose = require('mongoose');

const shortlistStateSchema = new mongoose.Schema({
  key: {
    type: String,
    required: true,
    default: 'placement-default',
    trim: true
  },
  limit: {
    type: Number,
    default: null,  // null = unlimited
    validate: {
      validator: function(v) {
        return v === null || (Number.isSafeInteger(v) && v >= 1);
      },
      message: 'Limit must be null (unlimited) or a positive integer'
    }
  },
  studentIds: {
    type: [String],
    default: [],
    validate: {
      validator: function(arr) {
        // Ensure uniqueness
        return arr.length === new Set(arr).size;
      },
      message: 'Duplicate student IDs are not allowed in shortlist'
    }
  },
  revision: {
    type: Number,
    default: 0,
    required: true
  },
  legacyImported: {
    type: Boolean,
    default: false
  },
  metadata: {
    type: mongoose.Schema.Types.Mixed,
    default: null
  },
  isDeleted: {
    type: Boolean,
    default: false
  }
}, {
  timestamps: true,
  collection: 'shortliststates'
});

// Indexes
shortlistStateSchema.index({ key: 1 }, { 
  unique: true,
  partialFilterExpression: { isDeleted: false }
});

// Instance methods
shortlistStateSchema.methods.isFull = function() {
  if (this.limit === null) return false;
  return this.studentIds.length >= this.limit;
};

shortlistStateSchema.methods.hasStudent = function(studentId) {
  return this.studentIds.includes(studentId);
};

shortlistStateSchema.methods.getCapacity = function() {
  return {
    current: this.studentIds.length,
    limit: this.limit,
    available: this.limit === null ? Infinity : Math.max(0, this.limit - this.studentIds.length),
    isFull: this.isFull()
  };
};

// Validation before save
shortlistStateSchema.pre('save', function(next) {
  // Enforce capacity limit
  if (this.limit !== null && this.studentIds.length > this.limit) {
    return next(new Error(`Cannot add student: shortlist limit of ${this.limit} would be exceeded`));
  }
  next();
});

module.exports = mongoose.model('ShortlistState', shortlistStateSchema);
