from collections.abc import Generator

import psycopg

from app.core.config import get_settings


def get_connection() -> Generator[psycopg.Connection, None, None]:
    """Yield a short-lived server-side database connection.

    API routes must still apply Dash authorization before selecting company data.
    """
    database_url = get_settings().database_url
    if not database_url:
        raise RuntimeError("DATABASE_URL is not configured")
    with psycopg.connect(database_url, connect_timeout=5) as connection:
        yield connection


def database_is_ready() -> bool:
    database_url = get_settings().database_url
    if not database_url:
        return False
    try:
        with psycopg.connect(database_url, connect_timeout=5) as connection, connection.cursor() as cursor:
            cursor.execute("SELECT 1")
            return cursor.fetchone() == (1,)
    except psycopg.Error:
        return False
