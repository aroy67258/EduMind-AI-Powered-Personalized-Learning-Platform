import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import axios from "axios";

import connectDB from "./config/db.js";
import uploadRoutes from "./routes/UploadRoutes.js";
import recommendRoutes from "./routes/recommendRoutes.js";
import testRoutes from "./routes/testRoutes.js";
import Chat from "./models/chat.js";

dotenv.config();

const app = express();
const AI_SERVICE_URL = process.env.AI_SERVICE_URL || "http://127.0.0.1:8001";

/* Middleware */

app.use(cors());
app.use(express.json());

/* Database */

connectDB();

/* Routes */

app.use("/api", uploadRoutes);
app.use("/api", recommendRoutes);
app.use("/api", testRoutes);

/* Root Route */

app.get("/", (req, res) => {
  res.send("EduMind Backend Running 🚀");
});

/* Chat Route */

app.post("/api/chat", async (req, res) => {
  try {
    const {
      question,
      logged_in = false,
      use_rag = true,
      document_id = null,
      chat_history = [],
      student_context = null
    } = req.body;

    // Set headers for streaming
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Transfer-Encoding', 'chunked');

    const response = await axios.post(
      `${AI_SERVICE_URL}/ask`,
      { question, logged_in, use_rag, document_id, chat_history, student_context },
      { responseType: 'stream' }
    );

    let fullAnswer = "";

    response.data.on('data', (chunk) => {
      const text = chunk.toString();
      fullAnswer += text;
      res.write(text); // Forward chunk to frontend
    });

    response.data.on('end', async () => {
      // Save to database once stream ends
      try {
        await Chat.create({
          question,
          answer: fullAnswer,
          topic: "general"
        });
      } catch (dbErr) {
        console.error("DB Save Error:", dbErr.message);
      }
      res.end();
    });

  } catch (err) {
    console.error("Chat API Error:", err.message);
    if (!res.headersSent) {
      res.status(500).json({ 
        error: "Failed to connect to AI service",
        details: err.message 
      });
    } else {
      res.end();
    }
  }
});

app.get("/api/subjects", async (req, res) => {
  try {
    const { branch, semester } = req.query;
    const response = await axios.get(`${AI_SERVICE_URL}/subjects`, {
      params: {
        branch,
        semester
      }
    });
    
    res.json(response.data);
  } catch (err) {
    console.error("Subjects API Error:", err.message);
    res.status(500).json({
      error: "Failed to load subjects",
      details: err.message
    });
  }
});


/* Server */

const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
