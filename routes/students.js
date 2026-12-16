
import express from "express";
import db from "../config/database.js";

const router = express.Router();


// =====================================
// STUDENT DASHBOARD
// GET /api/auth/students/:id/dashboard
// =====================================

router.get("/:id/dashboard", async (req, res) => {
  try {
    const studentId = Number(req.params.id);

    if (!studentId) {
      return res.status(400).json({
        success: false,
        message: "Invalid student ID."
      });
    }

    // Student information and current class
    const [students] = await db.query(
      `SELECT
        u.id,
        u.full_name,
        u.email,
        u.student_code,
        u.date_of_birth,
        u.gender,
        u.created_at,
        e.status AS enrollment_status,
        e.academic_year,
        c.id AS class_id,
        c.name AS class_name,
        c.section
      FROM users u
      LEFT JOIN enrollments e ON e.id = (
        SELECT e2.id
        FROM enrollments e2
        WHERE e2.student_id = u.id
          AND e2.status = 'active'
        ORDER BY e2.id DESC
        LIMIT 1
      )
      LEFT JOIN classes c ON c.id = e.class_id
      WHERE u.id = ? AND u.role = 'student'
      LIMIT 1`,
      [studentId]
    );

    if (!students.length) {
      return res.status(404).json({
        success: false,
        message: "Student not found."
      });
    }

    const student = students[0];

    // Subjects assigned to the student's class
    let subjects = [];

    if (student.class_id) {
      const [subjectRows] = await db.query(
        `SELECT
          s.id,
          s.name,
          s.code
        FROM class_subjects cs
        INNER JOIN subjects s ON s.id = cs.subject_id
        WHERE cs.class_id = ?
        ORDER BY s.name ASC`,
        [student.class_id]
      );

      subjects = subjectRows;
    }

    // Examination statistics
    const [statsRows] = await db.query(
      `SELECT
        COUNT(*) AS examinations_taken,
        ROUND(
          AVG((score / NULLIF(max_score, 0)) * 100),
          2
        ) AS overall_average
      FROM results
      WHERE student_id = ?`,
      [studentId]
    );

    // Recent examination results
    const [recentResults] = await db.query(
      `SELECT
        r.id,
        s.name AS subject_name,
        s.code AS subject_code,
        r.term,
        r.assessment_type,
        r.score,
        r.max_score,
        r.grade,
        r.remarks
      FROM results r
      INNER JOIN subjects s ON s.id = r.subject_id
      WHERE r.student_id = ?
      ORDER BY r.id DESC
      LIMIT 5`,
      [studentId]
    );

    res.json({
      success: true,
      data: {
        student,
        statistics: {
          current_class: student.class_name
            ? `${student.class_name} ${student.section || ""}`.trim()
            : "Not Assigned",
          enrolled_subjects: subjects.length,
          overall_average: statsRows[0].overall_average,
          examinations_taken: Number(statsRows[0].examinations_taken)
        },
        subjects,
        recent_results: recentResults
      }
    });

  } catch (error) {
    console.error("STUDENT DASHBOARD ERROR:", error);

    res.status(500).json({
      success: false,
      message: "Failed to fetch student dashboard.",
      error: error.message
    });
  }
});


// GET SINGLE STUDENT
router.get("/:id", async (req, res) => {
  try {
    const studentId = Number(req.params.id);

    if (!studentId) {
      return res.status(400).json({
        success: false,
        message: "Invalid student ID.",
      });
    }

    // Get student information
   const [students] = await db.query(
  `SELECT
      u.id,
      u.full_name,
      u.email,
      u.student_code,
      u.date_of_birth,
      u.gender,
      u.created_at,
      e.status AS enrollment_status,
      e.academic_year,
      c.id AS class_id,
      c.name AS class_name,
      c.section
   FROM users u
   LEFT JOIN enrollments e
      ON e.student_id = u.id
      AND e.status = 'active'
   LEFT JOIN classes c
      ON c.id = e.class_id
   WHERE u.id = ?
      AND u.role = 'student'
   ORDER BY e.id DESC
   LIMIT 1`,
  [studentId]
);

    if (students.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Student not found.",
      });
    }

    const student = students[0];

    // Get student's enrollment history
    const [enrollments] = await db.query(
      `SELECT
        e.id,
        e.class_id,
        e.academic_year,
        e.status,
        c.name AS class_name,
        c.section
      FROM enrollments e
      INNER JOIN classes c ON c.id = e.class_id
      WHERE e.student_id = ?
      ORDER BY e.id DESC`,
      [studentId]
    );

    // Get latest enrollment status
    const activeEnrollment = enrollments.find(
      (enrollment) => enrollment.status === "active"
    );

    res.json({
      success: true,
      data: {
        ...student,
        enrollment_status: activeEnrollment
          ? "Active"
          : enrollments.length > 0
            ? "Inactive"
            : "Not Enrolled",

        enrollments,

        // Examination results will be connected when we build
        // the examination/results module.
        results: [],

        summary: {
          totalExams: 0,
          averageScore: null,
          highestScore: null,
        },
      },
    });

  } catch (error) {
    console.error("GET SINGLE STUDENT ERROR:", error);

    res.status(500).json({
      success: false,
      message: "Failed to fetch student profile.",
    });
  }
});



router.put("/:id", async (req, res) => {
  try {
    const studentId = Number(req.params.id);

    const {
      fullName,
      email,
      guardianName,
      guardianPhone,
      address,
    } = req.body;

    if (!studentId || !fullName?.trim() || !email?.trim()) {
      return res.status(400).json({
        success: false,
        message: "Full name and email are required.",
      });
    }

    // Check that the student exists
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

    // Check whether another user already uses this email
    const [existingEmail] = await db.query(
      "SELECT id FROM users WHERE email = ? AND id != ?",
      [email.trim(), studentId]
    );

    if (existingEmail.length > 0) {
      return res.status(409).json({
        success: false,
        message: "This email address is already in use.",
      });
    }

    // Update student details
    await db.query(
      `UPDATE users
       SET full_name = ?,
           email = ?,
           guardian_name = ?,
           guardian_phone = ?,
           address = ?
       WHERE id = ? AND role = 'student'`,
      [
        fullName.trim(),
        email.trim(),
        guardianName || null,
        guardianPhone || null,
        address || null,
        studentId,
      ]
    );

    res.json({
      success: true,
      message: "Student record updated successfully.",
    });

  } catch (error) {
    console.error("UPDATE STUDENT ERROR:", error);

    res.status(500).json({
      success: false,
      message: "Failed to update student record.",
    });
  }
});



router.delete("/:id", async (req, res) => {
  try {
    const studentId = Number(req.params.id);

    if (!studentId) {
      return res.status(400).json({
        success: false,
        message: "Invalid student ID.",
      });
    }

    // Check whether the student exists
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

    // Delete the student
    await db.query(
      "DELETE FROM users WHERE id = ? AND role = 'student'",
      [studentId]
    );

    res.json({
      success: true,
      message: "Student deleted successfully.",
    });

  } catch (error) {
    console.error("DELETE STUDENT ERROR:", error);

    res.status(500).json({
      success: false,
      message: "Failed to delete student.",
    });
  }
});


// GET ALL STUDENTS
router.get("/", async (req, res) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 10));
    const offset = (page - 1) * limit;

    const search = String(req.query.search || "").trim();
    const classId = req.query.classId || "";

    const allowedSort = ["created_at", "full_name"];
    const sortBy = allowedSort.includes(req.query.sortBy)
      ? req.query.sortBy
      : "created_at";

    const sortOrder =
      String(req.query.sortOrder).toUpperCase() === "ASC" ? "ASC" : "DESC";

    const conditions = ["u.role = 'student'"];
    const params = [];

    if (search) {
      conditions.push(
        "(u.full_name LIKE ? OR u.email LIKE ? OR u.guardian_name LIKE ? OR u.guardian_phone LIKE ?)"
      );
      const searchValue = `%${search}%`;
      params.push(searchValue, searchValue, searchValue, searchValue);
    }

    if (classId) {
      conditions.push("e.class_id = ?");
      params.push(Number(classId));
    }

    const whereClause = conditions.join(" AND ");

    const [countRows] = await db.query(
      `
      SELECT COUNT(*) AS total
      FROM users u
      LEFT JOIN (
        SELECT e1.*
        FROM enrollments e1
        INNER JOIN (
          SELECT student_id, MAX(id) AS latest_id
          FROM enrollments
          WHERE status = 'active'
          GROUP BY student_id
        ) latest ON latest.latest_id = e1.id
      ) e ON e.student_id = u.id
      WHERE ${whereClause}
      `,
      params
    );

    const total = Number(countRows[0].total);

    const [students] = await db.query(
      `
      SELECT
        u.id,
        u.full_name,
        u.email,
        u.guardian_name,
        u.guardian_phone,
        u.address,
        u.created_at,
        e.class_id,
        c.name AS current_class_name,
        c.section,
        e.status AS enrollment_status
      FROM users u
      LEFT JOIN (
        SELECT e1.*
        FROM enrollments e1
        INNER JOIN (
          SELECT student_id, MAX(id) AS latest_id
          FROM enrollments
          WHERE status = 'active'
          GROUP BY student_id
        ) latest ON latest.latest_id = e1.id
      ) e ON e.student_id = u.id
      LEFT JOIN classes c ON c.id = e.class_id
      WHERE ${whereClause}
      ORDER BY u.${sortBy} ${sortOrder}
      LIMIT ? OFFSET ?
      `,
      [...params, limit, offset]
    );

    res.json({
      success: true,
      data: students,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error("GET STUDENTS ERROR:", error);

    res.status(500).json({
      success: false,
      message: "Failed to fetch students.",
    });
  }
});



// CREATE STUDENT
// POST /api/auth/students

router.post("/", async (req, res) => {
  try {
    const {
      fullName,
      email,
      password,
      studentCode,
      dateOfBirth,
      gender,
      guardianName,
      guardianPhone,
      address,
      classId,
      enrollmentStatus
    } = req.body;

    if (!fullName || !email || !password) {
      return res.status(400).json({
        success: false,
        message: "Full name, email and password are required."
      });
    }

    // Check duplicate email
    const [existing] = await db.query(
      "SELECT id FROM users WHERE email = ?",
      [email.trim().toLowerCase()]
    );

    if (existing.length > 0) {
      return res.status(409).json({
        success: false,
        message: "Email already exists."
      });
    }

    // Generate student code if empty
    const code = studentCode?.trim() ||
      `STU-${Date.now()}`;

    const hashedPassword = await bcrypt.hash(password, 12);

    const [result] = await db.query(
      `INSERT INTO users (
        full_name,
        email,
        password,
        role,
        student_code,
        date_of_birth,
        gender,
        guardian_name,
        guardian_phone,
        address
      ) VALUES (?, ?, ?, 'student', ?, ?, ?, ?, ?, ?)`,
      [
        fullName.trim(),
        email.trim().toLowerCase(),
        hashedPassword,
        code,
        dateOfBirth || null,
        gender || null,
        guardianName || null,
        guardianPhone || null,
        address || null
      ]
    );

    // Assign class if selected
    if (classId) {
      await db.query(
        `INSERT INTO enrollments (
          student_id,
          class_id,
          academic_year,
          status
        ) VALUES (?, ?, ?, ?)`,
        [
          result.insertId,
          classId,
          "2026/2027",
          enrollmentStatus || "active"
        ]
      );
    }

    res.status(201).json({
      success: true,
      message: "Student created successfully.",
      studentId: result.insertId
    });

  } catch (error) {
    console.error("CREATE STUDENT ERROR:", error);

    res.status(500).json({
      success: false,
      message: "Failed to create student.",
      error: error.message
    });
  }
});


export default router;
