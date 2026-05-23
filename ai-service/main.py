import os
import uuid
from fastapi import FastAPI
from fastapi import HTTPException
from pydantic import BaseModel
from dotenv import load_dotenv
from openai import OpenAI
from groq import Groq

from rag.embeddings import embed_text
from rag.retriever import (
    format_context_block,
    get_available_subjects,
    get_subjects_from_folder_structure,
    ingest_document,
    ingest_knowledge_base,
    search,
)

# Load environment variables from the same directory as main.py
env_path = os.path.join(os.path.dirname(__file__), ".env")
load_dotenv(dotenv_path=env_path)

app = FastAPI()
PROJECT_ROOT = os.path.dirname(os.path.dirname(__file__))
DEFAULT_KB_ROOT = os.getenv("KNOWLEDGE_BASE_DIR", os.path.join(PROJECT_ROOT, "knowledge_base"))

# Initialize AI clients lazily to avoid startup errors
def get_openai_client():
    key = os.getenv("OPENAI_API_KEY")
    if key and not key.startswith("your_"):
        return OpenAI(api_key=key)
    return None

def get_groq_client():
    key = os.getenv("GROQ_API_KEY")
    if key and not key.startswith("your_"):
        return Groq(api_key=key)
    return None

def estimate_tokens(text: str) -> int:
    """Roughly estimate the number of tokens in a text string. 1 token ~= 4 chars."""
    if not text:
        return 0
    return len(text) // 4


class IngestRequest(BaseModel):
    file_path: str
    is_kb: bool = True  # default to KB for back-compat or standard uploads


class KnowledgeBaseIngestRequest(BaseModel):
    folder_path: str | None = None

class TestRequest(BaseModel):
    topic: str
    num_questions: int


class StudentContext(BaseModel):
    enrollment_number: str | None = None
    branch: str | None = None
    semester: int | None = None
    subject: str | None = None


def parse_branch_from_enrollment(enrollment_number: str | None) -> str | None:
    if not enrollment_number:
        return None

    uppercase = enrollment_number.upper()
    for branch in ("CSE", "ECE", "EEE", "ME", "CE", "IT"):
        if branch in uppercase:
            return branch.lower()
    return None


def normalize_student_context(student_context: StudentContext | None) -> dict:
    if not student_context:
        student_context = StudentContext()

    branch = (student_context.branch or parse_branch_from_enrollment(student_context.enrollment_number) or "cse").lower()
    semester = student_context.semester or 6
    subject = student_context.subject.lower().strip() if student_context.subject else None

    return {
        "enrollment_number": student_context.enrollment_number,
        "branch": branch,
        "semester": semester,
        "subject_slug": subject,
    }


def is_subject_list_question(question: str) -> bool:
    normalized = question.lower()
    prompts = [
        "what are my subjects",
        "which subjects",
        "subjects for this semester",
        "my semester subjects",
        "what subjects do i have",
    ]
    return any(prompt in normalized for prompt in prompts)


def stream_text_response(text: str):
    yield text


def build_subjects_answer(branch: str, semester: int) -> str:
    subjects = get_subjects_from_folder_structure(DEFAULT_KB_ROOT, branch, semester)
    if not subjects:
        return f"I could not find a subject list in the folder structure for {branch.upper()} Semester {semester}."

    lines = [f"Your subjects for {branch.upper()} Semester {semester}, based on the folder names in `knowledge_base/{branch}/semester_{semester}`, are:"]
    for index, subject in enumerate(subjects, start=1):
        code = f" ({subject['subject_code']})" if subject.get("subject_code") else ""
        lines.append(f"{index}. {subject['subject']}{code}")
    return "\n".join(lines)


@app.post("/ingest")
def ingest_file(data: IngestRequest):
    try:
        # Pass the is_kb flag to determine whether it goes to "KB" or a new temporary index
        index_name = "KB" if data.is_kb else str(uuid.uuid4())
        doc_id = ingest_document(data.file_path, index_name=index_name)
        return {"message": "File ingested successfully", "document_id": doc_id}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e)) from e


@app.post("/ingest-kb")
def ingest_kb(data: KnowledgeBaseIngestRequest):
    try:
        folder_path = data.folder_path or DEFAULT_KB_ROOT
        result = ingest_knowledge_base(folder_path)
        return {"message": "Knowledge base ingested successfully", **result}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e)) from e


@app.get("/subjects")
def list_subjects(branch: str | None = None, semester: int | None = None):
    try:
        return {"subjects": get_available_subjects(branch=branch, semester=semester)}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e)) from e

@app.post("/generate-test")
def generate_test(data: TestRequest):

    topic = data.topic
    num = data.num_questions

    questions = []

    for i in range(num):

        questions.append({
            "question": f"What is {topic}? ({i+1})",
            "options": [
                "Option A",
                "Option B",
                "Option C",
                "Option D"
            ],
            "answer": "Option A",
            "explanation": f"{topic} explanation"
        })

    return {"questions": questions}

@app.get("/")
def root():
    return {"message": "EduMind AI Service Running"}

import time
from fastapi.responses import StreamingResponse

def call_groq_streaming(messages: list):
    """Call Groq API with 3-try exponential backoff and return a generator for streaming."""
    groq_client = get_groq_client()
    if not groq_client:
        yield "Error: GROQ_API_KEY not configured."
        return
        
    for attempt in range(3):
        try:
            response = groq_client.chat.completions.create(
                model="llama-3.3-70b-versatile",
                messages=messages,
                stream=True
            )
            for chunk in response:
                if chunk.choices[0].delta.content is not None:
                    yield chunk.choices[0].delta.content
            return  # Success, exit loop
        except Exception as e:
            if attempt == 2:
                yield f"\n\nError connecting to LLM after 3 attempts: {str(e)}"
                return
            time.sleep(2 ** attempt)  # Exponential backoff: 1s, 2s

def build_context_messages(system_prompt: str, chat_history: list, new_question: str) -> list:
    """Enforce token budgets on history before sending to LLM."""
    # Keep only the last 6 messages
    MAX_HISTORY = 6
    history_to_keep = chat_history[-MAX_HISTORY:] if chat_history else []
    
    messages = [{"role": "system", "content": system_prompt}]
    
    # Optionally, we could strictly count tokens here, but keeping simply top 6 messages is often enough.
    for msg in history_to_keep:
        # Assuming format is {"role": "user"/"assistant", "content": "..."}
        if "role" in msg and "content" in msg:
            messages.append({"role": msg["role"], "content": msg["content"]})
            
    messages.append({"role": "user", "content": new_question})
    return messages

from typing import Optional, List, Dict, Any

class Question(BaseModel):
    question: str
    logged_in: bool = False
    use_rag: bool = True  # New field to control RAG usage
    document_id: Optional[str] = None
    chat_history: List[Dict[str, Any]] = []
    student_context: Optional[StudentContext] = None

@app.post("/ask")
def ask_question(data: Question):
    question = data.question
    logged_in = data.logged_in
    use_rag = data.use_rag
    document_id = data.document_id
    chat_history = data.chat_history
    student_context = data.student_context

    # Router logic
    if document_id:
        return StreamingResponse(document_chat(question, chat_history, document_id), media_type="text/event-stream")
    elif logged_in and use_rag:
        return StreamingResponse(rag_chat(question, chat_history, student_context), media_type="text/event-stream")
    else:
        return StreamingResponse(guest_chat(question, chat_history), media_type="text/event-stream")

def guest_chat(question: str, chat_history: list):
    system_prompt = (
        "You are EduMind, a helpful and expert AI tutor. You are currently in Guest Mode. "
        "Keep answers concise and helpful. You do not have access to a knowledge base."
    )
    messages = build_context_messages(system_prompt, chat_history, question)
    return call_groq_streaming(messages)

def document_chat(question: str, chat_history: list, document_id: str):
    embedding = embed_text(question)
    contexts = search(embedding, index_name=document_id)
    context_text = format_context_block(contexts)

    system_prompt = (
        "You are EduMind, an AI tutor. You are currently helping the user understand an uploaded document. "
        "Use ONLY the following context snippets from the document to answer the question. "
        "If the answer is not in the context, say 'The uploaded document does not contain this information.'\n\n"
        f"Document Context:\n{context_text}"
    )
    messages = build_context_messages(system_prompt, chat_history, question)
    return call_groq_streaming(messages)

def rag_chat(question: str, chat_history: list, student_context: StudentContext | None):
    normalized_context = normalize_student_context(student_context)
    if is_subject_list_question(question):
        return stream_text_response(
            build_subjects_answer(
                normalized_context["branch"],
                normalized_context["semester"],
            )
        )

    embedding = embed_text(question)
    filters = {
        "branch": normalized_context["branch"],
        "semester": normalized_context["semester"],
    }
    if normalized_context["subject_slug"]:
        filters["subject_slug"] = normalized_context["subject_slug"]

    contexts = search(embedding, index_name="KB", filters=filters)
    context_text = format_context_block(contexts)
    subject_hint = normalized_context["subject_slug"].replace("-", " ").title() if normalized_context["subject_slug"] else "the selected semester subjects"

    system_prompt = (
        "You are EduMind, an expert academic AI tutor. "
        f"The user is a Semester {normalized_context['semester']} {normalized_context['branch'].upper()} student. "
        f"Focus only on {subject_hint}. "
        "Answer using the provided knowledge-base context when relevant. "
        "If the question is OUTSIDE the provided context or current syllabus, "
        "first give a clear warning like 'This topic seems to be outside your current syllabus, but I can help you with general knowledge.' "
        "Then proceed to answer the question accurately using your general AI knowledge.\n\n"
        f"Knowledge Base Context:\n{context_text}"
    )
    messages = build_context_messages(system_prompt, chat_history, question)
    return call_groq_streaming(messages)


def bootstrap_knowledge_base():
    try:
        index_file = os.path.join(PROJECT_ROOT, "ai-service", "data", "indexes", "KB", "index.faiss")
        if os.path.exists(index_file):
            return
        if os.path.isdir(DEFAULT_KB_ROOT):
            ingest_knowledge_base(DEFAULT_KB_ROOT)
    except Exception as exc:
        print(f"Knowledge-base bootstrap skipped: {exc}")


bootstrap_knowledge_base()
