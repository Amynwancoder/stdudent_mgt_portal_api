
import express from "express";
import db from "../config/database.js";

const router = express.Router();


// GET SUBJECTS
router.get("/", async (req, res) => {
  try {
    const { search = "", studentId } = req.query;
    const searchTerm = `%${search}%`;

    let subjects;

    if (studentId) {
      // STUDENT: Get only subjects assigned to their active class
      const id = Number(studentId);

      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({
          success: false,
          message: "Invalid student ID."
        });
      }

      const [rows] = await db.query(
        `SELECT DISTINCT
          s.*
        FROM subjects s
        INNER JOIN class_subjects cs
          ON cs.subject_id = s.id
        INNER JOIN enrollments e
          ON e.class_id = cs.class_id
        INNER JOIN users u
          ON u.id = e.student_id
        WHERE u.id = ?
          AND u.role = 'student'
          AND e.status = 'active'
          AND (s.code LIKE ? OR s.name LIKE ?)
        ORDER BY s.name ASC`,
        [id, searchTerm, searchTerm]
      );

      subjects = rows;

    } else {
      // ADMIN / TEACHER: Get all subjects
      const [rows] = await db.query(
        `SELECT
          s.*,
          (
            SELECT COUNT(*)
            FROM class_subjects cs
            WHERE cs.subject_id = s.id
          ) AS classes_count
        FROM subjects s
        WHERE s.code LIKE ? OR s.name LIKE ?
        ORDER BY s.name ASC`,
        [searchTerm, searchTerm]
      );

      subjects = rows;
    }

    res.json({
      success: true,
      data: subjects
    });

  } catch (error) {
    console.error("GET SUBJECTS ERROR:", error);

    res.status(500).json({
      success: false,
      message: "Failed to fetch subjects.",
      error: error.message
    });
  }
});



// GET SINGLE SUBJECT
router.get("/:id", async (req, res) => {
  try {
    const [subjects] = await db.query(
      "SELECT * FROM subjects WHERE id = ?",
      [req.params.id]
    );

    if (subjects.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Subject not found.",
      });
    }

    res.json({
      success: true,
      data: subjects[0],
    });
  } catch (error) {
    console.error("GET SUBJECT ERROR:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch subject.",
    });
  }
});


// CREATE SUBJECT
router.post("/", async (req, res) => {
  try {
    const {
      code,
      name,
      description,
      credits,
      maxScore,
    } = req.body;

    if (!code?.trim() || !name?.trim()) {
      return res.status(400).json({
        success: false,
        message: "Subject code and name are required.",
      });
    }

    const subjectCredits = Number(credits ?? 3);
    const maximumScore = Number(maxScore ?? 100);

    if (!Number.isInteger(subjectCredits) || subjectCredits <= 0) {
      return res.status(400).json({
        success: false,
        message: "Credits must be a positive whole number.",
      });
    }

    if (!Number.isFinite(maximumScore) || maximumScore <= 0 || maximumScore > 999.99) {
      return res.status(400).json({
        success: false,
        message: "Maximum score must be between 0 and 999.99.",
      });
    }

    const [existing] = await db.query(
      "SELECT id FROM subjects WHERE code = ?",
      [code.trim()]
    );

    if (existing.length > 0) {
      return res.status(409).json({
        success: false,
        message: "Subject code already exists.",
      });
    }

    const [result] = await db.query(
      `INSERT INTO subjects
       (code, name, description, credits, max_score)
       VALUES (?, ?, ?, ?, ?)`,
      [
        code.trim(),
        name.trim(),
        description?.trim() || null,
        subjectCredits,
        maximumScore,
      ]
    );

    res.status(201).json({
      success: true,
      message: "Subject created successfully.",
      data: { id: result.insertId },
    });
  } catch (error) {
    console.error("CREATE SUBJECT ERROR:", error);
    res.status(500).json({
      success: false,
      message: "Failed to create subject.",
    });
  }
});


// UPDATE SUBJECT
router.put("/:id", async (req, res) => {
  try {
    const { code, name, description, credits, maxScore } = req.body;
    const { id } = req.params;

    if (!code?.trim() || !name?.trim()) {
      return res.status(400).json({
        success: false,
        message: "Subject code and name are required.",
      });
    }

    const subjectCredits = Number(credits ?? 3);
    const maximumScore = Number(maxScore ?? 100);

    if (!Number.isInteger(subjectCredits) || subjectCredits <= 0) {
      return res.status(400).json({
        success: false,
        message: "Credits must be a positive whole number.",
      });
    }

    if (!Number.isFinite(maximumScore) || maximumScore <= 0 || maximumScore > 999.99) {
      return res.status(400).json({
        success: false,
        message: "Maximum score must be between 0 and 999.99.",
      });
    }

    const [existing] = await db.query(
      "SELECT id FROM subjects WHERE id = ?",
      [id]
    );

    if (existing.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Subject not found.",
      });
    }

    const [duplicates] = await db.query(
      "SELECT id FROM subjects WHERE code = ? AND id != ?",
      [code.trim(), id]
    );

    if (duplicates.length > 0) {
      return res.status(409).json({
        success: false,
        message: "Another subject already uses this code.",
      });
    }

    await db.query(
      `UPDATE subjects SET
        code = ?,
        name = ?,
        description = ?,
        credits = ?,
        max_score = ?
       WHERE id = ?`,
      [
        code.trim(),
        name.trim(),
        description?.trim() || null,
        subjectCredits,
        maximumScore,
        id,
      ]
    );

    res.json({
      success: true,
      message: "Subject updated successfully.",
    });
  } catch (error) {
    console.error("UPDATE SUBJECT ERROR:", error);
    res.status(500).json({
      success: false,
      message: "Failed to update subject.",
    });
  }
});


// DELETE SUBJECT
router.delete("/:id", async (req, res) => {
  try {
    const [existing] = await db.query(
      "SELECT id FROM subjects WHERE id = ?",
      [req.params.id]
    );

    if (existing.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Subject not found.",
      });
    }

    await db.query(
      "DELETE FROM subjects WHERE id = ?",
      [req.params.id]
    );

    res.json({
      success: true,
      message: "Subject deleted successfully.",
    });
  } catch (error) {
    console.error("DELETE SUBJECT ERROR:", error);
    res.status(500).json({
      success: false,
      message: "Failed to delete subject.",
    });
  }
});

export default router;
