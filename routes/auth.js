import express from "express";
import bcrypt from "bcryptjs";
import db from "../config/database.js";

const router = express.Router();

router.post("/register", async (req, res) => {
  try {
    const {
      fullName,
      email,
      password,
      role,
      department,
      qualification,
      guardianName,
      guardianPhone,
    } = req.body;

    if (!fullName || !email || !password || !role) {
      return res.status(400).json({
        success: false,
        message: "Please fill in all required fields",
      });
    }

    if (!["student", "teacher"].includes(role)) {
      return res.status(400).json({
        success: false,
        message: "Invalid registration role",
      });
    }

    if (role === "teacher" && (!department || !qualification)) {
      return res.status(400).json({
        success: false,
        message: "Department and qualification are required",
      });
    }

    if (role === "student" && (!guardianName || !guardianPhone)) {
      return res.status(400).json({
        success: false,
        message: "Guardian name and phone are required",
      });
    }

    if (password.length < 8) {
      return res.status(400).json({
        success: false,
        message: "Password must be at least 8 characters",
      });
    }

    const normalizedEmail = email.trim().toLowerCase();

    const [existingUser] = await db.execute(
      "SELECT id FROM users WHERE email = ?",
      [normalizedEmail],
    );

    if (existingUser.length > 0) {
      return res.status(409).json({
        success: false,
        message: "An account with this email already exists",
      });
    }

    const hashedPassword = await bcrypt.hash(password, 12);

    const [result] = await db.execute(
      `INSERT INTO users (
                full_name,
                email,
                password,
                role,
                department,
                qualification,
                guardian_name,
                guardian_phone
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        fullName.trim(),
        normalizedEmail,
        hashedPassword,
        role,
        role === "teacher" ? department.trim() : null,
        role === "teacher" ? qualification.trim() : null,
        role === "student" ? guardianName.trim() : null,
        role === "student" ? guardianPhone.trim() : null,
      ],
    );

    return res.status(201).json({
      success: true,
      message: `${role} account created successfully`,
      user: {
        id: result.insertId,
        full_name: fullName.trim(),
        email: normalizedEmail,
        role,
      },
    });
  } catch (error) {
    console.error("REGISTRATION ERROR:", error);

    if (error.code === "ER_DUP_ENTRY") {
      return res.status(409).json({
        success: false,
        message: "Email address already registered",
      });
    }

    return res.status(500).json({
      success: false,
      message: "Registration failed. Please try again.",
    });
  }
});


router.post("/login", async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: "Please enter your email and password",
        errors: {
          ...(!email ? { email: "Email address is required" } : {}),
          ...(!password ? { password: "Password is required" } : {})
        }
      });
    }

    const normalizedEmail = email.trim().toLowerCase();

    const [users] = await db.execute(
      `SELECT
        id,
        full_name,
        email,
        password,
        role,
        department,
        qualification,
        guardian_name,
        guardian_phone
       FROM users
       WHERE email = ?
       LIMIT 1`,
      [normalizedEmail]
    );

    // Check whether email exists
    if (users.length === 0) {
      return res.status(401).json({
        success: false,
        message: "Email address not found",
        errors: {
          email: "No account is registered with this email address"
        }
      });
    }

    const user = users[0];

    // Check password
    const passwordMatch = await bcrypt.compare(
      password,
      user.password
    );

    if (!passwordMatch) {
      return res.status(401).json({
        success: false,
        message: "Incorrect password",
        errors: {
          password: "The password you entered is incorrect"
        }
      });
    }

    if (!["student", "teacher"].includes(user.role)) {
      return res.status(403).json({
        success: false,
        message: "This account role cannot use this login"
      });
    }

    return res.status(200).json({
      success: true,
      message: "Login successful",
      user: {
        id: user.id,
        full_name: user.full_name,
        email: user.email,
        role: user.role,
        department: user.department,
        qualification: user.qualification,
        guardian_name: user.guardian_name,
        guardian_phone: user.guardian_phone
      }
    });

  } catch (error) {
    console.error("LOGIN ERROR:", error);

    return res.status(500).json({
      success: false,
      message: "Login failed. Please try again."
    });
  }
});


/* =====================================
   GET USER PROFILE
===================================== */

router.get("/profile/:id", async (req, res) => {
  try {
    const userId = Number(req.params.id);

    if (!Number.isInteger(userId) || userId <= 0) {
      return res.status(400).json({
        success: false,
        message: "Invalid user ID"
      });
    }

    const [users] = await db.execute(
      `SELECT
        id,
        full_name,
        email,
        role,
        phone,
        department,
        qualification,
        address,
        guardian_name,
        guardian_phone,
        created_at
      FROM users
      WHERE id = ?
      LIMIT 1`,
      [userId]
    );

    if (users.length === 0) {
      return res.status(404).json({
        success: false,
        message: "User profile not found"
      });
    }

    return res.status(200).json({
      success: true,
      message: "Profile retrieved successfully",
      user: users[0]
    });

  } catch (error) {
    console.error("GET PROFILE ERROR:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to retrieve profile"
    });
  }
});



/* =====================================
   UPDATE USER PROFILE
===================================== */

router.put("/profile/:id", async (req, res) => {
  try {
    const userId = Number(req.params.id);

    const {
      fullName,
      phone,
      department,
      qualification,
      address,
      guardianName,
      guardianPhone
    } = req.body;

    if (!Number.isInteger(userId) || userId <= 0) {
      return res.status(400).json({
        success: false,
        message: "Invalid user ID"
      });
    }

    if (!fullName || fullName.trim().length < 2) {
      return res.status(400).json({
        success: false,
        message: "Full name must be at least 2 characters"
      });
    }

    // Check if user exists
    const [users] = await db.execute(
      "SELECT id, role FROM users WHERE id = ? LIMIT 1",
      [userId]
    );

    if (users.length === 0) {
      return res.status(404).json({
        success: false,
        message: "User not found"
      });
    }

    const role = users[0].role;

    // Validate teacher fields
    if (
      role === "teacher" &&
      (!department?.trim() || !qualification?.trim())
    ) {
      return res.status(400).json({
        success: false,
        message: "Department and qualification are required"
      });
    }

    // Validate student fields
    if (
      role === "student" &&
      (!guardianName?.trim() || !guardianPhone?.trim())
    ) {
      return res.status(400).json({
        success: false,
        message: "Guardian name and phone are required"
      });
    }

    // Update user information
    await db.execute(
      `UPDATE users SET
        full_name = ?,
        phone = ?,
        department = ?,
        qualification = ?,
        address = ?,
        guardian_name = ?,
        guardian_phone = ?
      WHERE id = ?`,
      [
        fullName.trim(),
        phone?.trim() || null,
        role === "teacher" ? department.trim() : null,
        role === "teacher" ? qualification.trim() : null,
        address?.trim() || null,
        role === "student" ? guardianName.trim() : null,
        role === "student" ? guardianPhone.trim() : null,
        userId
      ]
    );

    // Retrieve updated information
    const [updatedUsers] = await db.execute(
      `SELECT
        id,
        full_name,
        email,
        role,
        phone,
        department,
        qualification,
        address,
        guardian_name,
        guardian_phone
      FROM users
      WHERE id = ?`,
      [userId]
    );

    return res.status(200).json({
      success: true,
      message: "Profile updated successfully",
      user: updatedUsers[0]
    });

  } catch (error) {
    console.error("UPDATE PROFILE ERROR:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to update profile"
    });
  }
});



// CHANGE PASSWORD
router.patch("/password/:id", async (req, res) => {
  try {
    const userId = Number(req.params.id);
    const { currentPassword, newPassword } = req.body;

    if (!Number.isInteger(userId) || userId <= 0) {
      return res.status(400).json({
        success: false,
        message: "Invalid user ID"
      });
    }

    if (!currentPassword || !newPassword) {
      return res.status(400).json({
        success: false,
        message: "Current password and new password are required"
      });
    }

    if (newPassword.length < 8) {
      return res.status(400).json({
        success: false,
        message: "New password must be at least 8 characters"
      });
    }

    const [users] = await db.execute(
      "SELECT id, password FROM users WHERE id = ? LIMIT 1",
      [userId]
    );

    if (users.length === 0) {
      return res.status(404).json({
        success: false,
        message: "User not found"
      });
    }

    const user = users[0];

    const isPasswordCorrect = await bcrypt.compare(
      currentPassword,
      user.password
    );

    if (!isPasswordCorrect) {
      return res.status(400).json({
        success: false,
        message: "Current password is incorrect"
      });
    }

    const isSamePassword = await bcrypt.compare(
      newPassword,
      user.password
    );

    if (isSamePassword) {
      return res.status(400).json({
        success: false,
        message: "New password must be different from current password"
      });
    }

    const hashedPassword = await bcrypt.hash(newPassword, 12);

    await db.execute(
      "UPDATE users SET password = ? WHERE id = ?",
      [hashedPassword, userId]
    );

    return res.status(200).json({
      success: true,
      message: "Password changed successfully"
    });

  } catch (error) {
    console.error("CHANGE PASSWORD ERROR:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to change password"
    });
  }
});



export default router;
