import axios from "axios";
import { useEffect } from "react";

import Navbar from "../components/Navbar";
import PromptBar from "../components/PromptBar";
import FeatureButtons from "../components/FeatureButtons";
import { isAuthenticated } from "../utils/auth";

function Home() {
      useEffect(() => {
        axios.get("http://localhost:5000")
        .then(res => console.log(res.data))
        .catch(err => console.error(err));
      }, []);
  return (
    <div className="home">
      <Navbar />

      <h1 className="welcome">
        Welcome to <span>EduMind</span>
      </h1>

      <p className="home-subtitle">
        {isAuthenticated()
          ? "Jump back into your study workspace, create targeted questions, and track your readiness."
          : "Login with the demo student account to unlock question practice, performance insights, and custom tests."}
      </p>

      <PromptBar />

      <FeatureButtons />
    </div>
  );
}

export default Home;
