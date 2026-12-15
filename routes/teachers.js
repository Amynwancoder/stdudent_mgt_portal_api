
import express from "express";
import db from "../config/database.js";

const router = express.Router();


router.put("/:id", async (req, res) => {
  try {
    const teacherId = Number(req.params.id);

    const {
      fullName,
      email,
      department,
      qualification,
      phone,
    } = req.body;

    if (!teacherId || !fullName?.trim() || !email?.trim() || !department?.trim()) {
      return res.status(400).json({
        success: false,
        message: "Full name, email and department are required.",
      });
    }

    const [teachers] = await db.query(
      "SELECT id FROM users WHERE id = ? AND role = 'teacher'",
      [teacherId]
    );

    if (teachers.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Teacher not found.",
      });
    }

    const [existingEmail] = await db.query(
      "SELECT id FROM users WHERE email = ? AND id != ?",
      [email.trim(), teacherId]
    );

    if (existingEmail.length > 0) {
      return res.status(409).json({
        success: false,
        message: "This email address is already in use.",
      });
    }

    await db.query(
      `UPDATE users
       SET full_name = ?,
           email = ?,
           department = ?,
           qualification = ?,
           phone = ?
       WHERE id = ? AND role = 'teacher'`,
      [
        fullName.trim(),
        email.trim(),
        department.trim(),
        qualification || null,
        phone || null,
        teacherId,
      ]
    );

    res.json({
      success: true,
      message: "Teacher profile updated successfully.",
    });

  } catch (error) {
    console.error("UPDATE TEACHER ERROR:", error);

    res.status(500).json({
      success: false,
      message: "Failed to update teacher profile.",
    });
  }
});


router.delete("/:id", async (req, res) => {
  try {
    const teacherId = Number(req.params.id);

    if (!teacherId) {
      return res.status(400).json({
        success: false,
        message: "Invalid teacher ID.",
      });
    }

    const [teachers] = await db.query(
      "SELECT id FROM users WHERE id = ? AND role = 'teacher'",
      [teacherId]
    );

    if (teachers.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Teacher not found.",
      });
    }

    await db.query(
      "DELETE FROM users WHERE id = ? AND role = 'teacher'",
      [teacherId]
    );

    res.json({
      success: true,
      message: "Teacher deleted successfully.",
    });

  } catch (error) {
    console.error("DELETE TEACHER ERROR:", error);

    res.status(500).json({
      success: false,
      message: "Failed to delete teacher.",
    });
  }
});


// GET ALL TEACHERS
router.get("/", async (req, res) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 12));
    const offset = (page - 1) * limit;

    const search = String(req.query.search || "").trim();
    const department = String(req.query.department || "").trim();

    const conditions = ["role = 'teacher'"];
    const params = [];

    if (search) {
      conditions.push(
        "(full_name LIKE ? OR email LIKE ? OR department LIKE ?)"
      );

      const value = `%${search}%`;
      params.push(value, value, value);
    }

    if (department) {
      conditions.push("department = ?");
      params.push(department);
    }

    const whereClause = conditions.join(" AND ");

    // Total teachers
    const [countResult] = await db.query(
      `SELECT COUNT(*) AS total
       FROM users
       WHERE ${whereClause}`,
      params
    );

    const total = Number(countResult[0].total);

    // Fetch teachers
    const [teachers] = await db.query(
      `SELECT
          id,
          full_name,
          email,
          department,
          qualification,
          phone,
          created_at
       FROM users
       WHERE ${whereClause}
       ORDER BY full_name ASC
       LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );

    // Available departments
    const [departmentRows] = await db.query(
      `SELECT DISTINCT department
       FROM users
       WHERE role = 'teacher'
       AND department IS NOT NULL
       AND department != ''
       ORDER BY department ASC`
    );

    res.json({
      success: true,
      data: teachers.map((teacher) => ({
        ...teacher,
        employee_code: null,
        status: "active",
        hire_date: null,
        homeroom_classes_count: 0,
        subjects_assigned_count: 0,
      })),
      departments: departmentRows.map((row) => row.department),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });

  } catch (error) {
    console.error("GET TEACHERS ERROR:", error);

    res.status(500).json({
      success: false,
      message: "Failed to fetch teachers.",
    });
  }
});

export default router;
