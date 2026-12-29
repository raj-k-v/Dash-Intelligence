"""Resolve a verified Supabase session to a current Nexora membership."""
from contextlib import contextmanager
from dataclasses import dataclass
from typing import Annotated
from uuid import UUID

import psycopg
import requests
from fastapi import Depends, HTTPException, Request

from app.core.config import get_settings

SESSION_COOKIE = "dash_session"
DEMO_COMPANY_SLUG = "nexora"
ACCESS_DENIED = "Your account does not have access to this workspace."
DEMO_GUEST_DOMAIN = "@dash-demo.invalid"


@dataclass(frozen=True)
class Member:
    user_id: UUID
    email: str
    company_id: UUID
    company_name: str
    role: str
    demo_name: str | None = None


@contextmanager
def workspace_connection():
    url = get_settings().database_url
    if not url:
        raise HTTPException(503, "The workspace database is not configured.")
    try:
        with psycopg.connect(url, connect_timeout=5) as connection:
            yield connection
    except psycopg.Error as exc:
        raise HTTPException(503, "The workspace database is unavailable.") from exc


def auth_request(method: str, path: str, *, token=None, data=None, params=None, admin=False):
    settings = get_settings()
    key = settings.supabase_service_role_key if admin else (settings.supabase_publishable_key or settings.supabase_anon_key)
    if not settings.supabase_url or not key or "YOUR_" in key or "YOUR_" in settings.supabase_url:
        raise HTTPException(503, "Supabase Auth is not configured.")
    headers = {"apikey": key}
    if token or (admin and not key.startswith("sb_secret_")):
        headers["Authorization"] = f"Bearer {token or key}"
    try:
        return requests.request(method, f"{settings.supabase_url.rstrip('/')}/auth/v1/{path}",
                                headers=headers, json=data, params=params, timeout=10, allow_redirects=False)
    except requests.RequestException as exc:
        raise HTTPException(503, "Supabase Auth is unavailable.") from exc


def member_for_token(token: str | None) -> Member:
    if not token:
        raise HTTPException(401, "Sign in to continue.")
    response = auth_request("GET", "user", token=token)
    if response.status_code in (401, 403, 404):
        raise HTTPException(401, "Your sign-in has expired. Please sign in again.")
    if response.status_code != 200:
        raise HTTPException(503, "Could not verify your Supabase session.")
    try:
        user = response.json()
        user_id = UUID(user["id"])
        email = user.get("email")
        demo_number = (user.get("app_metadata") or {}).get("dash_demo_number")
    except (KeyError, TypeError, ValueError) as exc:
        raise HTTPException(503, "Could not verify your Supabase session.") from exc
    if not isinstance(email, str) or not email or not user.get("email_confirmed_at"):
        raise HTTPException(403, ACCESS_DENIED)
    demo_name = None
    if demo_number is not None or email.endswith(DEMO_GUEST_DOMAIN):
        if (not email.endswith(DEMO_GUEST_DOMAIN) or not get_settings().demo_guest_access_enabled
                or type(demo_number) is not int or demo_number < 1):
            raise HTTPException(403, ACCESS_DENIED)
        demo_name = f"Demo Master {demo_number}"
    with workspace_connection() as connection, connection.cursor() as cursor:
        cursor.execute("""
            select m.company_id, c.name, m.role
            from public.workspace_memberships m
            join public.companies c on c.id = m.company_id
            where m.user_id = %s and m.enabled and c.slug = %s
        """, (user_id, DEMO_COMPANY_SLUG))
        row = cursor.fetchone()
    if row is None or (demo_name and row[2] != "executive"):
        raise HTTPException(403, ACCESS_DENIED)
    return Member(user_id, email, *row, demo_name=demo_name)


def require_member(request: Request) -> Member:
    return member_for_token(request.cookies.get(SESSION_COOKIE))


def require_master(member: Annotated[Member, Depends(require_member)]) -> Member:
    if member.role != "master_admin":
        raise HTTPException(403, "This action requires the master admin.")
    return member


CurrentMember = Annotated[Member, Depends(require_member)]
MasterMember = Annotated[Member, Depends(require_master)]


def audit(cursor, member: Member, action: str, target_id: UUID | None = None) -> None:
    cursor.execute("""
        insert into public.workspace_audit (company_id, actor_id, actor_email, action, target_id)
        values (%s, %s, %s, %s, %s)
    """, (member.company_id, member.user_id, member.demo_name or member.email, action, target_id))
