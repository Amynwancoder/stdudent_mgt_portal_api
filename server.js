import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import db from "./config/database.js";

import authRoutes from "./routes/auth.js";
import classRoutes from "./routes/classes.js";
import enrollmentRoutes from "./routes/enrollments.js";
import adminRoutes from "./routes/admin.js";
import studentRoutes from "./routes/students.js";
import teacherRoutes from "./routes/teachers.js";
import subjectRoutes from "./routes/subjects.js";
import resultRoutes from "./routes/results.js";

dotenv.config();

const app = express();

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// API ROUTES
app.use("/api/auth", authRoutes);
app.use("/api/auth/classes", classRoutes);
app.use("/api/auth/enrollments", enrollmentRoutes);
app.use("/api/auth/admin", adminRoutes);
app.use("/api/auth/students", studentRoutes);
app.use("/api/auth/teachers", teacherRoutes);
app.use("/api/auth/subjects", subjectRoutes);
app.use("/api/auth/results", resultRoutes);

// HOME TEST
app.get("/", (req, res) => {
  res.json({
    success: true,
    message: "Student Management Portal API is running",
  });
});

// DATABASE TEST
app.get("/api/test-db", async (req, res) => {
  try {
    const [result] = await db.query("SELECT NOW() AS server_time");

    res.json({
      success: true,
      message: "Database connected successfully",
      data: result,
    });
  } catch (error) {
    console.error("DATABASE ERROR:", error);

    res.status(500).json({
      success: false,
      message: "Database connection failed",
      error: error.message,
      code: error.code,
    });
  }
});

// LOCAL DEVELOPMENT ONLY
if (!process.env.VERCEL) {
  const PORT = process.env.PORT || 5000;

  app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
  });
}

export default app;
