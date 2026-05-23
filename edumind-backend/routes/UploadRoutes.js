import express from "express";
import upload from "../config/multer.js";
import axios from "axios";
import path from "path";

const router = express.Router();

function getAIServiceUrl() {
  return process.env.AI_SERVICE_URL || "http://127.0.0.1:8001";
}

router.post("/upload", upload.single("file"), async (req, res) => {

  if (!req.file) {
    return res.status(400).json({ error: "No file uploaded" });
  }

  const filePath = path.resolve(req.file.path);

  try {
    const response = await axios.post(`${getAIServiceUrl()}/ingest`, {
      file_path: filePath,
      is_kb: false
    });

    if (!response.data?.document_id) {
      throw new Error(response.data?.error || "AI service did not return a document ID");
    }

    res.json({
      message: "File uploaded and ingested successfully",
      file: req.file,
      ai_response: response.data
    });
  } catch (err) {
    console.error("Upload ingestion error:", err.message);
    res.status(500).json({
      error: "File uploaded but ingestion failed",
      details: err.response?.data?.detail || err.response?.data?.error || err.message
    });
  }

});

export default router;
