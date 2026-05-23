import json
import re
import uuid
from pathlib import Path

import numpy as np
from pypdf import PdfReader
from PIL import Image, ImageFilter, ImageOps

try:
    import fitz
except ImportError:
    fitz = None

try:
    from rapidocr_onnxruntime import RapidOCR
except ImportError:
    RapidOCR = None

from rag.embeddings import embed_text

try:
    import faiss
except ImportError:
    faiss = None

dimension = 384
DEFAULT_DATA_DIR = Path(__file__).resolve().parent.parent / "data"
INDEX_DIR = DEFAULT_DATA_DIR / "indexes"
INDEX_DIR.mkdir(parents=True, exist_ok=True)

indexes = {}
document_stores = {}
ocr_engine = None
ocr_engine_error = None
SUPPORTED_IMAGE_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp", ".bmp", ".tif", ".tiff"}


def _index_paths(index_name: str) -> tuple[Path, Path]:
    safe_name = re.sub(r"[^a-zA-Z0-9_-]", "_", index_name)
    base_dir = INDEX_DIR / safe_name
    base_dir.mkdir(parents=True, exist_ok=True)
    return base_dir / "index.faiss", base_dir / "documents.json"


def _vectors_path(index_name: str) -> Path:
    safe_name = re.sub(r"[^a-zA-Z0-9_-]", "_", index_name)
    base_dir = INDEX_DIR / safe_name
    base_dir.mkdir(parents=True, exist_ok=True)
    return base_dir / "vectors.npy"


def _create_index():
    if faiss is not None:
        return faiss.IndexFlatL2(dimension)
    return {"vectors": []}


def _load_store(index_name: str):
    if index_name in indexes and index_name in document_stores:
        return indexes[index_name], document_stores[index_name]

    index_path, docs_path = _index_paths(index_name)
    vectors_path = _vectors_path(index_name)
    has_saved_store = docs_path.exists() and (index_path.exists() or vectors_path.exists())
    if has_saved_store:
        if faiss is not None:
            indexes[index_name] = faiss.read_index(str(index_path)) if index_path.exists() else _create_index()
        else:
            vectors = np.load(vectors_path) if vectors_path.exists() else np.empty((0, dimension), dtype="float32")
            indexes[index_name] = {"vectors": [vector for vector in vectors]}
        with docs_path.open("r", encoding="utf-8") as file:
            document_stores[index_name] = json.load(file)
    else:
        indexes[index_name] = _create_index()
        document_stores[index_name] = []

    return indexes[index_name], document_stores[index_name]


def _save_store(index_name: str):
    idx, docs = _load_store(index_name)
    index_path, docs_path = _index_paths(index_name)
    vectors_path = _vectors_path(index_name)
    if faiss is not None:
        faiss.write_index(idx, str(index_path))
    else:
        vectors = np.array(idx["vectors"], dtype="float32") if idx["vectors"] else np.empty((0, dimension), dtype="float32")
        np.save(vectors_path, vectors)

    with docs_path.open("w", encoding="utf-8") as file:
        json.dump(docs, file, ensure_ascii=True, indent=2)


def reset_index(index_name: str):
    indexes[index_name] = _create_index()
    document_stores[index_name] = []
    _save_store(index_name)


def normalize_text(text: str) -> str:
    cleaned = text.replace("\x00", " ")
    cleaned = re.sub(r"\s+", " ", cleaned)
    return cleaned.strip()


def chunk_text(text: str, chunk_size: int = 1000, overlap: int = 200) -> list[str]:
    normalized = normalize_text(text)
    if not normalized:
        return []

    chunks = []
    start = 0
    while start < len(normalized):
        end = min(start + chunk_size, len(normalized))
        chunk = normalized[start:end].strip()
        if chunk:
            chunks.append(chunk)
        if end >= len(normalized):
            break
        start = max(end - overlap, start + 1)
    return chunks


def read_pdf(path: str) -> str:
    reader = PdfReader(path)
    pages = []
    for page in reader.pages:
        text = page.extract_text()
        if text:
            pages.append(text)

    extracted_text = "\n".join(pages).strip()
    if extracted_text:
        return extracted_text

    if fitz is not None:
        pdf = fitz.open(path)
        fallback_pages = []
        try:
            for page in pdf:
                text = page.get_text("text")
                if text:
                    fallback_pages.append(text)
        finally:
            pdf.close()

        extracted_text = "\n".join(fallback_pages).strip()
        if extracted_text:
            return extracted_text

    if fitz is not None and get_ocr_engine() is not None:
        pdf = fitz.open(path)
        ocr_pages = []
        try:
            for page in pdf:
                pix = page.get_pixmap(matrix=fitz.Matrix(2, 2), alpha=False)
                image_array = np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.height, pix.width, pix.n)
                ocr_result, _ = get_ocr_engine()(image_array)
                if not ocr_result:
                    continue

                page_text = " ".join(
                    item[1]
                    for item in ocr_result
                    if len(item) > 1 and item[1]
                ).strip()
                if page_text:
                    ocr_pages.append(page_text)
        finally:
            pdf.close()

        extracted_text = "\n".join(ocr_pages).strip()
        if extracted_text:
            return extracted_text

    raise ValueError(
        "No readable text found in the PDF. This file may be a scanned/image-only PDF and needs OCR before ingestion."
    )


def read_text_file(path: str) -> str:
    with open(path, "r", encoding="utf-8", errors="ignore") as file:
        return file.read()


def get_ocr_engine():
    global ocr_engine, ocr_engine_error

    if ocr_engine is not None:
        return ocr_engine
    if ocr_engine_error is not None or RapidOCR is None:
        return None

    try:
        ocr_engine = RapidOCR()
    except Exception as exc:
        ocr_engine_error = str(exc)
        return None

    return ocr_engine


def _run_ocr_on_array(image_array: np.ndarray) -> str:
    engine = get_ocr_engine()
    if engine is None:
        return ""

    ocr_result, _ = engine(image_array)
    if not ocr_result:
        return ""

    return " ".join(
        item[1]
        for item in ocr_result
        if len(item) > 1 and item[1]
    ).strip()


def read_image_file(path: str) -> str:
    if get_ocr_engine() is None:
        raise ValueError(
            ocr_engine_error or "OCR support is not available for image ingestion."
        )

    image = Image.open(path).convert("RGB")

    # Try several image variants so screenshots, low-contrast photos, and scans OCR more reliably.
    variants = [
        image,
        ImageOps.autocontrast(ImageOps.grayscale(image)),
        ImageOps.posterize(ImageOps.autocontrast(image), 3),
        ImageOps.autocontrast(ImageOps.grayscale(image).filter(ImageFilter.SHARPEN)),
    ]

    best_text = ""
    for variant in variants:
        text = _run_ocr_on_array(np.array(variant))
        if len(text) > len(best_text):
            best_text = text
        if len(best_text) >= 120:
            break

    if best_text:
        return best_text

    raise ValueError(
        "No readable text found in the image. Try a clearer screenshot, higher-resolution image, or better lighting."
    )


def read_document(path: str) -> str:
    extension = Path(path).suffix.lower()
    if extension == ".pdf":
        return read_pdf(path)
    if extension == ".txt":
        return read_text_file(path)
    if extension in SUPPORTED_IMAGE_EXTENSIONS:
        return read_image_file(path)
    raise ValueError(f"Unsupported file type: {extension}")


def infer_content_type(filename: str) -> str:
    lowered = filename.lower()
    if "important" in lowered and "topic" in lowered:
        return "important_topics"
    if "syllabus" in lowered:
        return "syllabus"
    if "pyq" in lowered or "minor" in lowered or "major" in lowered or "exam" in lowered:
        return "pyq"
    return "notes"


def infer_priority(content_type: str) -> int:
    priorities = {
        "important_topics": 4,
        "syllabus": 3,
        "pyq": 2,
        "notes": 1,
    }
    return priorities.get(content_type, 1)


def parse_semester_number(value: str):
    match = re.search(r"semester[_ -]?(\d+)", value.lower())
    return int(match.group(1)) if match else None


def parse_subject_folder(folder_name: str) -> dict:
    clean_name = folder_name.strip().replace("__", "_")
    match = re.match(r"(.+)_([A-Za-z]{2,5})[_-]?(\d{2,4})$", clean_name)

    subject_name = clean_name
    subject_code = None
    if match:
        subject_name = match.group(1)
        subject_code = f"{match.group(2).upper()}-{match.group(3)}"

    subject_name = subject_name.replace("_", " ")
    subject_name = re.sub(r"\s+", " ", subject_name).strip()

    return {
        "subject": subject_name.title(),
        "subject_code": subject_code,
        "subject_slug": re.sub(r"[^a-z0-9]+", "-", subject_name.lower()).strip("-"),
    }


def extract_kb_metadata(path: str, kb_root: str) -> dict:
    relative_parts = Path(path).resolve().relative_to(Path(kb_root).resolve()).parts
    if len(relative_parts) < 4:
        raise ValueError(f"Knowledge-base path is too shallow to infer metadata: {path}")

    branch = relative_parts[0].lower()
    semester = parse_semester_number(relative_parts[1])
    subject_info = parse_subject_folder(relative_parts[2])
    filename = relative_parts[-1]
    content_type = infer_content_type(filename)

    return {
        "branch": branch,
        "semester": semester,
        "filename": filename,
        "source_path": str(Path(path).resolve()),
        "content_type": content_type,
        "priority": infer_priority(content_type),
        **subject_info,
    }


def get_subjects_from_folder_structure(kb_root: str, branch: str, semester: int) -> list[dict]:
    branch_path = Path(kb_root).resolve() / branch.lower() / f"semester_{semester}"
    if not branch_path.exists():
        return []

    subjects = []
    for item in branch_path.iterdir():
        if not item.is_dir():
            continue

        subject_info = parse_subject_folder(item.name)
        subjects.append({
            "subject": subject_info["subject"],
            "subject_slug": subject_info["subject_slug"],
            "subject_code": subject_info["subject_code"],
            "semester": semester,
            "branch": branch.lower(),
            "folder_name": item.name,
        })

    return sorted(subjects, key=lambda item: item["subject"])


def add_document(text: str, embedding, metadata: dict | None = None, index_name: str = "KB"):
    idx, docs = _load_store(index_name)
    vector = np.array([embedding], dtype="float32")
    if faiss is not None:
        idx.add(vector)
    else:
        idx["vectors"].append(vector[0])
    docs.append({
        "id": str(uuid.uuid4()),
        "text": text,
        "metadata": metadata or {},
    })


def _metadata_matches(metadata: dict, filters: dict | None) -> bool:
    if not filters:
        return True

    for key, value in filters.items():
        if value is None or value == "":
            continue
        if metadata.get(key) != value:
            return False
    return True


def search(query_embedding, index_name: str = "KB", k: int = 4, filters: dict | None = None):
    idx, docs = _load_store(index_name)
    if not docs:
        return []

    candidate_count = min(len(docs), max(k * 10, 20))
    if faiss is not None:
        distances, indices = idx.search(np.array([query_embedding], dtype="float32"), candidate_count)
    else:
        vectors = np.array(idx["vectors"], dtype="float32")
        if len(vectors) == 0:
            return []
        query = np.array(query_embedding, dtype="float32")
        distances_array = np.sum((vectors - query) ** 2, axis=1)
        sorted_indices = np.argsort(distances_array)[:candidate_count]
        distances = np.array([distances_array[sorted_indices]], dtype="float32")
        indices = np.array([sorted_indices], dtype="int64")

    results = []
    seen = set()
    for distance, doc_index in zip(distances[0], indices[0]):
        if doc_index == -1 or doc_index >= len(docs):
            continue
        doc = docs[doc_index]
        if doc["id"] in seen or not _metadata_matches(doc.get("metadata", {}), filters):
            continue

        score = float(distance) - (doc.get("metadata", {}).get("priority", 1) * 0.15)
        results.append({
            "text": doc["text"],
            "metadata": doc.get("metadata", {}),
            "score": score,
        })
        seen.add(doc["id"])

    results.sort(key=lambda item: item["score"])
    return results[:k]


def format_context_block(results: list[dict]) -> str:
    if not results:
        return ""

    blocks = []
    for item in results:
        metadata = item.get("metadata", {})
        label_parts = [
            metadata.get("subject"),
            f"Semester {metadata['semester']}" if metadata.get("semester") else None,
            metadata.get("content_type"),
            metadata.get("filename"),
        ]
        label = " | ".join(part for part in label_parts if part)
        blocks.append(f"[{label}]\n{item['text']}")
    return "\n\n".join(blocks)


def ingest_document(path: str, index_name: str = "KB", metadata: dict | None = None) -> str:
    text = read_document(path)
    chunks = chunk_text(text)

    if not chunks:
        raise ValueError(f"No readable text found in {path}")

    for chunk_number, chunk in enumerate(chunks, start=1):
        chunk_metadata = {
            **(metadata or {}),
            "chunk_number": chunk_number,
        }
        embedding = embed_text(chunk)
        add_document(chunk, embedding, metadata=chunk_metadata, index_name=index_name)

    _save_store(index_name)
    return index_name


def ingest_knowledge_base(kb_root: str, index_name: str = "KB") -> dict:
    kb_root_path = Path(kb_root).resolve()
    if not kb_root_path.exists():
        raise FileNotFoundError(f"Knowledge base folder not found: {kb_root}")

    reset_index(index_name)

    ingested_files = 0
    for file_path in kb_root_path.rglob("*"):
        if not file_path.is_file() or file_path.suffix.lower() not in {".pdf", ".txt", *SUPPORTED_IMAGE_EXTENSIONS}:
            continue

        metadata = extract_kb_metadata(str(file_path), str(kb_root_path))
        ingest_document(str(file_path), index_name=index_name, metadata=metadata)
        ingested_files += 1

    return {
        "index_name": index_name,
        "ingested_files": ingested_files,
        "documents": len(document_stores.get(index_name, [])),
    }


def get_available_subjects(branch: str | None = None, semester: int | None = None) -> list[dict]:
    _, docs = _load_store("KB")
    subjects = {}

    for doc in docs:
        metadata = doc.get("metadata", {})
        if branch and metadata.get("branch") != branch:
            continue
        if semester and metadata.get("semester") != semester:
            continue

        slug = metadata.get("subject_slug")
        if not slug or slug in subjects:
            continue

        subjects[slug] = {
            "subject": metadata.get("subject"),
            "subject_slug": slug,
            "subject_code": metadata.get("subject_code"),
            "semester": metadata.get("semester"),
            "branch": metadata.get("branch"),
        }

    return sorted(subjects.values(), key=lambda item: item["subject"])
