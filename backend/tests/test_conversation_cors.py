import asyncio
import json
from unittest import IsolatedAsyncioTestCase
from unittest.mock import patch
from urllib.parse import urlsplit

from app.main import app
from app.api.access import require_member
from test_conversations import MEMBER, FakeConnection, FakeCursor


async def request(method, path, *, origin, body=None, requested_method=None, cookie=None):
    url = urlsplit(path)
    headers = [(b"host", b"127.0.0.1:8000"), (b"origin", origin.encode())]
    if cookie:
        headers.append((b"cookie", cookie.encode()))
    payload = b"" if body is None else json.dumps(body).encode()
    if body is not None:
        headers.append((b"content-type", b"application/json"))
    if requested_method:
        headers.extend([
            (b"access-control-request-method", requested_method.encode()),
            (b"access-control-request-headers", b"content-type"),
        ])
    scope = {
        "type": "http", "asgi": {"version": "3.0"}, "http_version": "1.1",
        "method": method, "scheme": "http", "path": url.path, "raw_path": url.path.encode(),
        "query_string": url.query.encode(), "root_path": "", "headers": headers,
        "client": ("127.0.0.1", 4321), "server": ("127.0.0.1", 8000),
    }
    events = []
    body_sent = False
    response_complete = asyncio.Event()

    async def receive():
        nonlocal body_sent
        if body_sent:
            await response_complete.wait()
            return {"type": "http.disconnect"}
        body_sent = True
        return {"type": "http.request", "body": payload, "more_body": False}

    async def send(message):
        events.append(message)
        if message["type"] == "http.response.body" and not message.get("more_body"):
            response_complete.set()
    await app(scope, receive, send)
    start = next(event for event in events if event["type"] == "http.response.start")
    data = b"".join(event.get("body", b"") for event in events if event["type"] == "http.response.body")
    headers = {}
    for key, value in start["headers"]:
        name = key.decode().lower()
        if name == "set-cookie" and name in headers:
            headers[name] += "\n" + value.decode()
        else:
            headers[name] = value.decode()
    return start["status"], headers, data


class ConversationCorsTests(IsolatedAsyncioTestCase):
    async def test_local_browser_preflight_allows_patch_and_delete(self):
        for origin in ("http://localhost:5173", "http://127.0.0.1:5173"):
            for method in ("PATCH", "DELETE"):
                with self.subTest(origin=origin, method=method):
                    status, headers, _ = await request("OPTIONS", "/api/v1/conversations/1", origin=origin, requested_method=method)
                    self.assertEqual(status, 200)
                    self.assertEqual(headers["access-control-allow-origin"], origin)
                    self.assertIn(method, headers["access-control-allow-methods"])

    async def test_untrusted_origin_is_not_allowed(self):
        status, headers, _ = await request("OPTIONS", "/api/v1/conversations/1", origin="https://example.com", requested_method="PATCH")
        self.assertEqual(status, 400)
        self.assertNotIn("access-control-allow-origin", headers)

    async def test_browser_can_rename_pin_and_delete_via_api(self):
        cursor = FakeCursor()
        path = f"/api/v1/conversations/{cursor.conversation_id}"
        origin = "http://localhost:5173"
        with patch.dict(app.dependency_overrides, {require_member: lambda: MEMBER}), \
             patch("app.api.routes.conversations._connection", return_value=FakeConnection(cursor)):
            for body, expected in [({"title": "New title"}, {"title": "New title"}), ({"is_pinned": True}, {"is_pinned": True}), ({"is_pinned": False}, {"is_pinned": False})]:
                status, headers, data = await request("PATCH", path, origin=origin, body=body)
                self.assertEqual(status, 200)
                self.assertEqual(headers["access-control-allow-origin"], origin)
                for key, value in expected.items():
                    self.assertEqual(json.loads(data)[key], value)
            status, headers, _ = await request("DELETE", path, origin=origin)
            self.assertEqual(status, 204)
            self.assertEqual(headers["access-control-allow-origin"], origin)
            self.assertFalse(cursor.exists)
