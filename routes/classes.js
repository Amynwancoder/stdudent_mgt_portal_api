
import express from "express";
import db from "../config/database.js";

const router = express.Router();


// GET ALL TEACHERS FROM USERS TABLE
router.get("/teachers/list", async (req, res) => {
  try {
    const [teachers] = await db.query(
      `SELECT id, full_name, email, department
       FROM users
       WHERE role = 'teacher'
       ORDER BY full_name ASC`
    );

    res.json({
      success: true,
      data: teachers,
    });
  } catch (error) {
    console.error("GET TEACHERS ERROR:", error);

    res.status(500).json({
      success: false,
      message: "Failed to fetch teachers.",
    });
  }
});


// GET ALL CLASSES
router.get("/", async (req, res) => {
  try {
    const { search = "" } = req.query;
    const searchTerm = `%${search}%`;

    const [classes] = await db.query(
      `SELECT
        c.*,
        u.full_name AS teacher_name,
        (
          SELECT COUNT(*)
          FROM enrollments e
          WHERE e.class_id = c.id
          AND e.status = 'active'
        ) AS enrolled_count,
        (
          SELECT COUNT(*)
          FROM class_subjects cs
          WHERE cs.class_id = c.id
        ) AS subjects_count,
        NULL AS average_score
       FROM classes c
       LEFT JOIN users u ON c.class_teacher_id = u.id
       WHERE
         c.name LIKE ?
         OR c.section LIKE ?
         OR c.room LIKE ?
         OR u.full_name LIKE ?
       ORDER BY c.name ASC, c.section ASC`,
      [searchTerm, searchTerm, searchTerm, searchTerm]
    );

    res.json({
      success: true,
      data: classes,
    });
  } catch (error) {
    console.error("GET CLASSES ERROR:", error);

    res.status(500).json({
      success: false,
      message: "Failed to fetch classes.",
    });
  }
});


// GET SINGLE CLASS WITH STUDENTS AND SUBJECTS
router.get("/:id", async (req, res) => {
  try {
    const { id } = req.params;

    const [classes] = await db.query(
      `SELECT
        c.*,
        u.full_name AS teacher_name
       FROM classes c
       LEFT JOIN users u ON c.class_teacher_id = u.id
       WHERE c.id = ?`,
      [id]
    );

    if (classes.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Class not found.",
      });
    }

    // FETCH ENROLLED STUDENTS
    const [students] = await db.query(
      `SELECT
        e.id AS enrollment_id,
        e.student_id,
        e.status AS enrollment_status,
        u.full_name,
        u.email
       FROM enrollments e
       INNER JOIN users u ON e.student_id = u.id
       WHERE e.class_id = ?
       AND e.status = 'active'
       ORDER BY u.full_name ASC`,
      [id]
    );

    // FETCH ASSIGNED SUBJECTS
    const [subjects] = await db.query(
      `SELECT
        cs.id AS assignment_id,
        cs.subject_id,
        s.code,
        s.name,
        s.credits,
        s.max_score,
        cs.teacher_id,
        u.full_name AS teacher_name
       FROM class_subjects cs
       INNER JOIN subjects s ON cs.subject_id = s.id
       LEFT JOIN users u ON cs.teacher_id = u.id
       WHERE cs.class_id = ?
       ORDER BY s.name ASC`,
      [id]
    );

    res.json({
      success: true,
      data: {
        ...classes[0],
        students,
        subjects,
        enrolled_count: students.length,
        subjects_count: subjects.length,
      },
    });
  } catch (error) {
    console.error("GET CLASS DETAILS ERROR:", error);

    res.status(500).json({
      success: false,
      message: "Failed to fetch class details.",
    });
  }
});


// ASSIGN SUBJECT TO CLASS
router.post("/:id/subjects", async (req, res) => {
  try {
    const { id } = req.params;
    const { subjectId, teacherId } = req.body;

    if (!subjectId) {
      return res.status(400).json({
        success: false,
        message: "Please select a subject.",
      });
    }

    // CHECK CLASS
    const [classes] = await db.query(
      "SELECT id FROM classes WHERE id = ?",
      [id]
    );

    if (classes.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Class not found.",
      });
    }

    // CHECK SUBJECT
    const [subjects] = await db.query(
      "SELECT id FROM subjects WHERE id = ?",
      [subjectId]
    );

    if (subjects.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Subject not found.",
      });
    }

    // CHECK TEACHER
    if (teacherId) {
      const [teachers] = await db.query(
        `SELECT id FROM users
         WHERE id = ? AND role = 'teacher'`,
        [teacherId]
      );

      if (teachers.length === 0) {
        return res.status(400).json({
          success: false,
          message: "Selected teacher does not exist.",
        });
      }
    }

    // CHECK DUPLICATE
    const [existing] = await db.query(
      `SELECT id FROM class_subjects
       WHERE class_id = ? AND subject_id = ?`,
      [id, subjectId]
    );

    if (existing.length > 0) {
      return res.status(409).json({
        success: false,
        message: "This subject is already assigned to this class.",
      });
    }

    await db.query(
      `INSERT INTO class_subjects
       (class_id, subject_id, teacher_id)
       VALUES (?, ?, ?)`,
      [id, subjectId, teacherId || null]
    );

    res.status(201).json({
      success: true,
      message: "Subject assigned to class successfully.",
    });
  } catch (error) {
    console.error("ASSIGN SUBJECT ERROR:", error);

    res.status(500).json({
      success: false,
      message: "Failed to assign subject to class.",
    });
  }
});


// REMOVE SUBJECT FROM CLASS
router.delete("/:id/subjects/:subjectId", async (req, res) => {
  try {
    const { id, subjectId } = req.params;

    const [result] = await db.query(
      `DELETE FROM class_subjects
       WHERE class_id = ? AND subject_id = ?`,
      [id, subjectId]
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({
        success: false,
        message: "Subject assignment not found.",
      });
    }

    res.json({
      success: true,
      message: "Subject removed from class successfully.",
    });
  } catch (error) {
    console.error("REMOVE CLASS SUBJECT ERROR:", error);

    res.status(500).json({
      success: false,
      message: "Failed to remove subject from class.",
    });
  }
});


// CREATE CLASS
router.post("/", async (req, res) => {
  try {
    const {
      name,
      section,
      academicYear,
      room,
      capacity,
      classTeacherId,
    } = req.body;

    if (!name?.trim()) {
      return res.status(400).json({
        success: false,
        message: "Class name is required.",
      });
    }

    if (!section?.trim()) {
      return res.status(400).json({
        success: false,
        message: "Section is required.",
      });
    }

    const classCapacity = Number(capacity || 35);

    if (!Number.isInteger(classCapacity) || classCapacity <= 0) {
      return res.status(400).json({
        success: false,
        message: "Capacity must be a positive whole number.",
      });
    }

    if (classTeacherId) {
      const [teachers] = await db.query(
        `SELECT id FROM users
         WHERE id = ? AND role = 'teacher'`,
        [classTeacherId]
      );

      if (teachers.length === 0) {
        return res.status(400).json({
          success: false,
          message: "Selected teacher does not exist.",
        });
      }
    }

    const [existing] = await db.query(
      `SELECT id FROM classes
       WHERE name = ? AND section = ? AND academic_year = ?`,
      [name.trim(), section.trim(), academicYear || "2026/2027"]
    );

    if (existing.length > 0) {
      return res.status(409).json({
        success: false,
        message: "This class already exists for the selected academic year.",
      });
    }

    const [result] = await db.query(
      `INSERT INTO classes
       (name, section, academic_year, room, capacity, class_teacher_id)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        name.trim(),
        section.trim(),
        academicYear || "2026/2027",
        room || null,
        classCapacity,
        classTeacherId || null,
      ]
    );

    res.status(201).json({
      success: true,
      message: "Class created successfully.",
      data: {
        id: result.insertId,
      },
    });
  } catch (error) {
    console.error("CREATE CLASS ERROR:", error);

    res.status(500).json({
      success: false,
      message: "Failed to create class.",
    });
  }
});


// UPDATE CLASS
router.put("/:id", async (req, res) => {
  try {
    const { id } = req.params;

    const {
      name,
      section,
      academicYear,
      room,
      capacity,
      classTeacherId,
    } = req.body;

    if (!name?.trim() || !section?.trim()) {
      return res.status(400).json({
        success: false,
        message: "Class name and section are required.",
      });
    }

    const classCapacity = Number(capacity || 35);

    if (!Number.isInteger(classCapacity) || classCapacity <= 0) {
      return res.status(400).json({
        success: false,
        message: "Capacity must be a positive whole number.",
      });
    }

    const [currentClass] = await db.query(
      "SELECT id FROM classes WHERE id = ?",
      [id]
    );

    if (currentClass.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Class not found.",
      });
    }

    if (classTeacherId) {
      const [teachers] = await db.query(
        `SELECT id FROM users
         WHERE id = ? AND role = 'teacher'`,
        [classTeacherId]
      );

      if (teachers.length === 0) {
        return res.status(400).json({
          success: false,
          message: "Selected teacher does not exist.",
        });
      }
    }

    const [duplicates] = await db.query(
      `SELECT id FROM classes
       WHERE name = ?
       AND section = ?
       AND academic_year = ?
       AND id != ?`,
      [
        name.trim(),
        section.trim(),
        academicYear || "2026/2027",
        id,
      ]
    );

    if (duplicates.length > 0) {
      return res.status(409).json({
        success: false,
        message: "Another class already exists with these details.",
      });
    }

    await db.query(
      `UPDATE classes SET
        name = ?,
        section = ?,
        academic_year = ?,
        room = ?,
        capacity = ?,
        class_teacher_id = ?
       WHERE id = ?`,
      [
        name.trim(),
        section.trim(),
        academicYear || "2026/2027",
        room || null,
        classCapacity,
        classTeacherId || null,
        id,
      ]
    );

    res.json({
      success: true,
      message: "Class updated successfully.",
    });
  } catch (error) {
    console.error("UPDATE CLASS ERROR:", error);

    res.status(500).json({
      success: false,
      message: "Failed to update class.",
    });
  }
});


// DELETE CLASS
router.delete("/:id", async (req, res) => {
  try {
    const { id } = req.params;

    const [existing] = await db.query(
      "SELECT id FROM classes WHERE id = ?",
      [id]
    );

    if (existing.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Class not found.",
      });
    }

    await db.query(
      "DELETE FROM classes WHERE id = ?",
      [id]
    );

    res.json({
      success: true,
      message: "Class deleted successfully.",
    });
  } catch (error) {
    console.error("DELETE CLASS ERROR:", error);

    res.status(500).json({
      success: false,
      message: "Failed to delete class. It may have related records.",
    });
  }
});

export default router;
