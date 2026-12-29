"""PDF-to-pgvector ingestion for approved Dash documents."""
from __future__ import annotations

import re
import uuid
from dataclasses import dataclass
from pathlib import Path

import fitz
import psycopg
from sentence_transformers import SentenceTransformer

from app.core.config import get_settings

ALLOWED_ROLES = ["master_admin", "executive"]
ID_NAMESPACE = uuid.UUID("1be2d351-1a9c-492c-b967-d38c5f69b211")
_model: SentenceTransformer | None = None


@dataclass(frozen=True)
class TextChunk:
    page_number: int
    text: str


def normalize_text(value: str) -> str:
    return re.sub(r"\s+", " ", value).strip()


def extract_pages(pdf_path: Path) -> list[tuple[int, str]]:
    document = fitz.open(pdf_path)
    try:
        return [(index + 1, normalize_text(page.get_text("text"))) for index, page in enumerate(document)]
    finally:
        document.close()


def chunk_pages(pages: list[tuple[int, str]], max_characters: int = 1_800, overlap_characters: int = 250) -> list[TextChunk]:
    """Chunk per page so every retrieved passage has a truthful PDF page citation."""
    chunks: list[TextChunk] = []
    for page_number, page_text in pages:
        if not page_text:
            continue
        paragraphs = [part.strip() for part in re.split(r"(?<=[.!?])\s+(?=[A-Z])", page_text) if part.strip()]
        buffer = ""
        for paragraph in paragraphs:
            candidate = f"{buffer} {paragraph}".strip()
            if buffer and len(candidate) > max_characters:
                chunks.append(TextChunk(page_number, buffer))
                buffer = f"{buffer[-overlap_characters:]} {paragraph}".strip()
            else:
                buffer = candidate
        if buffer:
            chunks.append(TextChunk(page_number, buffer))
    return chunks


def get_embedding_model() -> SentenceTransformer:
    global _model
    if _model is None:
        _model = SentenceTransformer(get_settings().embedding_model)
    return _model


def vector_literal(values: list[float]) -> str:
    return "[" + ",".join(f"{value:.8f}" for value in values) + "]"


def document_type(pdf_path: Path) -> str:
    name = pdf_path.stem
    if "policy" in name or "handbook" in name:
        return "policy"
    if "meeting" in name:
        return "meeting_notes"
    if "strategy" in name or "plan" in name:
        return "strategy"
    return "report"


def ingest_documents(documents_path: Path | None = None) -> dict[str, int]:
    """Replace indexed Nexora documents with fresh page-aware BGE embeddings."""
    settings = get_settings()
    source_directory = documents_path or settings.demo_documents_path
    pdf_paths = sorted(source_directory.rglob("*.pdf"))
    if not pdf_paths:
        raise FileNotFoundError(f"No PDF files found in {source_directory}")
    if not settings.database_url:
        raise RuntimeError("DATABASE_URL is not configured")

    prepared: list[tuple[Path, list[TextChunk], list[list[float]]]] = []
    model = get_embedding_model()
    for pdf_path in pdf_paths:
        chunks = chunk_pages(extract_pages(pdf_path))
        if not chunks:
            continue
        vectors = model.encode([chunk.text for chunk in chunks], normalize_embeddings=True, show_progress_bar=False)
        if any(len(vector) != settings.embedding_dimensions for vector in vectors):
            raise ValueError("Embedding dimension does not match document_chunks.embedding")
        prepared.append((pdf_path, chunks, [vector.tolist() for vector in vectors]))

    with psycopg.connect(settings.database_url) as connection:
        with connection.cursor() as cursor:
            cursor.execute("SELECT id FROM companies WHERE slug = %s", ("nexora",))
            result = cursor.fetchone()
            if not result:
                raise RuntimeError("Nexora company row is missing; import demo CSV data first")
            company_id = result[0]
            for pdf_path, chunks, vectors in prepared:
                relative_path = pdf_path.relative_to(source_directory).as_posix()
                doc_id = uuid.uuid5(ID_NAMESPACE, f"nexora:{relative_path}")
                cursor.execute("DELETE FROM document_chunks WHERE document_id = %s", (doc_id,))
                cursor.execute("DELETE FROM documents WHERE id = %s", (doc_id,))
                cursor.execute(
                    """INSERT INTO documents (id, company_id, document_name, department, document_type, relative_path, version, allowed_roles)
                       VALUES (%s, %s, %s, %s, %s, %s, %s, %s)""",
                    (doc_id, company_id, pdf_path.name, pdf_path.parent.name, document_type(pdf_path), relative_path, "1.0", ALLOWED_ROLES),
                )
                for index, (chunk, vector) in enumerate(zip(chunks, vectors)):
                    cursor.execute(
                        """INSERT INTO document_chunks (id, company_id, document_id, chunk_index, page_number, chunk_text, embedding, allowed_roles)
                           VALUES (%s, %s, %s, %s, %s, %s, %s::extensions.vector, %s)""",
                        (uuid.uuid5(ID_NAMESPACE, f"{doc_id}:{index}"), company_id, doc_id, index, chunk.page_number, chunk.text, vector_literal(vector), ALLOWED_ROLES),
                    )
        connection.commit()
    return {"documents": len(prepared), "chunks": sum(len(chunks) for _, chunks, _ in prepared)}
