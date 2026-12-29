"""Authenticated chat over synthetic Nexora data."""
import logging
from uuid import UUID

import psycopg
import requests
from fastapi import APIRouter, BackgroundTasks, HTTPException, Request
from starlette.concurrency import run_in_threadpool
from pydantic import BaseModel, Field, field_validator

from app.api.access import CurrentMember
from app.api.routes.conversations import prepare_turn, save_turn
from app.services.document_qa import answer_demo_question

router = APIRouter(tags=["local demo"])
logger = logging.getLogger(__name__)


class ChatRequest(BaseModel):
    conversation_id: UUID | None = None
    question: str = Field(min_length=1, max_length=2000)

    @field_validator("question")
    @classmethod
    def question_not_blank(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Question cannot be blank")
        return value


@router.post("/demo/chat")
async def demo_chat(payload: ChatRequest, member: CurrentMember, background_tasks: BackgroundTasks,
                    request: Request) -> dict:
    history = await run_in_threadpool(prepare_turn, member, payload.conversation_id)
    model_history = [{"role": message.role, "content": message.content[:4000]}
                     for message in reversed(history) if message.role in {"user", "assistant"}]
    try:
        answer, sources = await run_in_threadpool(answer_demo_question, payload.question, model_history,
                                                  company_id=member.company_id, workspace_role=member.role)
    except psycopg.Error as exc:
        logger.exception("Demo chat database retrieval failed")
        raise HTTPException(status_code=503, detail="Supabase/Postgres retrieval failed. Check the database connection, DNS/network access, and pgvector setup.") from exc
    except requests.HTTPError as exc:
        status = exc.response.status_code if exc.response is not None else None
        logger.warning("Groq request failed with HTTP status %s", status)
        if status == 429:
            detail = "Groq rate limit reached. Wait and try again, or check your Groq usage limits."
            retry_after = exc.response.headers.get("retry-after", "")
            if retry_after.isdecimal() and 0 < int(retry_after) <= 86400:
                detail = f"Groq rate limit reached. Try again in about {retry_after} seconds, or check your Groq usage limits."
        elif status in (401, 403):
            detail = "Groq rejected the API credentials. Check GROQ_API_KEY in backend/.env."
        elif status in (400, 404):
            detail = f"Groq rejected the request (HTTP {status}). Check GROQ_MODEL and the backend logs."
        else:
            detail = f"Groq request failed (HTTP {status}). Try again and check the backend logs."
        raise HTTPException(status_code=503, detail=detail) from exc
    except requests.RequestException as exc:
        logger.exception("Demo chat Groq request failed")
        raise HTTPException(status_code=503, detail="The Groq API request failed. Check internet access, GROQ_API_KEY, and GROQ_MODEL.") from exc
    except RuntimeError as exc:
        logger.exception("Demo chat configuration or retrieval failed")
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except Exception as exc:
        logger.exception("Demo chat request failed")
        raise HTTPException(status_code=503, detail=f"Document answer generation failed ({type(exc).__name__}). Check the backend logs.") from exc
    source_items = []
    for index, source in enumerate(sources, 1):
        if hasattr(source, 'document'):
            source_items.append({'id': index, 'type': 'pdf', 'document': source.document, 'page': source.page})
        elif hasattr(source, 'tables'):
            source_items.append({'id': index, 'type': 'sql', 'tables': list(source.tables)})
    if await request.is_disconnected():
        raise HTTPException(499, "The chat request was cancelled.")
    conversation = await run_in_threadpool(save_turn, member, payload.conversation_id, history, payload.question,
                                            answer, source_items, background_tasks)
    return {"answer": answer, "sources": source_items, "conversation": conversation}
