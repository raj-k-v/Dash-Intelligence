"""Shared read-only connection for Nexora analytics and chat queries."""
from collections.abc import Iterator
from contextlib import contextmanager

import psycopg

from app.core.config import get_settings


class ReaderConfigurationError(RuntimeError):
    """The configured connection cannot be used to read demo data."""


@contextmanager
def demo_reader_cursor() -> Iterator[psycopg.Cursor]:
    settings = get_settings()
    url = settings.demo_readonly_database_url
    if not url or url == settings.database_url:
        raise ReaderConfigurationError("A separate demo read-only database connection is required.")
    with psycopg.connect(url, connect_timeout=5) as connection:
        connection.read_only = True
        with connection.cursor() as cursor:
            cursor.execute("SELECT current_user, session_user")
            if cursor.fetchone() != ("dash_demo_reader", "dash_demo_reader"):
                raise ReaderConfigurationError("The SQL connection must use the dash_demo_reader role.")
            cursor.execute("SET LOCAL statement_timeout = '5s'")
            cursor.execute("SET LOCAL search_path = pg_catalog")
            yield cursor
