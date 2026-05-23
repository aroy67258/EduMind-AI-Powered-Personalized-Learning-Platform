import express from "express";
import axios from "axios";

const router = express.Router();

router.post("/generate-test", async (req, res) => {

  const { topic, num_questions } = req.body;

  const response = await axios.post(
    "http://127.0.0.1:8000/generate-test",
    { topic, num_questions }
  );

  res.json(response.data);

});

export default router;