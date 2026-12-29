"""Generate local embeddings with one CPU model per process."""
from __future__ import annotations

from threading import Lock
from typing import TYPE_CHECKING

from app.core.config import get_settings

if TYPE_CHECKING:
    from fastembed import TextEmbedding

_model: TextEmbedding | None = None
_embedding_lock = Lock()


def embed_texts(texts: list[str]) -> list[list[float]]:
    global _model
    settings = get_settings()

    # Limit concurrent inference memory and prevent duplicate loads on a cold start.
    with _embedding_lock:
        if _model is None:
            from fastembed import TextEmbedding

            _model = TextEmbedding(model_name=settings.embedding_model, threads=1)
        vectors = [vector.tolist() for vector in _model.embed(texts, batch_size=4)]

    if any(len(vector) != settings.embedding_dimensions for vector in vectors):
        raise ValueError("Embedding dimensions do not match document_chunks.embedding")
    return vectors


def vector_literal(values: list[float]) -> str:
    return "[" + ",".join(f"{value:.8f}" for value in values) + "]"
