"""Email sign-in via Supabase links or numeric codes."""
from base64 import urlsafe_b64encode
from hashlib import sha256
import logging
import re
from secrets import token_urlsafe
from uuid import UUID

from fastapi import APIRouter, HTTPException, Request, Response
from fastapi.responses import RedirectResponse
from pydantic import BaseModel, Field, field_validator

from app.api.access import DEMO_COMPANY_SLUG, DEMO_GUEST_DOMAIN, SESSION_COOKIE, CurrentMember, audit, auth_request, member_for_token, workspace_connection
from app.api.demo_guests import provision_demo_guest
from app.core.config import get_settings

router = APIRouter(prefix="/auth", tags=["authentication"])
logger = logging.getLogger(__name__)
CALLBACK_PATH = "/api/v1/auth/callback"
VERIFIER_COOKIE = "dash_signin_verifier"
VERIFIER_PATH = "/api/v1/auth"


def _email_rate_limit(reply) -> HTTPException:
    supplied_wait = reply.headers.get("Retry-After", "").strip()
    try:
        error = reply.json()
        message = error.get("message") or error.get("msg") or ""
    except (ValueError, AttributeError):
        message = ""
    cooldown = re.fullmatch(r"For security purposes, you can only request this after (\d{1,5}) seconds?\.?",
                            str(message).strip(), flags=re.IGNORECASE)
    wait = int(supplied_wait) if re.fullmatch(r"[0-9]{1,5}", supplied_wait) else None
    if wait is None and cooldown:
        # Supabase rounds the remaining interval down to whole seconds.
        wait = int(cooldown[1]) + 1
    headers = {"Retry-After": str(wait)} if wait is not None and 0 < wait <= 86400 else None

    if str(message).strip().rstrip(".").lower() == "email rate limit exceeded":
        detail = "This workspace has reached its sign-in email limit. Try your latest unused link or request a new email later."
    elif headers:
        detail = "Please wait before requesting another sign-in email."
    else:
        detail = "Too many sign-in requests. Try your latest unused link or wait before trying again."
    return HTTPException(429, detail, headers=headers)


class EmailAddress(BaseModel):
    email: str = Field(max_length=254, pattern=r"^[^\s@]+@[^\s@]+\.[^\s@]+$")

    @field_validator("email", mode="before")
    @classmethod
    def normalize_email(cls, value):
        return value.strip().lower() if isinstance(value, str) else value


class VerifyCode(EmailAddress):
    code: str = Field(pattern=r"^[0-9]{6,10}$")


@router.post("/otp", status_code=204)
def send_code(payload: EmailAddress, request: Request, response: Response) -> None:
    settings = get_settings()
    origins = settings.allowed_frontend_origins()
    origin = request.headers.get("origin")
    if origin is None and origins:
        origin = origins[0]
    if origin not in origins:
        raise HTTPException(403, "Open Dash from a configured workspace URL to sign in.")
    if payload.email.endswith(DEMO_GUEST_DOMAIN):
        return

    # Supabase keeps the challenge. Only the browser that requested the link holds the verifier.
    verifier = token_urlsafe(48)
    challenge = urlsafe_b64encode(sha256(verifier.encode("ascii")).digest()).rstrip(b"=").decode("ascii")
    response.set_cookie(VERIFIER_COOKIE, verifier, max_age=3600, path=VERIFIER_PATH,
                        httponly=True, secure=settings.environment != "development", samesite="lax")

    with workspace_connection() as connection, connection.cursor() as cursor:
        cursor.execute("""
            select 1 from public.workspace_memberships m
            join public.companies c on c.id = m.company_id
            join auth.users u on u.id = m.user_id
            where lower(u.email) = %s and c.slug = %s and m.enabled
              and u.email_confirmed_at is not null limit 1
        """, (payload.email, DEMO_COMPANY_SLUG))
        if cursor.fetchone() is None:
            return
    reply = auth_request(
        "POST", "otp",
        params={"redirect_to": f"{origin}{CALLBACK_PATH}"},
        data={"email": payload.email, "create_user": False, "code_challenge": challenge,
              "code_challenge_method": "s256"},
    )
    if reply.status_code == 429:
        raise _email_rate_limit(reply)
    if reply.status_code in (200, 204):
        return
    try:
        failure = reply.json()
        error_code = failure.get("error_code") or failure.get("code")
        message = str(failure.get("message") or failure.get("msg") or "").strip().lower()
    except (ValueError, AttributeError):
        error_code, message = None, ""
    if error_code == "email_address_not_authorized":
        raise HTTPException(503, "Supabase's email service could not send to this address. Contact your administrator.")
    if reply.status_code in (400, 403, 422):
        return

    request_id = reply.headers.get("sb-request-id", "")
    if not re.fullmatch(r"[A-Za-z0-9_-]{1,64}", request_id):
        request_id = "unavailable"
    logger.warning("Supabase rejected the sign-in email request (HTTP %s, request ID %s)",
                   reply.status_code, request_id)
    if message.rstrip(".") in {"error sending magic link email", "error sending confirmation email"}:
        raise HTTPException(503, "Supabase could not send the sign-in email. Ask your administrator to check the email provider settings.")
    raise HTTPException(503, "Supabase could not process the sign-in email request. Try again shortly.")


@router.post("/verify")
def verify_code(payload: VerifyCode, response: Response) -> dict:
    reply = auth_request("POST", "verify", data={"email": payload.email, "token": payload.code, "type": "email"})
    if reply.status_code == 429:
        raise HTTPException(429, "Too many attempts. Wait before trying again.")
    if reply.status_code in (400, 401, 403, 422):
        raise HTTPException(401, "That code is invalid or expired. Request a new code.")
    if reply.status_code != 200:
        raise HTTPException(503, "Could not verify the sign-in code.")
    member = _start_session(reply, response)
    _clear_verifier(response)
    return session_details(member)


@router.get("/demo")
def demo_availability() -> dict:
    return {"enabled": get_settings().demo_guest_access_enabled}


@router.post("/demo")
def open_demo(request: Request, response: Response) -> dict:
    settings = get_settings()
    if not settings.demo_guest_access_enabled:
        raise HTTPException(404, "Demo access is unavailable.")
    if request.headers.get("origin") not in settings.allowed_frontend_origins():
        raise HTTPException(403, "Open Dash from a configured workspace URL to try the demo.")
    token = request.cookies.get(SESSION_COOKIE)
    if token:
        try:
            member = member_for_token(token)
        except HTTPException as exc:
            if exc.status_code not in (401, 403):
                raise
        else:
            if member.demo_name:
                return session_details(member)
            raise HTTPException(409, "Sign out of your work account before opening the demo.")
    with provision_demo_guest() as (reply, user_id):
        member = _start_session(reply, response, demo_user_id=user_id)
    _clear_verifier(response)
    return session_details(member)


def _start_session(reply, response: Response, *, demo_user_id: UUID | None = None):
    try:
        session = reply.json()
        token = session["access_token"]
        max_age = int(session["expires_in"])
    except (KeyError, ValueError, TypeError) as exc:
        raise HTTPException(503, "Supabase did not return a usable session.") from exc
    if not isinstance(token, str) or not token or max_age <= 0:
        raise HTTPException(503, "Supabase did not return a usable session.")
    member = member_for_token(token)
    if demo_user_id is not None and (member.user_id != demo_user_id or not member.demo_name):
        raise HTTPException(503, "Could not verify the demo executive session.")
    with workspace_connection() as connection, connection.cursor() as cursor:
        audit(cursor, member, "auth.signed_in")
    response.set_cookie(SESSION_COOKIE, token, max_age=max_age, path="/api/v1",
                        httponly=True, secure=get_settings().environment != "development", samesite="strict")
    return member


def _clear_verifier(response: Response) -> None:
    response.delete_cookie(VERIFIER_COOKIE, path=VERIFIER_PATH, httponly=True,
                           secure=get_settings().environment != "development", samesite="lax")


@router.get("/callback", include_in_schema=False)
def finish_email_link(request: Request, code: str | None = None) -> RedirectResponse:
    response = RedirectResponse("/", status_code=303, headers={"Referrer-Policy": "no-referrer"})
    verifier = request.cookies.get(VERIFIER_COOKIE, "")
    _clear_verifier(response)
    if not code or len(code) > 256 or not re.fullmatch(r"[A-Za-z0-9_-]{43,128}", verifier):
        response.headers["Location"] = "/?signin=expired"
        return response
    try:
        reply = auth_request("POST", "token", params={"grant_type": "pkce"},
                             data={"auth_code": code, "code_verifier": verifier})
        if reply.status_code != 200:
            response.headers["Location"] = "/?signin=unavailable" if reply.status_code >= 500 else "/?signin=expired"
            return response
        _start_session(reply, response)
    except HTTPException as exc:
        response.headers["Location"] = "/?signin=denied" if exc.status_code == 403 else "/?signin=unavailable"
    return response


@router.get("/session")
def session_details(member: CurrentMember) -> dict:
    if member.demo_name:
        return {"id": member.user_id, "display_name": member.demo_name, "company": member.company_name,
                "role": member.role, "is_demo": True}
    return {"id": member.user_id, "email": member.email, "company": member.company_name, "role": member.role}


@router.post("/logout", status_code=204)
def sign_out(response: Response) -> None:
    _clear_verifier(response)
    response.delete_cookie(SESSION_COOKIE, path="/api/v1", httponly=True,
                           secure=get_settings().environment != "development", samesite="strict")
