import { FaCheckCircle, FaMicrophone, FaPaperclip } from "react-icons/fa";
import { useNavigate } from "react-router-dom";
import { useRef, useState } from "react";
import axios from "axios";

const INITIAL_UPLOAD_STATE = {
  status: "idle",
  fileName: "",
  progress: 0,
  detail: "",
};

function PromptBar() {
  const navigate = useNavigate();
  const fileInputRef = useRef(null);
  const [query, setQuery] = useState("");
  const [isListening, setIsListening] = useState(false);
  const [uploadState, setUploadState] = useState(INITIAL_UPLOAD_STATE);

  const handlePlusClick = () => {
    fileInputRef.current.click();
  };

  const handleFileUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const formData = new FormData();
    formData.append("file", file);
    setUploadState({
      status: "uploading",
      fileName: file.name,
      progress: 0,
      detail: "Preparing your file",
    });

    try {
      const response = await axios.post("http://localhost:5000/api/upload", formData, {
        onUploadProgress: (event) => {
          const progress = event.total
            ? Math.min(100, Math.round((event.loaded / event.total) * 100))
            : 0;

          setUploadState({
            status: "uploading",
            fileName: file.name,
            progress,
            detail: progress >= 100 ? "Handing off for OCR and ingestion" : `Uploading ${progress}%`,
          });
        },
      });

      setUploadState({
        status: "ingesting",
        fileName: file.name,
        progress: 100,
        detail: "Extracting text and indexing for chat",
      });

      window.setTimeout(() => {
        setUploadState({
          status: "success",
          fileName: file.name,
          progress: 100,
          detail: "Ready to ask questions from this file",
        });
      }, 350);

      window.setTimeout(() => {
        navigate("/chat", {
          state: {
            documentId: response.data.ai_response.document_id,
            uploadedFileName: file.name,
          },
        });
      }, 950);
    } catch (err) {
      console.error(err);
      setUploadState({
        status: "error",
        fileName: file.name,
        progress: 0,
        detail: err.response?.data?.details || err.response?.data?.error || "Upload failed",
      });
      alert(`File upload failed: ${err.response?.data?.error || err.message}`);
    } finally {
      e.target.value = "";
    }
  };

  const handleVoicePrompt = () => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      alert("Voice recognition is not supported in your browser.");
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = "en-US";
    recognition.interimResults = false;

    recognition.onstart = () => {
      setIsListening(true);
    };

    recognition.onresult = (event) => {
      const transcript = event.results[0][0].transcript;
      setQuery(transcript);
      setIsListening(false);
      navigate("/chat", { state: { initialQuery: transcript } });
    };

    recognition.onerror = (event) => {
      console.error("Speech recognition error:", event.error);
      setIsListening(false);
    };

    recognition.onend = () => {
      setIsListening(false);
    };

    if (isListening) {
      recognition.stop();
    } else {
      recognition.start();
    }
  };

  return (
    <div className="prompt-bar-shell">
      <div className="prompt-glow"></div>

      <div className="prompt-bar">
        <div className="prompt-leading">
          <div className="prompt-copy">
            <strong>Hi, how can I help you today?</strong>
          </div>
        </div>

        <div className="prompt-compose">
          <button className="icon-btn attach-btn" onClick={handlePlusClick}>
            <FaPaperclip size={15} />
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.txt,image/*"
            style={{ display: "none" }}
            onChange={handleFileUpload}
          />

          <input
            type="text"
            placeholder="Ask EduMind what you want to learn..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && query.trim()) {
                navigate("/chat", { state: { initialQuery: query } });
              }
            }}
          />

          <button
            className={`icon-btn mic ${isListening ? "listening" : ""}`}
            onClick={handleVoicePrompt}
          >
            <FaMicrophone size={16} />
          </button>
        </div>
      </div>

      {uploadState.status !== "idle" && (
        <div className={`upload-spotlight ${uploadState.status}`}>
          <div className="upload-spotlight-icon">
            {uploadState.status === "success" ? <FaCheckCircle /> : <FaPaperclip />}
          </div>

          <div className="upload-spotlight-copy">
            <strong>{uploadState.fileName}</strong>
            <span>{uploadState.detail}</span>

            {uploadState.status !== "error" && (
              <div className="upload-spotlight-track" aria-hidden="true">
                <div
                  className="upload-spotlight-bar"
                  style={{ width: `${uploadState.progress}%` }}
                ></div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default PromptBar;
