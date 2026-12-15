
import mysql from "mysql2/promise";
import dotenv from "dotenv";
import fs from "fs";

dotenv.config();

const ca = process.env.DB_SSL_CA_CONTENT
    ? process.env.DB_SSL_CA_CONTENT.replace(/\\n/g, "\n")
    : fs.readFileSync(
        new URL("../certs/ca.pem", import.meta.url),
        "utf8"
      );

const db = mysql.createPool({
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    port: Number(process.env.DB_PORT) || 4000,

    ssl: {
        ca,
        rejectUnauthorized: true
    },

    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0
});

export default db;
