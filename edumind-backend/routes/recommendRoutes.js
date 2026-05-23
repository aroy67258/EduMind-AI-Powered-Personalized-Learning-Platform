import express from "express";
import Chat from "../models/chat.js";

const router = express.Router();

router.get("/recommend", async (req, res) => {
  try {
    const chats = await Chat.find().limit(10).sort({ createdAt: -1 });
    
    // Simple logic: recommend based on the most frequent topic
    const topics = chats.map(c => c.topic);
    const topTopic = topics.length > 0 ? topics[0] : "General";

    const recommendation = `Continue your progress in ${topTopic}`;

    res.json({
      recommendation,
      topics
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to fetch recommendations" });
  }
});

export default router;