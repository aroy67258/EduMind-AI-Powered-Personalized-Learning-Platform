import { FaChartLine, FaClipboardList, FaQuestionCircle } from "react-icons/fa";
import { useNavigate } from "react-router-dom";
import { isAuthenticated } from "../utils/auth";

function FeatureButtons() {
  const navigate = useNavigate();

  const guardedNavigate = (path, options = {}) => {
    if (!isAuthenticated()) {
      navigate("/login");
      return;
    }

    navigate(path, options);
  };

  return (
    <div className="features">
      <div className="feature-card" onClick={() => guardedNavigate("/chat", { state: { mode: "practice" } })}>
        <FaQuestionCircle className="feature-icon" />
        <span>Question Practice</span>
      </div>

      <div className="feature-card" onClick={() => guardedNavigate("/dashboard")}>
        <FaChartLine className="feature-icon" />
        <span>Performance Dashboard</span>
      </div>

      <div className="feature-card" onClick={() => guardedNavigate("/test")}>
        <FaClipboardList className="feature-icon" />
        <span>Custom Test</span>
      </div>
    </div>
  );
}

export default FeatureButtons;
