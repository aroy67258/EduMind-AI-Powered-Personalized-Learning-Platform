import hashlib
import re

import numpy as np
from sentence_transformers import SentenceTransformer

MODEL_NAME = "all-MiniLM-L6-v2"
EMBEDDING_DIMENSION = 384
_model = None
_model_load_failed = False


def get_model():
    global _model, _model_load_failed

    if _model is not None:
        return _model
    if _model_load_failed:
        return None

    try:
        _model = SentenceTransformer(MODEL_NAME, local_files_only=True)
        return _model
    except Exception:
        try:
            _model = SentenceTransformer(MODEL_NAME)
            return _model
        except Exception:
            _model_load_failed = True
            return None


def fallback_embed_text(text: str):
    vector = np.zeros(EMBEDDING_DIMENSION, dtype="float32")
    tokens = re.findall(r"\w+", (text or "").lower())

    if not tokens:
        return vector

    for token in tokens:
        digest = hashlib.sha256(token.encode("utf-8")).digest()
        index = int.from_bytes(digest[:4], "big") % EMBEDDING_DIMENSION
        sign = 1.0 if digest[4] % 2 == 0 else -1.0
        vector[index] += sign

    norm = np.linalg.norm(vector)
    if norm > 0:
        vector /= norm
    return vector


def embed_text(text):
    model = get_model()
    if model is None:
        return fallback_embed_text(text)
    return np.asarray(model.encode(text), dtype="float32")
