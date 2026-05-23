import Navbar from "../components/Navbar";
import axios from "axios";
import { useState, useEffect, useRef } from "react";
import {
  FaCheckCircle,
  FaMicrophone,
  FaPaperPlane,
  FaPaperclip,
  FaStar,
} from "react-icons/fa";
import { useLocation, useNavigate } from "react-router-dom";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { isAuthenticated, STUDENT_CONTEXT_KEY } from "../utils/auth";
const THINKING_STEPS = [
  "Searching your semester knowledge base",
  "Ranking the strongest study snippets",
  "Building a clear answer",
];
const INITIAL_UPLOAD_STATE = {
  status: "idle",
  fileName: "",
  progress: 0,
  detail: "",
};

function isSubjectListQuestion(question) {
  const normalized = question.toLowerCase();
  return [
    "what are my subjects",
    "which subjects",
    "subjects for this semester",
    "my semester subjects",
    "what subjects do i have",
  ].some((pattern) => normalized.includes(pattern));
}

function formatSubjectsReply(studentContext, subjects) {
  if (!subjects.length) {
    return `I could not find subjects for ${studentContext.branch?.toUpperCase()} Semester ${studentContext.semester}.`;
  }

  const lines = [
    `Your subjects for ${studentContext.branch?.toUpperCase()} Semester ${studentContext.semester}, based on the folder names in \`knowledge_base/${studentContext.branch}/semester_${studentContext.semester}\`, are:`,
    ...subjects.map((subject, index) => {
      const code = subject.subject_code ? ` (${subject.subject_code})` : "";
      return `${index + 1}. ${subject.subject}${code}`;
    }),
  ];

  return lines.join("\n");
}

function readStudentContext() {
  try {
    return JSON.parse(localStorage.getItem(STUDENT_CONTEXT_KEY)) || null;
  } catch (error) {
    console.error("Failed to parse student context:", error);
    return null;
  }
}

function Chat() {
  const location = useLocation();
  const navigate = useNavigate();
  const initialQuerySent = useRef(false);
  const fileInputRef = useRef(null);
  const messagesEndRef = useRef(null);
  const messageIdRef = useRef(0);

  const [input, setInput] = useState("");
  const [messages, setMessages] = useState([]);
  const [isListening, setIsListening] = useState(false);
  const [isTyping, setIsTyping] = useState(false);
  const [documentId, setDocumentId] = useState(null);
  const [studentContext, setStudentContext] = useState(readStudentContext());
  const [subjects, setSubjects] = useState([]);
  const [thinkingStep, setThinkingStep] = useState(0);
  const [uploadState, setUploadState] = useState(INITIAL_UPLOAD_STATE);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, isTyping, uploadState.status]);

  useEffect(() => {
    const hasAnimatedMessage = messages.some(
      (message) =>
        message.type === "ai" &&
        typeof message.displayText === "string" &&
        message.displayText.length < message.text.length
    );

    if (!hasAnimatedMessage) {
      return undefined;
    }

    const timeout = window.setTimeout(() => {
      setMessages((prev) =>
        prev.map((message) => {
          if (
            message.type !== "ai" ||
            typeof message.displayText !== "string" ||
            message.displayText.length >= message.text.length
          ) {
            return message;
          }

          const remaining = message.text.length - message.displayText.length;
          const nextChunkSize = Math.min(
            remaining,
            Math.max(1, Math.ceil(remaining / 20), message.isStreaming ? 3 : 2)
          );

          return {
            ...message,
            displayText: message.text.slice(0, message.displayText.length + nextChunkSize),
          };
        })
      );
    }, 18);

    return () => window.clearTimeout(timeout);
  }, [messages]);

  useEffect(() => {
    if (!isTyping) {
      setThinkingStep(0);
      return undefined;
    }

    const interval = window.setInterval(() => {
      setThinkingStep((current) => (current + 1) % THINKING_STEPS.length);
    }, 1400);

    return () => window.clearInterval(interval);
  }, [isTyping]);

  useEffect(() => {
    if (location.state?.initialQuery && !initialQuerySent.current) {
      initialQuerySent.current = true;
      sendMessage(location.state.initialQuery);
    }
    // The initial route state should only be consumed once for the first render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.state]);

  useEffect(() => {
    if (!location.state?.documentId) {
      return;
    }

    setDocumentId(location.state.documentId);
    setUploadState({
      status: "success",
      fileName: location.state.uploadedFileName || "Attached file",
      progress: 100,
      detail: "Ready to ask questions from this file",
    });
  }, [location.state]);

  useEffect(() => {
    if (!isAuthenticated()) {
      navigate("/login");
      return;
    }

    const context = readStudentContext();
    setStudentContext(context);
  }, [navigate]);

  useEffect(() => {
    if (documentId) {
      setSubjects([]);
      return;
    }

    const fetchSubjects = async () => {
      if (!studentContext?.branch || !studentContext?.semester) {
        setSubjects([]);
        return;
      }

      try {
        const res = await axios.get("http://localhost:5000/api/subjects", {
          params: {
            branch: studentContext.branch,
            semester: studentContext.semester,
          },
        });
        setSubjects(res.data.subjects || []);
      } catch (error) {
        console.error("Failed to load subjects:", error);
        setSubjects([]);
      }
    };

    fetchSubjects();
  }, [studentContext, documentId]);

  const buildPayload = (question, history) => {
    const isPracticeMode = location.state?.mode === "practice";
    
    return {
      question,
      logged_in: Boolean(studentContext) && !documentId,
      use_rag: isPracticeMode, // Only use RAG if specifically in practice mode
      document_id: documentId,
      chat_history: history,
      student_context: documentId ? null : studentContext,
    };
  };

  const createMessage = (type, text = "", overrides = {}) => ({
    id: `${type}-${messageIdRef.current++}`,
    type,
    text,
    ...(type === "ai" ? { displayText: "", isStreaming: false } : {}),
    ...overrides,
  });

  const streamAnswer = async (question, history = []) => {
    const aiMsg = createMessage("ai", "", { isStreaming: true });
    setMessages((prev) => [...prev, aiMsg]);
    setIsTyping(true);

    try {
      const response = await fetch("http://localhost:5000/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildPayload(question, history)),
      });

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let done = false;

      while (!done) {
        const { value, done: doneReading } = await reader.read();
        done = doneReading;
        const chunkValue = decoder.decode(value || new Uint8Array());
        aiMsg.text += chunkValue;
        setMessages((prev) => {
          return prev.map((message) =>
            message.id === aiMsg.id ? { ...message, text: aiMsg.text, isStreaming: !doneReading } : message
          );
        });
      }
    } catch (error) {
      console.error(error);
      setMessages((prev) => {
        return prev.map((message) =>
          message.id === aiMsg.id
            ? {
                ...message,
                text: "Error: Failed to connect to server.",
                isStreaming: false,
              }
            : message
        );
      });
    } finally {
      setMessages((prev) =>
        prev.map((message) =>
          message.id === aiMsg.id ? { ...message, isStreaming: false } : message
        )
      );
      setIsTyping(false);
    }
  };

  const respondWithSubjects = async () => {
    const aiMsg = createMessage("ai");
    setMessages((prev) => [...prev, aiMsg]);
    setIsTyping(true);

    try {
      const res = await axios.get("http://localhost:5000/api/subjects", {
        params: {
          branch: studentContext?.branch,
          semester: studentContext?.semester,
        },
      });

      aiMsg.text = formatSubjectsReply(studentContext, res.data.subjects || []);
      setMessages((prev) => {
        return prev.map((message) =>
          message.id === aiMsg.id ? { ...message, text: aiMsg.text } : message
        );
      });
    } catch (error) {
      console.error(error);
      aiMsg.text = "I could not load your semester subjects right now.";
      setMessages((prev) => {
        return prev.map((message) =>
          message.id === aiMsg.id ? { ...message, text: aiMsg.text } : message
        );
      });
    } finally {
      setIsTyping(false);
    }
  };

  const sendMessage = async (prefilledQuestion) => {
    const question = (prefilledQuestion ?? input).trim();
    if (!question) return;

    const userMsg = createMessage("user", question);
    const history = messages
      .filter((message) => message.text)
      .slice(-6)
      .map((message) => ({
        role: message.type === "user" ? "user" : "assistant",
        content: message.text,
      }));

    setMessages((prev) => [...prev, userMsg]);
    setInput("");

    if (studentContext && isSubjectListQuestion(question)) {
      await respondWithSubjects();
      return;
    }

    await streamAnswer(question, history);
  };

  const handleAttachClick = () => {
    fileInputRef.current.click();
  };

  const uploadFile = async (e) => {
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
      const res = await axios.post("http://localhost:5000/api/upload", formData, {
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

      if (res.data.ai_response?.document_id) {
        setDocumentId(res.data.ai_response.document_id);
      }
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
        setUploadState((current) => (
          current.status === "success"
            ? INITIAL_UPLOAD_STATE
            : current
        ));
      }, 3200);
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
      setInput(transcript);
      setIsListening(false);
      sendMessage(transcript);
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

  const handleSubjectChange = (event) => {
    const nextContext = {
      ...(studentContext || {}),
      subject: event.target.value,
    };
    setStudentContext(nextContext);
    localStorage.setItem(STUDENT_CONTEXT_KEY, JSON.stringify(nextContext));
  };

  const activeSubjectLabel = subjects.find(
    (subject) => subject.subject_slug === (studentContext?.subject || "")
  )?.subject;

  return (
    <div className="chat-page">
      <Navbar />

      <div className="chat-orb chat-orb-one"></div>
      <div className="chat-orb chat-orb-two"></div>

      <div className="chat-container">
        <div className="chat-topbar">
          <div className="chat-title-block">
            <div className="chat-kicker">
              <FaStar />
              <span>Adaptive Study Space</span>
            </div>
            <h2>EduMind Conversation Studio</h2>
            <p>
              Ask, attach, revise, and practice with semester-filtered context.
            </p>
          </div>

          {studentContext && !documentId && (
            <div className="student-context-bar">
              <div className="context-chip">
                <strong>{studentContext.branch?.toUpperCase()}</strong>
                <span>Semester {studentContext.semester}</span>
              </div>

              {studentContext.enrollment_number && (
                <div className="context-chip subtle-chip">
                  {studentContext.enrollment_number}
                </div>
              )}

              <select
                className="subject-select"
                value={studentContext.subject || ""}
                onChange={handleSubjectChange}
              >
                <option value="">All Semester Subjects</option>
                {subjects.map((subject) => (
                  <option key={subject.subject_slug} value={subject.subject_slug}>
                    {subject.subject}
                    {subject.subject_code ? ` (${subject.subject_code})` : ""}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {(documentId || uploadState.status !== "idle" || (activeSubjectLabel && !documentId)) && (
          <div className="chat-status-row">
            {activeSubjectLabel && !documentId && (
              <div className="status-pill info">
                <FaStar />
                <span>{activeSubjectLabel}</span>
              </div>
            )}

            {documentId && (
              <div className="status-pill success">
                <FaCheckCircle />
                <span>Attached document ready for chat</span>
              </div>
            )}

            {uploadState.status === "uploading" && (
              <div className="status-pill uploading upload-status-pill">
                <div className="upload-status-copy">
                  <span className="upload-status-title">{uploadState.fileName}</span>
                  <span className="upload-status-detail">{uploadState.detail}</span>
                  <div className="upload-status-track" aria-hidden="true">
                    <div
                      className="upload-status-bar"
                      style={{ width: `${uploadState.progress}%` }}
                    ></div>
                  </div>
                </div>
              </div>
            )}

            {uploadState.status === "ingesting" && (
              <div className="status-pill uploading upload-status-pill">
                <div className="upload-status-copy">
                  <span className="upload-status-title">{uploadState.fileName}</span>
                  <span className="upload-status-detail">{uploadState.detail}</span>
                  <div className="upload-status-track indeterminate" aria-hidden="true">
                    <div className="upload-status-bar upload-status-bar-loop"></div>
                  </div>
                </div>
              </div>
            )}

            {uploadState.status === "success" && (
              <div className="status-pill success">
                <FaCheckCircle />
                <span>{uploadState.fileName} attached successfully</span>
              </div>
            )}

            {uploadState.status === "error" && (
              <div className="status-pill error">
                <span>Upload failed for {uploadState.fileName}</span>
              </div>
            )}
          </div>
        )}

        <div className="chat-messages">
          {messages.length === 0 ? (
            <div className="empty-chat glass-panel">
              <div className="empty-chat-badge">Ready for guided study</div>
              <h2>Turn your syllabus, PYQs, and notes into a live revision partner.</h2>
              <p>
                Try asking for unit summaries, important topics, likely questions, or concept explanations.
              </p>
            </div>
          ) : (
            messages.map((msg, index) => (
              <div
                key={msg.id}
                className={`message ${msg.type === "user" ? "user-msg" : "ai-msg"} message-enter`}
              >
                {msg.type === "ai" && (
                  <div className="message-avatar">
                    <FaStar />
                  </div>
                )}

                <div className="message-content">
                  {msg.type === "ai" ? (
                    <div className={msg.displayText !== msg.text || msg.isStreaming ? "typing-render" : ""}>
                      <ReactMarkdown remarkPlugins={[remarkGfm]}>
                        {msg.displayText}
                      </ReactMarkdown>
                    </div>
                  ) : (
                    msg.text
                  )}
                </div>
              </div>
            ))
          )}

          {isTyping && (
            <div className="thinking-card glass-panel">
              <div className="thinking-header">
                <div className="thinking-badge">
                  <FaStar />
                  <span>EduMind is thinking</span>
                </div>
                <div className="thinking-wave">
                  <span></span>
                  <span></span>
                  <span></span>
                </div>
              </div>

              <div className="thinking-step">{THINKING_STEPS[thinkingStep]}</div>

              <div className="thinking-progress-track">
                <div
                  className="thinking-progress-bar"
                  style={{ width: `${((thinkingStep + 1) / THINKING_STEPS.length) * 100}%` }}
                ></div>
              </div>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        <div className="chat-input-wrapper">
          <div className="chat-input-shell">
            <div className="compose-caption">
              {documentId
                ? "Document mode active"
                : location.state?.mode === "practice"
                  ? "Question Practice active"
                  : studentContext
                    ? "General Chat active"
                    : "Guest mode active"}
            </div>

            <div className="chat-input-container">
              <button className="icon-btn attach-btn" onClick={handleAttachClick}>
                <FaPaperclip />
              </button>

              <input
                ref={fileInputRef}
                id="fileUpload"
                type="file"
                accept=".pdf,.txt,image/*"
                className="file-input"
                style={{ display: "none" }}
                onChange={uploadFile}
              />

              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && sendMessage()}
                placeholder={documentId
                  ? "Ask from your attached file or image..."
                  : location.state?.mode === "practice"
                    ? "Ask from your semester knowledge base..."
                    : "Ask EduMind anything..."}
              />

              <button
                className={`icon-btn mic ${isListening ? "listening" : ""}`}
                onClick={handleVoicePrompt}
              >
                <FaMicrophone />
              </button>

              <button className="send-btn" onClick={() => sendMessage()}>
                <FaPaperPlane />
                <span>Send</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default Chat;
