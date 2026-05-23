import Navbar from "../components/Navbar";
import FeatureButtons from "../components/FeatureButtons";
import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import axios from "axios";
import { getStudentContext, isAuthenticated } from "../utils/auth";

function Dashboard() {
  const navigate = useNavigate();
  const [recommendation, setRecommendation] = useState("Loading recommendations...");
  const studentContext = getStudentContext();

  useEffect(() => {
    if (!isAuthenticated()) {
      navigate("/login");
      return;
    }

    const fetchRecommendation = async () => {
      try {
        const res = await axios.get("http://localhost:5000/api/recommend");
        setRecommendation(res.data.recommendation);
      } catch (err) {
        console.error(err);
        setRecommendation("Revise your weaker subjects first and keep practicing unit-wise questions.");
      }
    };

    fetchRecommendation();
  }, [navigate]);

  const progressCards = useMemo(() => ([
    {
      title: "Artificial Intelligence",
      progress: 78,
      note: "Strong on search techniques and knowledge representation.",
    },
    {
      title: "Software Engineering",
      progress: 62,
      note: "Good momentum. Focus on testing models and project estimation.",
    },
    {
      title: "Parallel & Distributed Programming",
      progress: 48,
      note: "Needs more revision on synchronization and distributed system models.",
    },
  ]), []);

  const suggestions = [
    "Start with 10 minutes of important topics revision before practice mode.",
    "Generate a unit-wise custom test for the subject below 60% progress.",
    "Use question practice for short-answer rehearsal before your next internal.",
  ];

  return (
    <div className="dashboard-page">
      <Navbar />

      <div className="dashboard-content">
        <div className="dashboard-hero">
          <div className="dashboard-hero-copy">
            <div className="dashboard-kicker">Student Command Center</div>
            <h2 className="page-title">Your Learning <span>Dashboard</span></h2>
            <p className="dashboard-lead">
              {studentContext
                ? `${studentContext.enrollment_number} | ${studentContext.branch?.toUpperCase()} Semester ${studentContext.semester}`
                : "Track your preparation, see smart suggestions, and jump directly into the next study action."}
            </p>
            <div className="dashboard-stat-panel">
              <div className="stat-tile">
                <strong>73%</strong>
                <span>Overall readiness</span>
              </div>
              <div className="stat-tile">
                <strong>3</strong>
                <span>Subjects in focus</span>
              </div>
              <div className="stat-tile">
                <strong>12</strong>
                <span>Recommended practice questions</span>
              </div>
            </div>
          </div>
        </div>

        <div className="dashboard-grid">
          <div className="recommendation-card dashboard-card">
            <h3>AI Suggestion</h3>
            <p>{recommendation}</p>
          </div>

          <div className="dashboard-card suggestions-card">
            <h3>Suggested Next Steps</h3>
            <div className="suggestion-list">
              {suggestions.map((item) => (
                <div key={item} className="suggestion-item">{item}</div>
              ))}
            </div>
          </div>
        </div>

        <div className="subjects-grid">
          {progressCards.map((subject) => (
            <div key={subject.title} className="subject-card">
              <h3>{subject.title}</h3>
              <div className="progress-bar">
                <div className="progress" style={{ width: `${subject.progress}%` }}></div>
              </div>
              <span>{subject.progress}% Prepared</span>
              <p>{subject.note}</p>
            </div>
          ))}
        </div>

        <div className="dashboard-actions">
          <h3>Continue With</h3>
          <FeatureButtons />
        </div>
      </div>
    </div>
  );
}

export default Dashboard;
