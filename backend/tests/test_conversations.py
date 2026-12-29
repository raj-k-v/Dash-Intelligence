from datetime import datetime, timezone
from unittest import TestCase
from unittest.mock import patch
from uuid import uuid4

from fastapi import HTTPException

from app.api.access import Member

from app.api.routes.conversations import (
    _normalize_generated_title,
    delete_conversation,
    fallback_title,
    get_conversation,
    update_conversation,
    UpdateConversation,
)


MEMBER = Member(uuid4(), "executive@example.com", uuid4(), "Nexora Technologies", "executive")


class FakeCursor:
    def __init__(self):
        self.conversation_id = uuid4()
        self.title = "Employee leave policy"
        self.pinned = False
        self.title_renamed = False
        self.exists = True
        self.updated_at = datetime.now(timezone.utc)
        self.rows = []
        self.rowcount = 0

    def execute(self, query, params=()):
        query = query.strip()
        if query.startswith("select id, title, is_pinned, updated_at"):
            self.rows = [(self.conversation_id, self.title, self.pinned, self.updated_at)] if self.exists and params[:3] == (self.conversation_id, MEMBER.company_id, MEMBER.user_id) else []
        elif query.startswith("select id, role, content, sources, created_at"):
            self.rows = [(uuid4(), "user", "How much leave?", [], self.updated_at), (uuid4(), "assistant", "Twenty days.", [], self.updated_at)]
        elif query.startswith("update public.conversations"):
            title, renamed, pinned, *scope = params
            if not self.exists or tuple(scope) != (self.conversation_id, MEMBER.company_id, MEMBER.user_id):
                self.rows = []
                return
            if title is not None:
                self.title = title
            if renamed is not None:
                self.title_renamed = True
            if pinned is not None:
                self.pinned = pinned
            self.updated_at = datetime.now(timezone.utc)
            self.rows = [(self.conversation_id, self.title, self.pinned, self.updated_at)]
        elif query.startswith("delete from public.conversations"):
            self.rowcount = 1 if self.exists and params[:3] == (self.conversation_id, MEMBER.company_id, MEMBER.user_id) else 0
            if self.rowcount:
                self.exists = False

    def fetchone(self):
        return self.rows.pop(0) if self.rows else None

    def fetchall(self):
        rows, self.rows = self.rows, []
        return rows

    def __enter__(self): return self
    def __exit__(self, *_args): return False


class FakeConnection:
    def __init__(self, cursor): self.fake_cursor = cursor
    def cursor(self, **_options): return self.fake_cursor
    def commit(self): pass
    def __enter__(self): return self
    def __exit__(self, *_args): return False


class ConversationRouteTests(TestCase):
    def setUp(self):
        self.cursor = FakeCursor()
        self.connection = FakeConnection(self.cursor)
        self.patch_connection = patch("app.api.routes.conversations._connection", return_value=self.connection)
        self.patch_connection.start()
        self.addCleanup(self.patch_connection.stop)

    def test_open_returns_the_selected_threads_messages(self):
        thread = get_conversation(self.cursor.conversation_id, MEMBER)
        self.assertEqual(thread.id, self.cursor.conversation_id)
        self.assertEqual([message.content for message in thread.messages], ["How much leave?", "Twenty days."])

    def test_rename_persists_the_title(self):
        thread = update_conversation(self.cursor.conversation_id, UpdateConversation(title="  Updated leave policy  "), MEMBER)
        self.assertEqual(thread.title, "Updated leave policy")
        self.assertEqual(get_conversation(self.cursor.conversation_id, MEMBER).title, "Updated leave policy")
        self.assertTrue(self.cursor.title_renamed)

    def test_rename_rejects_whitespace_only(self):
        with self.assertRaises(HTTPException) as error:
            update_conversation(self.cursor.conversation_id, UpdateConversation(title="   "), MEMBER)
        self.assertEqual(error.exception.status_code, 422)

    def test_pin_persists_and_returns_pinned_state(self):
        thread = update_conversation(self.cursor.conversation_id, UpdateConversation(is_pinned=True), MEMBER)
        self.assertTrue(thread.is_pinned)
        self.assertTrue(get_conversation(self.cursor.conversation_id, MEMBER).is_pinned)
        thread = update_conversation(self.cursor.conversation_id, UpdateConversation(is_pinned=False), MEMBER)
        self.assertFalse(thread.is_pinned)
        self.assertFalse(get_conversation(self.cursor.conversation_id, MEMBER).is_pinned)

    def test_delete_removes_owned_thread(self):
        self.assertIsNone(delete_conversation(self.cursor.conversation_id, MEMBER))
        self.assertEqual(self.cursor.rowcount, 1)
        with self.assertRaises(HTTPException) as error:
            get_conversation(self.cursor.conversation_id, MEMBER)
        self.assertEqual(error.exception.status_code, 404)

    def test_cannot_update_or_delete_a_different_thread(self):
        other_id = uuid4()
        with self.assertRaises(HTTPException) as update_error:
            update_conversation(other_id, UpdateConversation(is_pinned=True), MEMBER)
        self.assertEqual(update_error.exception.status_code, 404)
        with self.assertRaises(HTTPException) as delete_error:
            delete_conversation(other_id, MEMBER)
        self.assertEqual(delete_error.exception.status_code, 404)


class ConversationTitleTests(TestCase):
    def test_fallback_title_is_short_and_uses_first_message(self):
        title = fallback_title("What changed in the refund policy this year?")
        self.assertEqual(title, "Refund Policy Changes")
        self.assertLessEqual(len(title.split()), 6)

    def test_short_fallback_title_is_padded_to_three_words(self):
        self.assertEqual(fallback_title("Revenue?"), "Revenue Topic Summary")

    def test_generated_title_is_cleaned_and_limited_to_six_words(self):
        title = _normalize_generated_title('Title: "Employee leave policy for managers"', "How much leave do employees receive?")
        self.assertEqual(title, "Employee leave policy for managers")
        self.assertEqual(len(title.split()), 5)

    def test_too_short_generated_title_uses_first_message_fallback(self):
        self.assertEqual(_normalize_generated_title("Leave", "What changed in the refund policy?"), "Refund Policy Changes")
