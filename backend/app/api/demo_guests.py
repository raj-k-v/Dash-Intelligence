"""Provision short-lived executive access to the synthetic Nexora workspace."""
from contextlib import contextmanager
import logging
from secrets import token_urlsafe
from uuid import UUID, uuid4

from fastapi import HTTPException

from app.api.access import ACCESS_DENIED, DEMO_COMPANY_SLUG, DEMO_GUEST_DOMAIN, Member, auth_request, workspace_connection

logger = logging.getLogger(__name__)
DEMO_STARTS_PER_HOUR = 20
DEMO_QUESTIONS_PER_GUEST = 10


def check_demo_question_limit(cursor, member: Member) -> None:
    # Hold a row lock until the request has been counted in the audit log.
    cursor.execute("""
        select 1 from public.workspace_memberships
        where company_id = %s and user_id = %s and role = 'executive' and enabled for update
    """, (member.company_id, member.user_id))
    if cursor.fetchone() is None:
        raise HTTPException(403, ACCESS_DENIED)
    cursor.execute("""
        select count(*) from public.workspace_audit
        where company_id = %s and actor_id = %s and action = 'chat.requested'
    """, (member.company_id, member.user_id))
    if cursor.fetchone()[0] >= DEMO_QUESTIONS_PER_GUEST:
        raise HTTPException(429, "This demo account has used its ten questions.")


def _reserve_demo_number():
    with workspace_connection() as connection, connection.cursor() as cursor:
        cursor.execute("select id from public.companies where slug = %s for update", (DEMO_COMPANY_SLUG,))
        company = cursor.fetchone()
        if company is None:
            raise HTTPException(503, "The demo workspace is unavailable.")
        company_id = company[0]
        cursor.execute("""
            select count(*) from public.workspace_demo_starts
            where company_id = %s and requested_at > clock_timestamp() - interval '1 hour'
        """, (company_id,))
        if cursor.fetchone()[0] >= DEMO_STARTS_PER_HOUR:
            raise HTTPException(429, "The demo has reached its hourly sign-in limit. Try again later.")
        cursor.execute("""
            insert into public.workspace_demo_starts (company_id) values (%s) returning number
        """, (company_id,))
        return company_id, cursor.fetchone()[0]


@contextmanager
def provision_demo_guest():
    company_id, number = _reserve_demo_number()
    email = f"guest-{uuid4().hex}{DEMO_GUEST_DOMAIN}"
    password = "Aa1!" + token_urlsafe(32)
    reply = auth_request("POST", "admin/users", admin=True, data={
        "email": email,
        "password": password,
        "email_confirm": True,
        "app_metadata": {"dash_demo_number": number},
    })
    if reply.status_code == 429:
        raise HTTPException(429, "Demo sign-in is busy. Try again shortly.")
    if reply.status_code not in (200, 201):
        raise HTTPException(503, "Could not create a demo guest. Try again shortly.")
    try:
        user_id = UUID(reply.json()["id"])
    except (KeyError, TypeError, ValueError) as exc:
        raise HTTPException(503, "Could not verify the new demo account.") from exc

    try:
        reply = auth_request("POST", "token", params={"grant_type": "password"},
                             data={"email": email, "password": password})
        if reply.status_code == 429:
            raise HTTPException(429, "Demo sign-in is busy. Try again shortly.")
        if reply.status_code != 200:
            raise HTTPException(503, "Could not sign in to the demo. Try again shortly.")
        with workspace_connection() as connection, connection.cursor() as cursor:
            cursor.execute("""
                insert into public.workspace_memberships (company_id, user_id, role)
                values (%s, %s, 'executive')
            """, (company_id, user_id))
        yield reply, user_id
    except Exception:
        # A guest that never received a session should not appear in Management access.
        try:
            cleanup = auth_request("DELETE", f"admin/users/{user_id}", admin=True)
            if cleanup.status_code not in (200, 204, 404):
                logger.warning("Could not remove an unused demo account (HTTP %s)", cleanup.status_code)
        except HTTPException:
            logger.warning("Could not remove an unused demo account")
        raise
