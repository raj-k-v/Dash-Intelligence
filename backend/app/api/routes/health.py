from fastapi import APIRouter

from app.core.config import get_settings
from app.db import database_is_ready

router = APIRouter(tags=["system"])


@router.get("/health")
def health() -> dict[str, str]:
    """Liveness check; does not require database credentials."""
    return {"status": "ok", "service": get_settings().app_name}


@router.get("/ready")
def ready() -> dict[str, str]:
    """Readiness check for the Supabase PostgreSQL connection."""
    return {"database": "connected" if database_is_ready() else "not_configured_or_unavailable"}
