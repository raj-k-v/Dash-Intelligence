from app.services.ingestion import ingest_documents


if __name__ == "__main__":
    result = ingest_documents()
    print(f"Ingested {result['documents']} documents and {result['chunks']} chunks into pgvector.")
