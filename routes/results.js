
import express from "express";
import db from "../config/database.js";

const router = express.Router();

// Grade calculation
function calculateGrade(score, maxScore) {
  const percentage = (Number(score) / Number(maxScore)) * 100;

  if (percentage >= 90) return "A+";
  if (percentage >= 80) return "A";
  if (percentage >= 70) return "B+";
  if (percentage >= 65) return "B";
  if (percentage >= 60) return "C+";
  if (percentage >= 50) return "C";
  if (percentage >= 45) return "D";

  return "F";
}

// Validate score
function validateScore(score, maxScore) {
  const s = Number(score);
  const m = Number(maxScore);

  return (
    score !== "" &&
    Number.isFinite(s) &&
    Number.isFinite(m) &&
    s >= 0 &&
    m > 0 &&
    s <= m
  );
}

// GET ALL RESULTS
router.get("/", async (req, res) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 15));
    const offset = (page - 1) * limit;

    const search = String(req.query.search || "").trim();
    const classId = req.query.classId || "";
    const subjectId = req.query.subjectId || "";
    const term = req.query.term || "";
    const grade = req.query.grade || "";
    const studentId = req.query.studentId || "";

    const conditions = [];
    const params = [];

    if (search) {
      conditions.push(
        "(u.full_name LIKE ? OR s.name LIKE ? OR s.code LIKE ?)"
      );

      const value = `%${search}%`;
      params.push(value, value, value);
    }

    if (classId) {
      conditions.push("r.class_id = ?");
      params.push(Number(classId));
    }

    if (subjectId) {
      conditions.push("r.subject_id = ?");
      params.push(Number(subjectId));
    }

    if (term) {
      conditions.push("r.term = ?");
      params.push(term);
    }

    if (grade) {
      conditions.push("r.grade = ?");
      params.push(grade);
    }

    if (studentId) {
      conditions.push("r.student_id = ?");
      params.push(Number(studentId));
    }

    const whereClause = conditions.length
      ? `WHERE ${conditions.join(" AND ")}`
      : "";

    const [countRows] = await db.query(
      `
      SELECT COUNT(*) AS total
      FROM results r
      INNER JOIN users u ON u.id = r.student_id
      INNER JOIN subjects s ON s.id = r.subject_id
      INNER JOIN classes c ON c.id = r.class_id
      ${whereClause}
      `,
      params
    );

    const total = Number(countRows[0].total);

    const [results] = await db.query(
      `
      SELECT
        r.id,
        r.student_id,
        r.class_id,
        r.subject_id,
        r.term,
        r.assessment_type,
        r.score,
        r.max_score,
        r.grade,
        r.remarks,
        r.exam_date,
        r.created_at,

        u.full_name AS student_name,
        u.email AS student_email,

        s.name AS subject_name,
        s.code AS subject_code,

        c.name AS class_name,
        c.section

      FROM results r
      INNER JOIN users u ON u.id = r.student_id
      INNER JOIN subjects s ON s.id = r.subject_id
      INNER JOIN classes c ON c.id = r.class_id

      ${whereClause}

      ORDER BY r.exam_date DESC, r.id DESC
      LIMIT ? OFFSET ?
      `,
      [...params, limit, offset]
    );

    const [summaryRows] = await db.query(
      `
      SELECT
        COUNT(*) AS total,
        AVG((r.score / r.max_score) * 100) AS averagePercentage,
        MAX((r.score / r.max_score) * 100) AS highestPercentage,
        MIN((r.score / r.max_score) * 100) AS lowestPercentage
      FROM results r
      INNER JOIN users u ON u.id = r.student_id
      INNER JOIN subjects s ON s.id = r.subject_id
      INNER JOIN classes c ON c.id = r.class_id
      ${whereClause}
      `,
      params
    );

    const summary = summaryRows[0];

    res.json({
      success: true,
      data: results,
      summary: {
        total: Number(summary.total || 0),
        averagePercentage:
          summary.averagePercentage !== null
            ? Number(Number(summary.averagePercentage).toFixed(2))
            : null,
        highestPercentage:
          summary.highestPercentage !== null
            ? Number(Number(summary.highestPercentage).toFixed(2))
            : null,
        lowestPercentage:
          summary.lowestPercentage !== null
            ? Number(Number(summary.lowestPercentage).toFixed(2))
            : null,
      },
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error("GET RESULTS ERROR:", error);

    res.status(500).json({
      success: false,
      message: "Failed to fetch examination results.",
    });
  }
});

// GET SINGLE RESULT
router.get("/:id", async (req, res) => {
  try {
    const resultId = Number(req.params.id);

    if (!resultId) {
      return res.status(400).json({
        success: false,
        message: "Invalid result ID.",
      });
    }

    const [results] = await db.query(
      `
      SELECT
        r.*,
        u.full_name AS student_name,
        s.name AS subject_name,
        s.code AS subject_code,
        c.name AS class_name,
        c.section
      FROM results r
      INNER JOIN users u ON u.id = r.student_id
      INNER JOIN subjects s ON s.id = r.subject_id
      INNER JOIN classes c ON c.id = r.class_id
      WHERE r.id = ?
      `,
      [resultId]
    );

    if (results.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Examination result not found.",
      });
    }

    res.json({
      success: true,
      data: results[0],
    });
  } catch (error) {
    console.error("GET SINGLE RESULT ERROR:", error);

    res.status(500).json({
      success: false,
      message: "Failed to fetch examination result.",
    });
  }
});

// RECORD EXAMINATION RESULT
router.post("/", async (req, res) => {
  try {
    const {
      studentId,
      classId,
      subjectId,
      term,
      assessmentType,
      score,
      maxScore = 100,
      remarks,
      examDate,
    } = req.body;

    if (
      !studentId ||
      !classId ||
      !subjectId ||
      !term ||
      !assessmentType
    ) {
      return res.status(400).json({
        success: false,
        message: "Student, class, subject, term and assessment type are required.",
      });
    }

    if (!validateScore(score, maxScore)) {
      return res.status(400).json({
        success: false,
        message: "Enter a valid score. Score cannot exceed the maximum score.",
      });
    }

    // Confirm student exists
    const [students] = await db.query(
      "SELECT id FROM users WHERE id = ? AND role = 'student'",
      [Number(studentId)]
    );

    if (students.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Student not found.",
      });
    }

    // Confirm class exists
    const [classes] = await db.query(
      "SELECT id FROM classes WHERE id = ?",
      [Number(classId)]
    );

    if (classes.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Class not found.",
      });
    }

    // Confirm subject is assigned to this class
    const [assignments] = await db.query(
      `
      SELECT id
      FROM class_subjects
      WHERE class_id = ? AND subject_id = ?
      `,
      [Number(classId), Number(subjectId)]
    );

    if (assignments.length === 0) {
      return res.status(400).json({
        success: false,
        message: "This subject is not assigned to the selected class.",
      });
    }

    // Confirm student is enrolled in this class
    const [enrollments] = await db.query(
      `
      SELECT id
      FROM enrollments
      WHERE student_id = ?
        AND class_id = ?
        AND status = 'active'
      `,
      [Number(studentId), Number(classId)]
    );

    if (enrollments.length === 0) {
      return res.status(400).json({
        success: false,
        message: "This student is not actively enrolled in the selected class.",
      });
    }

    const grade = calculateGrade(score, maxScore);

    const [result] = await db.query(
      `
      INSERT INTO results (
        student_id,
        class_id,
        subject_id,
        term,
        assessment_type,
        score,
        max_score,
        grade,
        remarks,
        exam_date
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
      [
        Number(studentId),
        Number(classId),
        Number(subjectId),
        term,
        assessmentType,
        Number(score),
        Number(maxScore),
        grade,
        remarks || null,
        examDate || null,
      ]
    );

    res.status(201).json({
      success: true,
      message: "Examination result recorded successfully.",
      data: {
        id: result.insertId,
        grade,
      },
    });
  } catch (error) {
    console.error("CREATE RESULT ERROR:", error);

    res.status(500).json({
      success: false,
      message: "Failed to record examination result.",
    });
  }
});

// UPDATE EXAMINATION RESULT
router.put("/:id", async (req, res) => {
  try {
    const resultId = Number(req.params.id);

    const {
      score,
      maxScore = 100,
      term,
      assessmentType,
      remarks,
      examDate,
    } = req.body;

    if (!resultId) {
      return res.status(400).json({
        success: false,
        message: "Invalid result ID.",
      });
    }

    if (!validateScore(score, maxScore)) {
      return res.status(400).json({
        success: false,
        message: "Enter a valid score. Score cannot exceed the maximum score.",
      });
    }

    const [existing] = await db.query(
      "SELECT id FROM results WHERE id = ?",
      [resultId]
    );

    if (existing.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Examination result not found.",
      });
    }

    const grade = calculateGrade(score, maxScore);

    await db.query(
      `
      UPDATE results
      SET
        score = ?,
        max_score = ?,
        grade = ?,
        term = ?,
        assessment_type = ?,
        remarks = ?,
        exam_date = ?
      WHERE id = ?
      `,
      [
        Number(score),
        Number(maxScore),
        grade,
        term,
        assessmentType,
        remarks || null,
        examDate || null,
        resultId,
      ]
    );

    res.json({
      success: true,
      message: "Examination result updated successfully.",
      data: {
        grade,
      },
    });
  } catch (error) {
    console.error("UPDATE RESULT ERROR:", error);

    res.status(500).json({
      success: false,
      message: "Failed to update examination result.",
    });
  }
});

// DELETE EXAMINATION RESULT
router.delete("/:id", async (req, res) => {
  try {
    const resultId = Number(req.params.id);

    if (!resultId) {
      return res.status(400).json({
        success: false,
        message: "Invalid result ID.",
      });
    }

    const [existing] = await db.query(
      "SELECT id FROM results WHERE id = ?",
      [resultId]
    );

    if (existing.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Examination result not found.",
      });
    }

    await db.query(
      "DELETE FROM results WHERE id = ?",
      [resultId]
    );

    res.json({
      success: true,
      message: "Examination result deleted successfully.",
    });
  } catch (error) {
    console.error("DELETE RESULT ERROR:", error);

    res.status(500).json({
      success: false,
      message: "Failed to delete examination result.",
    });
  }
});

export default router;
