"""Local-only demonstration; never expose this command as an unauthenticated API."""
import argparse
import sys

from app.services.document_qa import Source, answer_demo_question

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

parser = argparse.ArgumentParser(description="Ask a question about the Nexora demo")
parser.add_argument("question", help="Question to answer using the available demo evidence")
args = parser.parse_args()
answer, sources = answer_demo_question(args.question)
print("\n" + answer + "\n\nData sources:")
for i, source in enumerate(sources, 1):
    if isinstance(source, Source):
        print(f"[Source {i}] {source.document}, page {source.page} (similarity: {source.similarity:.3f})")
    else:
        print("Database: " + ", ".join(source.tables))
