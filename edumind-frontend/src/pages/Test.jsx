import axios from "axios";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import Navbar from "../components/Navbar";
import { isAuthenticated } from "../utils/auth";

function Test() {
  const navigate = useNavigate();

  const [topic, setTopic] = useState("");
  const [questions, setQuestions] = useState([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!isAuthenticated()) {
      navigate("/login");
    }
  }, [navigate]);

  const generateTest = async () => {
    if (!topic) return;
    setLoading(true);
    try {
      const res = await axios.post(
        "http://localhost:5000/api/generate-test",
        {
          topic,
          num_questions: 5
        }
      );
      if (res.data.questions) {
        setQuestions(res.data.questions);
      } else {
        alert("Failed to generate test. Please try again later.");
      }
    } catch (err) {
      console.error(err);
      alert(`Failed to generate test: ${err.response?.data?.error || err.message}`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="test-page">
      <Navbar />

      <div className="test-container">
        <h2 className="page-title">Generate Custom <span>Test</span></h2>

        <div className="test-input-group">
          <input
            placeholder="Enter topic (e.g., Recursion, SQL Joins)"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
          />
          <button onClick={generateTest} disabled={loading}>
            {loading ? "Generating..." : "Generate Test"}
          </button>
        </div>

        <div className="questions-list">
          {questions.map((q, i) => (
            <div key={i} className="question-card">
              <p className="question-text">{i + 1}. {q.question}</p>
              <div className="options-grid">
                {q.options.map((opt, j) => (
                  <div key={j} className="option-item">{opt}</div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default Test;
