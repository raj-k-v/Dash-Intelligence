from dataclasses import replace
import json
from unittest import IsolatedAsyncioTestCase, TestCase
from unittest.mock import MagicMock, Mock, patch
from uuid import uuid4

from fastapi import HTTPException

from app.api.access import member_for_token, require_member
from app.api.demo_guests import DEMO_QUESTIONS_PER_GUEST, DEMO_STARTS_PER_HOUR, provision_demo_guest
from app.api.routes.conversations import prepare_turn
from app.core.config import Settings
from app.main import app
from test_conversation_cors import request
from test_conversations import FakeConnection, FakeCursor, MEMBER

ORIGIN = "http://localhost:5173"
GUEST = replace(MEMBER, user_id=uuid4(), email="guest-one@dash-demo.invalid", demo_name="Demo Master 1")
MASTER = replace(MEMBER, role="master_admin")
DEMO_SETTINGS = Settings(_env_file=None, demo_guest_access_enabled=True, environment="development")


class DemoGuestRouteTests(IsolatedAsyncioTestCase):
    async def test_open_demo_issues_an_executive_cookie_and_reuses_the_session(self):
        cursor = MagicMock()
        cursor.__enter__.return_value = cursor
        session = Mock()
        session.json.return_value = {"access_token": "guest-session-token", "expires_in": 3600}
        with (
            patch("app.api.routes.auth.get_settings", return_value=DEMO_SETTINGS),
            patch("app.api.routes.auth.member_for_token", return_value=GUEST),
            patch("app.api.routes.auth.provision_demo_guest") as provision,
            patch("app.api.routes.auth.workspace_connection", return_value=FakeConnection(cursor)),
        ):
            provision.return_value.__enter__.return_value = (session, GUEST.user_id)
            status, headers, body = await request("POST", "/api/v1/auth/demo", origin=ORIGIN)
            self.assertEqual(status, 200)
            self.assertIn("dash_session=guest-session-token", headers["set-cookie"])
            self.assertIn("HttpOnly", headers["set-cookie"])
            self.assertEqual(json.loads(body), {
                "id": str(GUEST.user_id), "display_name": "Demo Master 1", "company": GUEST.company_name,
                "role": "executive", "is_demo": True,
            })
            self.assertNotIn("guest-session-token", body.decode())
            self.assertEqual(cursor.execute.call_args.args[1][2], "Demo Master 1")
            status, _, body = await request("POST", "/api/v1/auth/demo", origin=ORIGIN,
                                            cookie="dash_session=guest-session-token")
            self.assertEqual(status, 200)
            self.assertEqual(json.loads(body)["id"], str(GUEST.user_id))
            provision.assert_called_once()

    async def test_demo_is_opt_in_and_cannot_replace_a_master_session(self):
        with patch("app.api.routes.auth.get_settings", return_value=Settings(_env_file=None, demo_guest_access_enabled=False)), \
             patch("app.api.routes.auth.provision_demo_guest") as provision:
            status, _, body = await request("GET", "/api/v1/auth/demo", origin=ORIGIN)
            self.assertEqual((status, json.loads(body)), (200, {"enabled": False}))
            status, _, _ = await request("POST", "/api/v1/auth/demo", origin=ORIGIN)
            self.assertEqual(status, 404)
            provision.assert_not_called()
        with patch("app.api.routes.auth.get_settings", return_value=DEMO_SETTINGS), \
             patch("app.api.routes.auth.member_for_token", return_value=MASTER), \
             patch("app.api.routes.auth.provision_demo_guest") as provision:
            status, headers, _ = await request("POST", "/api/v1/auth/demo", origin=ORIGIN,
                                               cookie="dash_session=master-token")
            self.assertEqual(status, 409)
            self.assertNotIn("set-cookie", headers)
            provision.assert_not_called()

    async def test_guest_cannot_open_another_chat_or_review_company_history(self):
        cursor = FakeCursor()
        with patch.dict(app.dependency_overrides, {require_member: lambda: GUEST}), \
             patch("app.api.routes.conversations._connection", return_value=FakeConnection(cursor)):
            status, _, _ = await request("GET", f"/api/v1/conversations/{cursor.conversation_id}", origin=ORIGIN)
            self.assertEqual(status, 404)
            status, _, _ = await request("GET", "/api/v1/management/conversations", origin=ORIGIN)
            self.assertEqual(status, 403)


class DemoGuestProvisioningTests(TestCase):
    def test_new_guests_receive_numbered_distinct_accounts_and_executive_memberships(self):
        cursor = MagicMock()
        cursor.__enter__.return_value = cursor
        cursor.fetchone.side_effect = [(GUEST.company_id,), (0,), (1,), (GUEST.company_id,), (1,), (2,)]
        second_id = uuid4()
        created_users = [Mock(status_code=201), Mock(status_code=201)]
        for reply, user_id in zip(created_users, (GUEST.user_id, second_id)):
            reply.json.return_value = {"id": str(user_id)}
        session = Mock(status_code=200)
        with patch("app.api.demo_guests.workspace_connection", return_value=FakeConnection(cursor)), \
             patch("app.api.demo_guests.auth_request", side_effect=[created_users[0], session, created_users[1], session]) as auth:
            for expected_id in (GUEST.user_id, second_id):
                with provision_demo_guest() as (_, user_id):
                    self.assertEqual(user_id, expected_id)
        first, second = (auth.call_args_list[index].kwargs["data"] for index in (0, 2))
        self.assertEqual([item["app_metadata"]["dash_demo_number"] for item in (first, second)], [1, 2])
        self.assertNotEqual(first["email"], second["email"])
        self.assertNotEqual(first["password"], second["password"])
        grants = [call.args for call in cursor.execute.call_args_list if "insert into public.workspace_memberships" in call.args[0]]
        self.assertEqual([parameters for _, parameters in grants], [(GUEST.company_id, GUEST.user_id), (GUEST.company_id, second_id)])
        self.assertTrue(all("'executive'" in query for query, _ in grants))

    def test_guest_limit_blocks_new_provisioning_before_calling_supabase(self):
        cursor = MagicMock()
        cursor.__enter__.return_value = cursor
        cursor.fetchone.side_effect = [(GUEST.company_id,), (DEMO_STARTS_PER_HOUR,)]
        with patch("app.api.demo_guests.workspace_connection", return_value=FakeConnection(cursor)), \
             patch("app.api.demo_guests.auth_request") as auth:
            with self.assertRaises(HTTPException) as denied, provision_demo_guest():
                self.fail("Provisioned over the demo limit")
        self.assertEqual(denied.exception.status_code, 429)
        auth.assert_not_called()

    def test_guest_question_limit_rejects_before_recording_another_request(self):
        cursor = MagicMock()
        cursor.__enter__.return_value = cursor
        cursor.fetchone.side_effect = [(1,), (DEMO_QUESTIONS_PER_GUEST,)]
        with patch("app.api.routes.conversations._connection", return_value=FakeConnection(cursor)):
            with self.assertRaises(HTTPException) as denied:
                prepare_turn(GUEST, None)
        self.assertEqual(denied.exception.status_code, 429)
        self.assertEqual(cursor.execute.call_count, 2)

    def test_demo_labels_use_verified_metadata_and_cannot_turn_a_guest_into_master(self):
        response = Mock(status_code=200)
        response.json.return_value = {
            "id": str(GUEST.user_id), "email": GUEST.email, "email_confirmed_at": "2025-01-01",
            "app_metadata": {"dash_demo_number": 1}, "user_metadata": {"display_name": "Different name"},
        }
        cursor = MagicMock()
        cursor.__enter__.return_value = cursor
        cursor.fetchone.side_effect = [(GUEST.company_id, GUEST.company_name, "executive"), (GUEST.company_id, GUEST.company_name, "master_admin")]
        with patch("app.api.access.get_settings", return_value=DEMO_SETTINGS), \
             patch("app.api.access.auth_request", return_value=response), \
             patch("app.api.access.workspace_connection", return_value=FakeConnection(cursor)):
            self.assertEqual(member_for_token("guest-session-token"), GUEST)
            with self.assertRaises(HTTPException) as denied:
                member_for_token("guest-session-token")
        self.assertEqual(denied.exception.status_code, 403)
