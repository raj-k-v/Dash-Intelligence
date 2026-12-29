from base64 import urlsafe_b64encode
import json
from dataclasses import replace
from hashlib import sha256
from http.cookies import SimpleCookie
from unittest import IsolatedAsyncioTestCase, TestCase
from unittest.mock import MagicMock, Mock, patch
from uuid import uuid4

from fastapi import HTTPException

from app.api.access import require_member, member_for_token
from app.api.routes.conversations import Message, get_conversation
from app.main import app
from test_conversation_cors import request
from test_conversations import FakeConnection, FakeCursor, MEMBER

ORIGIN = "http://localhost:5173"
MASTER = replace(MEMBER, role="master_admin")


class ManagementBoundaryTests(IsolatedAsyncioTestCase):
    async def test_protected_routes_reject_anonymous_requests(self):
        for method, path, body in (
            ("GET", "/auth/session", None),
            ("GET", "/conversations", None),
            ("GET", "/demo/analytics", None),
            ("POST", "/demo/chat", {"question": "How many orders?"}),
            ("GET", "/management/audit", None),
        ):
            with self.subTest(path=path):
                status, _, _ = await request(method, "/api/v1" + path, origin=ORIGIN, body=body)
                self.assertEqual(status, 401)

    async def test_executive_cannot_use_any_management_endpoint(self):
        with patch.dict(app.dependency_overrides, {require_member: lambda: MEMBER}):
            for method, path, body in (
                ("GET", "/members", None),
                ("POST", "/members", {"email": "someone@example.com"}),
                ("PATCH", f"/members/{uuid4()}", {"enabled": False}),
                ("GET", "/conversations", None),
                ("GET", f"/conversations/{uuid4()}", None),
                ("GET", "/audit", None),
            ):
                status, _, _ = await request(method, "/api/v1/management" + path, origin=ORIGIN, body=body)
                self.assertEqual(status, 403)

    async def test_master_can_read_audit_only_within_workspace(self):
        cursor = MagicMock()
        cursor.fetchall.return_value = [{"id": 1, "action": "chat.answered"}]
        with patch.dict(app.dependency_overrides, {require_member: lambda: MASTER}), \
             patch("app.api.routes.management.workspace_connection", return_value=FakeConnection(cursor)):
            cursor.__enter__.return_value = cursor
            status, _, data = await request("GET", "/api/v1/management/audit", origin=ORIGIN)
        self.assertEqual(status, 200)
        self.assertEqual(json.loads(data)["items"], [{"id": 1, "action": "chat.answered"}])
        self.assertIn("where company_id = %s", cursor.execute.call_args.args[0])
        self.assertEqual(cursor.execute.call_args.args[1][0], MASTER.company_id)

    async def test_master_can_filter_company_history_to_one_owner(self):
        cursor = MagicMock()
        cursor.__enter__.return_value = cursor
        owner_id = uuid4()
        cursor.fetchall.return_value = [{"owner_id": owner_id, "email": "staff@example.com",
                                         "display_name": "Alex Rivera"}]
        with patch.dict(app.dependency_overrides, {require_member: lambda: MASTER}), \
             patch("app.api.routes.management.workspace_connection", return_value=FakeConnection(cursor)):
            status, _, data = await request("GET", f"/api/v1/management/conversations?owner_id={owner_id}", origin=ORIGIN)
        self.assertEqual(status, 200)
        self.assertEqual(json.loads(data)["items"][0]["display_name"], "Alex Rivera")
        query, parameters = cursor.execute.call_args_list[0].args
        self.assertIn("c.company_id = %s", query)
        self.assertIn("c.owner_id = %s", query)
        self.assertEqual(parameters[:3], (MASTER.company_id, owner_id, owner_id))
        self.assertEqual(cursor.execute.call_args_list[1].args[1][-2:], ("review.history", owner_id))

    async def test_master_cannot_review_a_conversation_outside_the_company(self):
        cursor = MagicMock()
        cursor.__enter__.return_value = cursor
        cursor.fetchone.return_value = None
        conversation_id = uuid4()
        with patch.dict(app.dependency_overrides, {require_member: lambda: MASTER}), \
             patch("app.api.routes.management.workspace_connection", return_value=FakeConnection(cursor)):
            status, _, _ = await request("GET", f"/api/v1/management/conversations/{conversation_id}", origin=ORIGIN)
        self.assertEqual(status, 404)
        query, parameters = cursor.execute.call_args.args
        self.assertIn("c.company_id = %s", query)
        self.assertEqual(parameters, (conversation_id, MASTER.company_id))
        cursor.execute.assert_called_once()

    async def test_revoke_is_workspace_scoped_and_audited(self):
        cursor = MagicMock()
        cursor.__enter__.return_value = cursor
        cursor.fetchone.return_value = ("executive", True)
        user_id = uuid4()
        with patch.dict(app.dependency_overrides, {require_member: lambda: MASTER}), \
             patch("app.api.routes.management.workspace_connection", return_value=FakeConnection(cursor)):
            status, _, _ = await request("PATCH", f"/api/v1/management/members/{user_id}", origin=ORIGIN,
                                         body={"enabled": False})
        self.assertEqual(status, 200)
        self.assertEqual(cursor.execute.call_args_list[1].args[1], (False, MASTER.company_id, user_id))
        self.assertEqual(cursor.execute.call_args_list[2].args[1][-2:], ("access.revoked", user_id))

    async def test_master_can_provision_and_grant_access_to_a_new_email(self):
        cursor = MagicMock()
        cursor.__enter__.return_value = cursor
        user_id = uuid4()
        cursor.fetchone.return_value = (user_id,)
        email = "new-executive@example.com"
        with patch.dict(app.dependency_overrides, {require_member: lambda: MASTER}), \
             patch("app.api.routes.management._find_auth_user", side_effect=[None, (user_id, FakeCursor().updated_at)]), \
             patch("app.api.routes.management.auth_request", return_value=Mock(status_code=200)) as provider, \
             patch("app.api.routes.management.workspace_connection", return_value=FakeConnection(cursor)):
            status, _, data = await request("POST", "/api/v1/management/members", origin=ORIGIN,
                                            body={"email": email})
        self.assertEqual(status, 201)
        self.assertEqual(json.loads(data)["role"], "executive")
        provider.assert_called_once_with("POST", "admin/users", admin=True,
                                         data={"email": email, "email_confirm": True})
        self.assertEqual(cursor.execute.call_args_list[0].args[1], (MASTER.company_id, user_id))
        self.assertEqual(cursor.execute.call_args_list[1].args[1][-2:], ("access.granted", user_id))

    async def test_master_cannot_be_revoked_in_app(self):
        cursor = MagicMock()
        cursor.__enter__.return_value = cursor
        cursor.fetchone.return_value = ("master_admin", True)
        with patch.dict(app.dependency_overrides, {require_member: lambda: MASTER}), \
             patch("app.api.routes.management.workspace_connection", return_value=FakeConnection(cursor)):
            status, _, _ = await request("PATCH", f"/api/v1/management/members/{MASTER.user_id}", origin=ORIGIN,
                                         body={"enabled": False})
        self.assertEqual(status, 409)
        cursor.execute.assert_called_once()

    async def test_chat_uses_server_history_and_current_member(self):
        stored = Message(id=uuid4(), role="user", content="Stored question", sources=[],
                         created_at=FakeCursor().updated_at)
        conversation_id = uuid4()
        with patch.dict(app.dependency_overrides, {require_member: lambda: MEMBER}), \
             patch("app.api.routes.demo_chat.prepare_turn", return_value=[stored]) as prepare, \
             patch("app.api.routes.demo_chat.answer_demo_question", return_value=("Answer", [])) as answer, \
             patch("app.api.routes.demo_chat.save_turn", return_value={"id": conversation_id}) as save:
            status, _, _ = await request("POST", "/api/v1/demo/chat", origin=ORIGIN, body={
                "question": "Follow-up", "conversation_id": str(conversation_id), "history": [{"content": "Browser input"}],
            })
        self.assertEqual(status, 200)
        prepare.assert_called_once_with(MEMBER, conversation_id)
        answer.assert_called_once_with("Follow-up", [{"role": "user", "content": "Stored question"}],
                                       company_id=MEMBER.company_id, workspace_role="executive")
        self.assertEqual(save.call_args.args[:6], (MEMBER, conversation_id, [stored], "Follow-up", "Answer", []))

    async def test_cross_origin_writes_are_rejected(self):
        status, _, _ = await request("POST", "/api/v1/auth/logout", origin="https://example.com")
        self.assertEqual(status, 403)

    async def test_sign_in_email_uses_browser_bound_pkce_and_never_enables_signup(self):
        cursor = MagicMock()
        cursor.__enter__.return_value = cursor
        cursor.fetchone.return_value = (1,)
        with patch("app.api.routes.auth.auth_request", return_value=Mock(status_code=200)) as auth, \
             patch("app.api.routes.auth.workspace_connection", return_value=FakeConnection(cursor)):
            status, headers, _ = await request("POST", "/api/v1/auth/otp", origin=ORIGIN,
                                               body={"email": "Person@example.com"})
        self.assertEqual(status, 204)
        verifier = SimpleCookie(headers["set-cookie"])["dash_signin_verifier"]
        self.assertTrue(verifier["httponly"])
        self.assertEqual(verifier["samesite"], "lax")
        expected_challenge = urlsafe_b64encode(sha256(verifier.value.encode()).digest()).rstrip(b"=").decode()
        auth.assert_called_once_with(
            "POST", "otp", params={"redirect_to": ORIGIN + "/api/v1/auth/callback"},
            data={"email": "person@example.com", "create_user": False, "code_challenge": expected_challenge,
                  "code_challenge_method": "s256"},
        )

    async def test_sign_in_link_completes_with_original_browser_cookie(self):
        provider = Mock(status_code=200)
        provider.json.return_value = {"access_token": "fake-provider-token", "expires_in": 3600}
        verifier = "x" * 64
        with patch("app.api.routes.auth.auth_request", return_value=provider) as exchange, \
             patch("app.api.routes.auth.member_for_token", return_value=MEMBER) as verify_member, \
             patch("app.api.routes.auth.workspace_connection", return_value=FakeConnection(FakeCursor())):
            status, headers, _ = await request("GET", "/api/v1/auth/callback?code=auth-code", origin=ORIGIN,
                                               cookie="dash_signin_verifier=" + verifier)
        self.assertEqual(status, 303)
        self.assertEqual(headers["location"], "/")
        self.assertEqual(headers["referrer-policy"], "no-referrer")
        cookies = SimpleCookie(headers["set-cookie"])
        self.assertEqual(cookies["dash_session"].value, "fake-provider-token")
        self.assertTrue(cookies["dash_session"]["httponly"])
        self.assertEqual(cookies["dash_signin_verifier"]["max-age"], "0")
        exchange.assert_called_once_with("POST", "token", params={"grant_type": "pkce"},
                                         data={"auth_code": "auth-code", "code_verifier": verifier})
        verify_member.assert_called_once_with("fake-provider-token")

    async def test_sign_in_link_from_another_browser_does_not_exchange_code(self):
        with patch("app.api.routes.auth.auth_request") as exchange:
            status, headers, _ = await request("GET", "/api/v1/auth/callback?code=auth-code", origin=ORIGIN)
        self.assertEqual(status, 303)
        self.assertEqual(headers["location"], "/?signin=expired")
        self.assertNotIn("dash_session=", headers["set-cookie"])
        exchange.assert_not_called()

    async def test_sign_in_link_does_not_start_session_for_revoked_member(self):
        provider = Mock(status_code=200)
        provider.json.return_value = {"access_token": "fake-provider-token", "expires_in": 3600}
        with patch("app.api.routes.auth.auth_request", return_value=provider), \
             patch("app.api.routes.auth.member_for_token", side_effect=HTTPException(403)):
            status, headers, _ = await request("GET", "/api/v1/auth/callback?code=auth-code", origin=ORIGIN,
                                               cookie="dash_signin_verifier=" + "x" * 64)
        self.assertEqual(status, 303)
        self.assertEqual(headers["location"], "/?signin=denied")
        self.assertNotIn("dash_session=", headers["set-cookie"])

    async def test_otp_does_not_send_mail_to_an_uninvited_address(self):
        with patch("app.api.routes.auth.auth_request") as auth, \
             patch("app.api.routes.auth.workspace_connection", return_value=FakeConnection(FakeCursor())):
            status, _, _ = await request("POST", "/api/v1/auth/otp", origin=ORIGIN, body={"email": "stranger@example.com"})
        self.assertEqual(status, 204)
        auth.assert_not_called()

    async def test_email_cooldown_keeps_previous_link_and_reports_the_wait(self):
        cursor = MagicMock()
        cursor.__enter__.return_value = cursor
        cursor.fetchone.return_value = (1,)
        response = Mock(status_code=429, headers={})
        response.json.return_value = {"msg": "For security purposes, you can only request this after 18 seconds."}
        with patch("app.api.routes.auth.auth_request", return_value=response), \
             patch("app.api.routes.auth.workspace_connection", return_value=FakeConnection(cursor)):
            status, headers, _ = await request("POST", "/api/v1/auth/otp", origin=ORIGIN, body={"email": MEMBER.email})
        self.assertEqual(status, 429)
        self.assertEqual(headers["retry-after"], "19")
        self.assertNotIn("set-cookie", headers)

    async def test_workspace_email_limit_without_retry_time_has_no_countdown_hint(self):
        cursor = MagicMock()
        cursor.__enter__.return_value = cursor
        cursor.fetchone.return_value = (1,)
        response = Mock(status_code=429, headers={})
        response.json.return_value = {"message": "email rate limit exceeded"}
        with patch("app.api.routes.auth.auth_request", return_value=response), \
             patch("app.api.routes.auth.workspace_connection", return_value=FakeConnection(cursor)):
            status, headers, data = await request("POST", "/api/v1/auth/otp", origin=ORIGIN, body={"email": MEMBER.email})
        self.assertEqual(status, 429)
        self.assertNotIn("retry-after", headers)
        self.assertIn("workspace has reached", json.loads(data)["detail"])

    async def test_email_delivery_failure_identifies_provider_settings(self):
        cursor = MagicMock()
        cursor.__enter__.return_value = cursor
        cursor.fetchone.return_value = (1,)
        response = Mock(status_code=500, headers={"sb-request-id": "test-request"})
        response.json.return_value = {"msg": "Error sending magic link email"}
        with patch("app.api.routes.auth.auth_request", return_value=response), \
             patch("app.api.routes.auth.workspace_connection", return_value=FakeConnection(cursor)), \
             self.assertLogs("app.api.routes.auth", level="WARNING") as logs:
            status, headers, data = await request("POST", "/api/v1/auth/otp", origin=ORIGIN, body={"email": MEMBER.email})
        self.assertEqual(status, 503)
        self.assertIn("check the email provider settings", json.loads(data)["detail"])
        self.assertNotIn("set-cookie", headers)
        self.assertIn("HTTP 500, request ID test-request", logs.output[0])
        self.assertNotIn(MEMBER.email, logs.output[0])

    async def test_verify_sets_http_only_cookie_for_active_members(self):
        auth = Mock(status_code=200)
        auth.json.return_value = {"access_token": "fake-provider-token", "expires_in": 3600}
        with patch("app.api.routes.auth.auth_request", return_value=auth), \
             patch("app.api.routes.auth.member_for_token", return_value=MEMBER), \
             patch("app.api.routes.auth.workspace_connection", return_value=FakeConnection(FakeCursor())):
            status, headers, data = await request("POST", "/api/v1/auth/verify", origin=ORIGIN,
                                                  body={"email": MEMBER.email, "code": "123456"})
        self.assertEqual(status, 200)
        self.assertIn("HttpOnly", headers["set-cookie"])
        self.assertIn("SameSite=strict", headers["set-cookie"])
        self.assertNotIn("fake-provider-token", data.decode())

    async def test_logout_clears_the_session_cookie(self):
        status, headers, _ = await request("POST", "/api/v1/auth/logout", origin=ORIGIN)
        self.assertEqual(status, 204)
        self.assertIn("Max-Age=0", headers["set-cookie"])


class OwnershipTests(TestCase):
    def test_other_user_and_other_company_cannot_read_known_conversation_id(self):
        cursor = FakeCursor()
        with patch("app.api.routes.conversations._connection", return_value=FakeConnection(cursor)):
            for member in (replace(MEMBER, user_id=uuid4()), replace(MEMBER, company_id=uuid4())):
                with self.assertRaises(HTTPException) as denied:
                    get_conversation(cursor.conversation_id, member)
                self.assertEqual(denied.exception.status_code, 404)

    def test_revoked_membership_blocks_even_an_otherwise_valid_token(self):
        response = Mock(status_code=200)
        response.json.return_value = {"id": str(MEMBER.user_id), "email": MEMBER.email,
                                      "email_confirmed_at": "2025-01-01", "user_metadata": {"role": "master_admin"}}
        cursor = MagicMock()
        cursor.fetchone.return_value = None
        cursor.__enter__.return_value = cursor
        with patch("app.api.access.auth_request", return_value=response), \
             patch("app.api.access.workspace_connection", return_value=FakeConnection(cursor)):
            with self.assertRaises(HTTPException) as denied:
                member_for_token("still-valid-token")
        self.assertEqual(denied.exception.status_code, 403)
        self.assertIn("m.enabled", cursor.execute.call_args.args[0])
