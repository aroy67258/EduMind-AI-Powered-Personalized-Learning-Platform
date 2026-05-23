import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import Navbar from "../components/Navbar";
import { DEMO_ENROLLMENT, DEMO_PASSWORD, isAuthenticated, loginStudent } from "../utils/auth";

function detectBranch(enrollmentNumber) {
  const value = enrollmentNumber.toUpperCase();
  if (value.includes("CSE") || value.includes("CSD")) return "cse";
  if (value.includes("IT")) return "it";
  if (value.includes("ECE")) return "ece";
  return "cse";
}

function Login() {
  const navigate = useNavigate();
  const [enrollmentNumber, setEnrollmentNumber] = useState("");
  const [semester, setSemester] = useState("6");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (isAuthenticated()) {
      navigate("/dashboard");
    }
  }, [navigate]);

  const handleLogin = () => {
    if (!enrollmentNumber.trim() || !password.trim()) {
      setError("Enter both enrollment number and password.");
      return;
    }

    if (enrollmentNumber.trim().toUpperCase() !== DEMO_ENROLLMENT || password !== DEMO_PASSWORD) {
      setError("Use the demo credentials shown below to continue.");
      return;
    }

    const studentContext = {
      enrollment_number: enrollmentNumber.trim().toUpperCase(),
      branch: detectBranch(enrollmentNumber),
      semester: Number(semester),
      subject: "",
    };

    loginStudent(studentContext);
    navigate("/dashboard");
  };

  return (
    <div className="login-page">
      <Navbar />

      <div className="login-container">
        <h2 className="page-title">Student <span>Login</span></h2>

        <div className="login-form">
          <div className="demo-credentials">
            <strong>Demo Credentials</strong>
            <span>ID: {DEMO_ENROLLMENT}</span>
            <span>Password: {DEMO_PASSWORD}</span>
          </div>

          <input
            type="text"
            placeholder="Enrollment Number"
            value={enrollmentNumber}
            onChange={(e) => {
              setEnrollmentNumber(e.target.value);
              setError("");
            }}
          />

          <select
            className="login-select"
            value={semester}
            onChange={(e) => setSemester(e.target.value)}
          >
            {[1, 2, 3, 4, 5, 6, 7, 8].map((value) => (
              <option key={value} value={value}>
                Semester {value}
              </option>
            ))}
          </select>

          <input
            type="password"
            placeholder="Password"
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              setError("");
            }}
          />

          {error && <div className="login-error">{error}</div>}

          <button className="signup-btn login-submit" onClick={handleLogin}>Login</button>
        </div>
      </div>
    </div>
  );
}

export default Login;
