"""Conversation thread API with per-user workspace ownership."""
import json
import logging
import re
from datetime import datetime
from uuid import UUID

import requests
from fastapi import APIRouter, BackgroundTasks, HTTPException
from pydantic import BaseModel, Field

from app.core.config import get_settings
from app.api.access import ACCESS_DENIED, CurrentMember, Member, audit, workspace_connection
from app.api.demo_guests import check_demo_question_limit

router = APIRouter(prefix="/conversations", tags=["conversations"])
logger = logging.getLogger(__name__)


class CreateConversation(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    first_message: str = Field(min_length=1, max_length=2000)


class UpdateConversation(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    is_pinned: bool | None = None


class Message(BaseModel):
    id: UUID
    role: str
    content: str
    sources: list[dict]
    created_at: datetime


class ConversationSummary(BaseModel):
    id: UUID
    title: str
    is_pinned: bool
    updated_at: datetime


class ConversationDetail(ConversationSummary):
    messages: list[Message]


_connection = workspace_connection


def _owned_conversation(cursor, conversation_id: UUID, member: Member, *, lock: bool = False):
    query = ("select id, title, is_pinned, updated_at from public.conversations "
             "where id = %s and company_id = %s and owner_id = %s")
    cursor.execute(query + (" for update" if lock else ""), (conversation_id, member.company_id, member.user_id))
    row = cursor.fetchone()
    if row is None:
        raise HTTPException(404, "Conversation not found")
    return row


def fallback_title(first_message: str) -> str:
    """Create a short topic title while Groq generates the polished version."""
    question = " ".join(first_message.strip().lower().split())
    if re.search(r"\brisk\w*\b", question) and "board" in question:
        return "Board risk findings"
    if re.search(r"\bcompany\b", question) and re.search(r"\bdoing\b|\bperformance\b", question):
        return "Company performance overview"

    changed = re.match(r"^what changed in (?:the )?(.+?)[?.!]*$", question)
    if changed:
        topic = re.sub(r"\b(this|that|last|current|new)\b.*$", "", changed.group(1)).strip()
        words = re.findall(r"[^\W_]+(?:['’/-][^\W_]+)*", topic, flags=re.UNICODE)[:4]
        if words:
            return " ".join(word.title() for word in [*words, "changes"])

    question = re.sub(
        r"^(?:what|how|why|when|where|who|which)\s+(?:(?:much|many|long|often|well)\s+)?(?:(?:is|are|was|were|do|does|did|can|could|should|would|has|have|had|changed)\s+)?(?:(?:our|the|a|an)\s+)?",
        "",
        question,
    )
    words = re.findall(r"[^\W_]+(?:['’/-][^\W_]+)*", question, flags=re.UNICODE)
    ignored = {"do", "does", "did", "is", "are", "was", "were", "the", "our", "a", "an", "receive", "received", "identify", "identified", "earn", "earned", "doing"}
    words = [word for word in words if word.lower() not in ignored]
    if "leave" in (word.lower() for word in words) and any(word.lower().startswith("employee") for word in words):
        return "Employee leave policy"
    trailing = {"please", "thanks", "thank", "about", "today", "this", "year"}
    while words and words[-1].lower() in trailing:
        words.pop()
    words = words[:5]
    if not words:
        return "Company conversation summary"
    if len(words) == 1:
        words.extend(("topic", "summary"))
    elif len(words) == 2:
        words.append("summary")
    return " ".join(word.title() for word in words)


def _is_question_style_title(title: str) -> bool:
    normalized = re.sub(r"[^\w\s]", " ", title.lower())
    normalized = " ".join(normalized.split())
    return normalized.startswith(("what ", "how ", "why ", "when ", "where ", "who ", "which ")) or "question overview" in normalized or normalized in {
        "question overview",
        "new conversation overview",
    }


def _normalize_generated_title(raw_title: str, first_message: str) -> str:
    title = raw_title.strip().splitlines()[0] if raw_title.strip() else ""
    title = re.sub(r"(?i)^title\s*:\s*", "", title)
    title = re.sub(r"^[\s\"'“”‘’`*#•–—-]+|[\s\"'“”‘’`*#•–—-]+$", "", title)
    words = title.split()
    if len(words) < 3 or _is_question_style_title(title):
        return fallback_title(first_message)
    return " ".join(words[:6]).rstrip(".,:;!?—-")


def generate_title(conversation_id: UUID, first_message: str, expected_title: str, member: Member) -> None:
    settings = get_settings()
    try:
        response = requests.post("https://api.groq.com/openai/v1/chat/completions", headers={"Authorization": f"Bearer {settings.groq_api_key}"}, json={"model": settings.groq_model, "temperature": 0.2, "max_tokens": 32, "messages": [{"role": "system", "content": "Write a concise topic title of 3 to 6 words. Use a short noun phrase that names the subject, for example: Refund policy changes. Never write a question, never start with what, how, why, when, where, who, or which, and never use the phrase question overview. Return only the title, without quotes, a label, or ending punctuation."}, {"role": "user", "content": first_message}]}, timeout=12)
        response.raise_for_status()
        title = _normalize_generated_title(response.json()["choices"][0]["message"]["content"], first_message)
    except Exception:
        logger.info("Title generation failed for %s; the shortened first-message title remains", conversation_id)
        return
    try:
        with _connection() as connection, connection.cursor() as cursor:
            cursor.execute("""
                update public.conversations set title = %s
                where id = %s and company_id = %s and owner_id = %s
                  and title_renamed = false and title = %s
            """, (title, conversation_id, member.company_id, member.user_id, expected_title))
    except HTTPException:
        logger.exception("Generated title could not be saved")


def read_messages(cursor, conversation_id: UUID, *, recent_only=False) -> list[Message]:
    order = " order by created_at desc, id desc limit 10" if recent_only else " order by created_at, id"
    cursor.execute(
        "select id, role, content, sources, created_at from public.conversation_messages where conversation_id = %s"
        + order, (conversation_id,),
    )
    return [
        Message(id=row[0], role=row[1], content=row[2], sources=row[3] or [], created_at=row[4])
        for row in cursor.fetchall()
    ]


def _summary(row) -> ConversationSummary:
    return ConversationSummary(id=row[0], title=row[1], is_pinned=row[2], updated_at=row[3])


@router.get("", response_model=list[ConversationSummary])
def list_conversations(member: CurrentMember) -> list[ConversationSummary]:
    with _connection() as connection, connection.cursor() as cursor:
        cursor.execute("""
            select id, title, is_pinned, updated_at from public.conversations
            where company_id = %s and owner_id = %s
            order by is_pinned desc, updated_at desc, id limit 100
        """, (member.company_id, member.user_id))
        return [_summary(row) for row in cursor.fetchall()]


def _create_conversation(cursor, member: Member, title: str, renamed: bool = False):
    cursor.execute("""
        insert into public.conversations (title, company_id, owner_id, actor_key, title_renamed)
        values (%s, %s, %s, 'member', %s) returning id, title, is_pinned, updated_at
    """, (title, member.company_id, member.user_id, renamed))
    row = cursor.fetchone()
    audit(cursor, member, "conversation.created", row[0])
    return row


def _append_message(cursor, conversation_id: UUID, role: str, content: str, sources=None) -> Message:
    # Postgres now() is constant within a transaction, so give consecutive messages distinct times.
    cursor.execute("""
        insert into public.conversation_messages (conversation_id, role, content, sources, created_at)
        values (%s, %s, %s, %s::jsonb, greatest(clock_timestamp(),
            (select max(created_at) + interval '1 microsecond' from public.conversation_messages where conversation_id = %s)))
        returning id, role, content, sources, created_at
    """, (conversation_id, role, content, json.dumps(sources or []), conversation_id))
    return Message(**dict(zip(("id", "role", "content", "sources", "created_at"), cursor.fetchone())))


@router.post("", response_model=ConversationDetail, status_code=201)
def create_conversation(payload: CreateConversation, member: CurrentMember) -> ConversationDetail:
    question = payload.first_message.strip()
    if not question:
        raise HTTPException(422, "Question cannot be blank.")
    title = (payload.title or "").strip()
    with _connection() as connection, connection.cursor() as cursor:
        if member.demo_name:
            check_demo_question_limit(cursor, member)
        row = _create_conversation(cursor, member, title or fallback_title(question), bool(title))
        message = _append_message(cursor, row[0], "user", question)
        if member.demo_name:
            audit(cursor, member, "chat.requested", row[0])
        return ConversationDetail(**_summary(row).model_dump(), messages=[message])


@router.get("/{conversation_id}", response_model=ConversationDetail)
def get_conversation(conversation_id: UUID, member: CurrentMember) -> ConversationDetail:
    with _connection() as connection, connection.cursor() as cursor:
        row = _owned_conversation(cursor, conversation_id, member)
        return ConversationDetail(**_summary(row).model_dump(), messages=read_messages(cursor, conversation_id))


def prepare_turn(member: Member, conversation_id: UUID | None) -> list[Message]:
    with _connection() as connection, connection.cursor() as cursor:
        messages = []
        if conversation_id is not None:
            _owned_conversation(cursor, conversation_id, member)
            messages = read_messages(cursor, conversation_id, recent_only=True)
        if member.demo_name:
            check_demo_question_limit(cursor, member)
        audit(cursor, member, "chat.requested", conversation_id)
        return messages


def save_turn(member: Member, conversation_id: UUID | None, history: list[Message], question: str,
              answer: str, sources: list[dict], background_tasks: BackgroundTasks) -> ConversationSummary:
    with _connection() as connection, connection.cursor() as cursor:
        cursor.execute("""
            select role from public.workspace_memberships
            where company_id = %s and user_id = %s and enabled for share
        """, (member.company_id, member.user_id))
        if cursor.fetchone() != (member.role,):
            raise HTTPException(403, ACCESS_DENIED)
        if conversation_id is None:
            row = _create_conversation(cursor, member, fallback_title(question))
            first_question = question
        else:
            row = _owned_conversation(cursor, conversation_id, member, lock=True)
            cursor.execute("""
                select id from public.conversation_messages where conversation_id = %s
                order by created_at desc, id desc limit 1
            """, (conversation_id,))
            if cursor.fetchone() != ((history[0].id,) if history else None):
                raise HTTPException(409, "This chat changed while the reply was being generated. Reopen it and try again.")
            first_question = None
            cursor.execute("""
                select content from public.conversation_messages
                where conversation_id = %s and role = 'user'
                  and not exists (select 1 from public.conversation_messages
                                  where conversation_id = %s and role = 'assistant')
                order by created_at, id limit 1
            """, (conversation_id, conversation_id))
            first = cursor.fetchone()
            if first:
                first_question = first[0]
        _append_message(cursor, row[0], "user", question)
        _append_message(cursor, row[0], "assistant", answer, sources)
        cursor.execute("""
            update public.conversations set updated_at = now() where id = %s
            returning id, title, is_pinned, updated_at
        """, (row[0],))
        updated = _summary(cursor.fetchone())
        audit(cursor, member, "chat.answered", row[0])
    if first_question:
        background_tasks.add_task(generate_title, row[0], first_question, row[1], member)
    return updated


@router.patch("/{conversation_id}", response_model=ConversationSummary)
def update_conversation(conversation_id: UUID, payload: UpdateConversation, member: CurrentMember) -> ConversationSummary:
    if payload.title is None and payload.is_pinned is None:
        raise HTTPException(422, "No conversation changes supplied")
    if payload.title is not None and not payload.title.strip():
        raise HTTPException(422, "Conversation title cannot be empty")
    with _connection() as connection, connection.cursor() as cursor:
        cursor.execute("""
            update public.conversations
            set title = coalesce(%s, title), title_renamed = title_renamed or %s,
                is_pinned = coalesce(%s, is_pinned), updated_at = now()
            where id = %s and company_id = %s and owner_id = %s
            returning id, title, is_pinned, updated_at
        """, (payload.title.strip() if payload.title else None, payload.title is not None,
              payload.is_pinned, conversation_id, member.company_id, member.user_id))
        row = cursor.fetchone()
        if row is None:
            raise HTTPException(404, "Conversation not found")
        if payload.title is not None:
            audit(cursor, member, "conversation.renamed", conversation_id)
        if payload.is_pinned is not None:
            audit(cursor, member, "conversation.pinned" if payload.is_pinned else "conversation.unpinned", conversation_id)
        return _summary(row)


@router.delete("/{conversation_id}", status_code=204)
def delete_conversation(conversation_id: UUID, member: CurrentMember) -> None:
    with _connection() as connection, connection.cursor() as cursor:
        _owned_conversation(cursor, conversation_id, member, lock=True)
        cursor.execute("delete from public.conversation_messages where conversation_id = %s", (conversation_id,))
        cursor.execute("delete from public.conversations where id = %s and company_id = %s and owner_id = %s",
                       (conversation_id, member.company_id, member.user_id))
        audit(cursor, member, "conversation.deleted", conversation_id)
