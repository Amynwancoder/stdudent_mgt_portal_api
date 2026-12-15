
import express from "express";
import db from "../config/database.js";

const router = express.Router();

// GET ALL ENROLLMENTS
router.get("/", async (req, res) => {
  try {
    const [rows] = await db.query(`
      SELECT
        e.id,
        e.student_id,
        e.class_id,
        e.academic_year,
        e.status,
        e.created_at,
        u.full_name AS student_name,
        u.email AS student_email,
        c.name AS class_name,
        c.section,
        c.room,
        t.full_name AS homeroom_teacher
      FROM enrollments e
      JOIN users u ON e.student_id = u.id
      JOIN classes c ON e.class_id = c.id
      LEFT JOIN users t ON c.class_teacher_id = t.id
      ORDER BY e.created_at DESC
    `);

    res.json({
      success: true,
      data: rows,
    });
  } catch (error) {
    console.error("GET ENROLLMENTS ERROR:", error);

    res.status(500).json({
      success: false,
      message: "Failed to fetch enrollments.",
      error: error.message,
    });
  }
});


// GET STUDENTS FOR ENROLLMENT FORM
// IMPORTANT: Keep this before GET /:id
router.get("/students/list", async (req, res) => {
  try {
    const [students] = await db.query(`
      SELECT id, full_name, email
      FROM users
      WHERE role = 'student'
      ORDER BY full_name ASC
    `);

    res.json({
      success: true,
      data: students,
    });
  } catch (error) {
    console.error("GET STUDENTS ERROR:", error);

    res.status(500).json({
      success: false,
      message: "Failed to fetch students.",
      error: error.message,
    });
  }
});


// GET SINGLE ENROLLMENT
router.get("/:id", async (req, res) => {
  try {
    const [rows] = await db.query(
      `SELECT
        e.id,
        e.student_id,
        e.class_id,
        e.academic_year,
        e.status,
        e.created_at,
        u.full_name AS student_name,
        u.email AS student_email,
        c.name AS class_name,
        c.section,
        c.room,
        t.full_name AS homeroom_teacher
       FROM enrollments e
       JOIN users u ON e.student_id = u.id
       JOIN classes c ON e.class_id = c.id
       LEFT JOIN users t ON c.class_teacher_id = t.id
       WHERE e.id = ?`,
      [req.params.id]
    );

    if (rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Enrollment not found.",
      });
    }

    res.json({
      success: true,
      data: rows[0],
    });
  } catch (error) {
    console.error("GET ENROLLMENT ERROR:", error);

    res.status(500).json({
      success: false,
      message: "Failed to fetch enrollment.",
      error: error.message,
    });
  }
});


// CREATE ENROLLMENT
router.post("/", async (req, res) => {
  try {
    const { studentId, classId, academicYear, status } = req.body;

    if (!studentId || !classId || !academicYear) {
      return res.status(400).json({
        success: false,
        message: "Student, class and academic year are required.",
      });
    }

    const enrollmentStatus = status || "active";

    if (!["active", "inactive"].includes(enrollmentStatus)) {
      return res.status(400).json({
        success: false,
        message: "Invalid enrollment status.",
      });
    }

    // Check student
    const [students] = await db.query(
      "SELECT id FROM users WHERE id = ? AND role = 'student'",
      [studentId]
    );

    if (students.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Student not found.",
      });
    }

    // Check class
    const [classes] = await db.query(
      "SELECT id, capacity FROM classes WHERE id = ?",
      [classId]
    );

    if (classes.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Class not found.",
      });
    }

    // Check duplicate enrollment
    const [existing] = await db.query(
      `SELECT id
       FROM enrollments
       WHERE student_id = ?
       AND class_id = ?
       AND academic_year = ?`,
      [studentId, classId, academicYear]
    );

    if (existing.length > 0) {
      return res.status(409).json({
        success: false,
        message: "This student is already enrolled in this class for this academic year.",
      });
    }

    // Check class capacity for active enrollment
    if (enrollmentStatus === "active") {
      const [count] = await db.query(
        `SELECT COUNT(*) AS total
         FROM enrollments
         WHERE class_id = ?
         AND academic_year = ?
         AND status = 'active'`,
        [classId, academicYear]
      );

      if (Number(count[0].total) >= Number(classes[0].capacity)) {
        return res.status(400).json({
          success: false,
          message: "This class has reached its capacity.",
        });
      }
    }

    // Create enrollment
    const [result] = await db.query(
      `INSERT INTO enrollments
       (student_id, class_id, academic_year, status)
       VALUES (?, ?, ?, ?)`,
      [studentId, classId, academicYear, enrollmentStatus]
    );

    res.status(201).json({
      success: true,
      message: "Student enrolled successfully.",
      data: {
        id: result.insertId,
      },
    });
  } catch (error) {
    console.error("CREATE ENROLLMENT ERROR:", error);

    res.status(500).json({
      success: false,
      message: "Failed to create enrollment.",
      error: error.message,
    });
  }
});


// UPDATE ENROLLMENT
router.put("/:id", async (req, res) => {
  try {
    const { studentId, classId, academicYear, status } = req.body;

    if (!studentId || !classId || !academicYear || !status) {
      return res.status(400).json({
        success: false,
        message: "Student, class, academic year and status are required.",
      });
    }

    if (!["active", "inactive"].includes(status)) {
      return res.status(400).json({
        success: false,
        message: "Invalid enrollment status.",
      });
    }

    // Check existing enrollment
    const [existing] = await db.query(
      "SELECT id FROM enrollments WHERE id = ?",
      [req.params.id]
    );

    if (existing.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Enrollment not found.",
      });
    }

    // Check student
    const [students] = await db.query(
      "SELECT id FROM users WHERE id = ? AND role = 'student'",
      [studentId]
    );

    if (students.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Invalid student.",
      });
    }

    // Check class and capacity
    const [classes] = await db.query(
      "SELECT id, capacity FROM classes WHERE id = ?",
      [classId]
    );

    if (classes.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Invalid class.",
      });
    }

    // Check duplicate enrollment
    const [duplicate] = await db.query(
      `SELECT id
       FROM enrollments
       WHERE student_id = ?
       AND class_id = ?
       AND academic_year = ?
       AND id != ?`,
      [studentId, classId, academicYear, req.params.id]
    );

    if (duplicate.length > 0) {
      return res.status(409).json({
        success: false,
        message: "This student is already enrolled in this class for this academic year.",
      });
    }

    // Check capacity if activating enrollment
    if (status === "active") {
      const [count] = await db.query(
        `SELECT COUNT(*) AS total
         FROM enrollments
         WHERE class_id = ?
         AND academic_year = ?
         AND status = 'active'
         AND id != ?`,
        [classId, academicYear, req.params.id]
      );

      if (Number(count[0].total) >= Number(classes[0].capacity)) {
        return res.status(400).json({
          success: false,
          message: "This class has reached its capacity.",
        });
      }
    }

    await db.query(
      `UPDATE enrollments
       SET student_id = ?,
           class_id = ?,
           academic_year = ?,
           status = ?
       WHERE id = ?`,
      [studentId, classId, academicYear, status, req.params.id]
    );

    res.json({
      success: true,
      message: "Enrollment updated successfully.",
    });
  } catch (error) {
    console.error("UPDATE ENROLLMENT ERROR:", error);

    res.status(500).json({
      success: false,
      message: "Failed to update enrollment.",
      error: error.message,
    });
  }
});


// DELETE ENROLLMENT
router.delete("/:id", async (req, res) => {
  try {
    const [result] = await db.query(
      "DELETE FROM enrollments WHERE id = ?",
      [req.params.id]
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({
        success: false,
        message: "Enrollment not found.",
      });
    }

    res.json({
      success: true,
      message: "Enrollment deleted successfully.",
    });
  } catch (error) {
    console.error("DELETE ENROLLMENT ERROR:", error);

    res.status(500).json({
      success: false,
      message: "Failed to delete enrollment.",
      error: error.message,
    });
  }
});

export default router;
