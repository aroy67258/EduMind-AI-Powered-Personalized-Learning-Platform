import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { isAuthenticated, logoutStudent } from "../utils/auth";

function Navbar() {
  const navigate = useNavigate();
  const [authed, setAuthed] = useState(isAuthenticated());

  const guardedNavigate = (path, options = {}) => {
    if (!isAuthenticated()) {
      navigate("/login");
      return;
    }
    navigate(path, options);
  };

  const handleAuthClick = () => {
    if (isAuthenticated()) {
      logoutStudent();
      setAuthed(false);
      navigate("/");
      return;
    }

    navigate("/login");
  };

  return (
    <nav className="navbar">
      <div className="logo" onClick={() => navigate("/")} style={{ cursor: "pointer" }}>
        <span className="edu">Edu</span>
        <span className="mind">Mind</span>
      </div>

      <div className="nav-links">
        <button className="nav-link" onClick={() => guardedNavigate("/")}>Home</button>
        <button className="nav-link" onClick={() => guardedNavigate("/chat", { state: { mode: "practice" } })}>Question Practice</button>
        <button className="nav-link" onClick={() => guardedNavigate("/dashboard")}>Performance Dashboard</button>
        <button className="nav-link" onClick={() => guardedNavigate("/test")}>Custom Test</button>
      </div>

      <button
        className="signup-btn"
        onClick={handleAuthClick}
      >
        {authed ? "Logout" : "Login"}
      </button>
    </nav>
  );
}

export default Navbar;
