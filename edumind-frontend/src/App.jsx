import { BrowserRouter as Router, Routes, Route } from "react-router-dom";

import Home from "./pages/Home";
import Login from "./pages/Login";
import Chat from "./pages/Chat";
import Dashboard from "./pages/Dashboard";
import Test from "./pages/Test";

function App() {
  return (
    <Router>
      <Routes>

        <Route path="/" element={<Home />} />

        <Route path="/login" element={<Login />} />

        <Route path="/chat" element={<Chat />} />

        <Route path="/dashboard" element={<Dashboard />} />

        <Route path="/test" element={<Test />} />

      </Routes>
    </Router>
  );
}

export default App;