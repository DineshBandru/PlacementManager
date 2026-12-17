require("dotenv").config();
const mongoose = require("mongoose");
const Student = require("../models/Student");

const SAMPLE_STUDENTS = [
  { id: "101", name: "Rahul", department: "CSE", cgpa: 8.5, aptitude: 80, coding: 90, communication: 75, isDeleted: false },
  { id: "102", name: "Priya", department: "ECE", cgpa: 7.2, aptitude: 70, coding: 65, communication: 80, isDeleted: false },
  { id: "103", name: "Arjun", department: "CSM", cgpa: 6.8, aptitude: 85, coding: 90, communication: 85, isDeleted: false },
  { id: "104", name: "Sneha", department: "CSE", cgpa: 9.1, aptitude: 90, coding: 95, communication: 90, isDeleted: false },
  { id: "105", name: "Kiran", department: "IT", cgpa: 7.5, aptitude: 55, coding: 80, communication: 70, isDeleted: false },
  { id: "106", name: "Meena", department: "ECE", cgpa: 7.8, aptitude: 75, coding: 60, communication: 65, isDeleted: false }
];

async function seed() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error("MONGODB_URI is required to run the seed script.");
  }

  await mongoose.connect(uri);
  const db = mongoose.connection.db;

  try {
    // Reset only authorized challenge collections.
    const collectionsToClear = [
      "students",
      "shortliststates",
      "shortlists",
      "auditlogs",
      "idempotencykeys"
    ];

    const existingCollections = new Set(
      (await db.listCollections().toArray()).map(col => col.name)
    );

    for (const name of collectionsToClear) {
      if (existingCollections.has(name)) {
        await db.collection(name).deleteMany({});
      }
    }

    await Student.syncIndexes();
    await Student.insertMany(SAMPLE_STUDENTS);

    // Initialize empty shortlist state with limit: null for Developer 3's shortliststates collection.
    await db.collection("shortliststates").updateOne(
      { key: "default" },
      {
        $set: {
          key: "default",
          limit: null,
          shortlistedStudentIds: [],
          updatedAt: new Date()
        }
      },
      { upsert: true }
    );

    console.log(`Seed complete: inserted ${SAMPLE_STUDENTS.length} sample students and initialized shortlist limit=null.`);
  } finally {
    await mongoose.disconnect();
  }
}

if (require.main === module) {
  seed().catch(err => {
    console.error("Seed script failed:", err.message);
    process.exit(1);
  });
}

module.exports = { SAMPLE_STUDENTS, seed };
