"""Workspace access, history review, and audit for the master admin."""
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, HTTPException, Query
from psycopg.rows import dict_row
from pydantic import BaseModel

from app.api.access import DEMO_GUEST_DOMAIN, MasterMember, audit, auth_request, workspace_connection
from app.api.routes.auth import EmailAddress
from app.api.routes.conversations import read_messages

router = APIRouter(prefix="/management", tags=["management"])
Offset = Annotated[int, Query(ge=0, le=100_000)]
PAGE_SIZE = 30
# Profile names are display labels only. Account ownership uses the Auth ID.
_DEMO_EMAIL = f"right(u.email, {len(DEMO_GUEST_DOMAIN)}) = '{DEMO_GUEST_DOMAIN}'"
_VISIBLE_EMAIL = f"case when {_DEMO_EMAIL} then null else u.email end as email"
_DISPLAY_NAME = f"""
    coalesce(
        case when {_DEMO_EMAIL} then 'Demo Master ' || (u.raw_app_meta_data->>'dash_demo_number') end,
        left(nullif(btrim(u.raw_user_meta_data->>'display_name'), ''), 120),
        left(nullif(btrim(u.raw_user_meta_data->>'full_name'), ''), 120),
        left(nullif(btrim(u.raw_user_meta_data->>'name'), ''), 120),
        u.email
    )
"""


class AccessChange(BaseModel):
    enabled: bool


def _page(cursor) -> dict:
    rows = cursor.fetchall()
    return {"items": rows[:PAGE_SIZE], "has_more": len(rows) > PAGE_SIZE}


def _find_auth_user(email: str):
    with workspace_connection() as connection, connection.cursor() as cursor:
        cursor.execute("select id, email_confirmed_at from auth.users where lower(email) = %s", (email,))
        return cursor.fetchone()


@router.get("/members")
def list_members(member: MasterMember, offset: Offset = 0) -> dict:
    with workspace_connection() as connection, connection.cursor(row_factory=dict_row) as cursor:
        cursor.execute(f"""
            select m.user_id, {_VISIBLE_EMAIL}, {_DISPLAY_NAME} as display_name, m.role, m.enabled, m.updated_at
            from public.workspace_memberships m join auth.users u on u.id = m.user_id
            where m.company_id = %s
            order by m.role desc, lower(u.email), m.user_id limit %s offset %s
        """, (member.company_id, PAGE_SIZE + 1, offset))
        return _page(cursor)


@router.post("/members", status_code=201)
def grant_access(payload: EmailAddress, member: MasterMember) -> dict:
    if payload.email.endswith(DEMO_GUEST_DOMAIN):
        raise HTTPException(422, "Use a company email address to grant executive access.")
    user = _find_auth_user(payload.email)
    if user is None:
        # A new account has no password. It can enter Dash only by proving mailbox access with OTP.
        reply = auth_request("POST", "admin/users", admin=True,
                             data={"email": payload.email, "email_confirm": True})
        user = _find_auth_user(payload.email)
        if user is None:
            if reply.status_code == 429:
                raise HTTPException(429, "Too many provisioning requests. Try again later.")
            raise HTTPException(503, "Could not provision the account in Supabase Auth.")
    user_id, confirmed_at = user
    if not confirmed_at:
        raise HTTPException(409, "The existing Supabase account needs to verify its email before access can be granted.")
    with workspace_connection() as connection, connection.cursor() as cursor:
        cursor.execute("""
            insert into public.workspace_memberships (company_id, user_id, role)
            values (%s, %s, 'executive')
            on conflict (company_id, user_id) do nothing
            returning user_id
        """, (member.company_id, user_id))
        if cursor.fetchone() is None:
            raise HTTPException(409, "That account already has a workspace membership. Use its access controls.")
        audit(cursor, member, "access.granted", user_id)
    return {"user_id": user_id, "email": payload.email, "role": "executive", "enabled": True}


@router.patch("/members/{user_id}")
def change_access(user_id: UUID, payload: AccessChange, member: MasterMember) -> dict:
    with workspace_connection() as connection, connection.cursor() as cursor:
        cursor.execute("""
            select role, enabled from public.workspace_memberships
            where company_id = %s and user_id = %s for update
        """, (member.company_id, user_id))
        row = cursor.fetchone()
        if not row:
            raise HTTPException(404, "Workspace member not found.")
        if row[0] == "master_admin":
            raise HTTPException(409, "The master account cannot be changed from this screen.")
        if row[1] != payload.enabled:
            cursor.execute("""
                update public.workspace_memberships set enabled = %s, updated_at = now()
                where company_id = %s and user_id = %s
            """, (payload.enabled, member.company_id, user_id))
            audit(cursor, member, "access.restored" if payload.enabled else "access.revoked", user_id)
    return {"user_id": user_id, "enabled": payload.enabled}


@router.get("/conversations")
def review_history(member: MasterMember, offset: Offset = 0, owner_id: UUID | None = None) -> dict:
    with workspace_connection() as connection, connection.cursor(row_factory=dict_row) as cursor:
        cursor.execute(f"""
            select c.id, c.title, c.updated_at, c.owner_id, {_VISIBLE_EMAIL}, {_DISPLAY_NAME} as display_name
            from public.conversations c join auth.users u on u.id = c.owner_id
            where c.company_id = %s and (%s::uuid is null or c.owner_id = %s)
            order by c.updated_at desc, c.id limit %s offset %s
        """, (member.company_id, owner_id, owner_id, PAGE_SIZE + 1, offset))
        page = _page(cursor)
        audit(cursor, member, "review.history", owner_id)
        return page


@router.get("/conversations/{conversation_id}")
def review_conversation(conversation_id: UUID, member: MasterMember) -> dict:
    with workspace_connection() as connection, connection.cursor() as cursor:
        cursor.execute(f"""
            select c.title, {_VISIBLE_EMAIL}, {_DISPLAY_NAME} from public.conversations c
            join auth.users u on u.id = c.owner_id where c.id = %s and c.company_id = %s
        """, (conversation_id, member.company_id))
        row = cursor.fetchone()
        if not row:
            raise HTTPException(404, "Conversation not found.")
        messages = read_messages(cursor, conversation_id)
        audit(cursor, member, "review.conversation", conversation_id)
        return {"id": conversation_id, "title": row[0], "email": row[1],
                "display_name": row[2], "messages": messages}


@router.get("/audit")
def list_audit(member: MasterMember, offset: Offset = 0) -> dict:
    with workspace_connection() as connection, connection.cursor(row_factory=dict_row) as cursor:
        cursor.execute("""
            select id, actor_email, action, target_id, created_at from public.workspace_audit
            where company_id = %s order by created_at desc, id desc limit %s offset %s
        """, (member.company_id, PAGE_SIZE + 1, offset))
        return _page(cursor)
