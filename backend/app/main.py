from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.routes.health import router as health_router
from app.api.routes.analytics import router as analytics_router
from app.api.routes.demo_chat import router as demo_chat_router
from app.api.routes.conversations import router as conversations_router
from app.api.routes.auth import router as auth_router
from app.api.routes.management import router as management_router
from app.core.config import get_settings

settings = get_settings()
app = FastAPI(title=settings.app_name, version="0.1.0")

allowed_origins = settings.allowed_frontend_origins()


@app.middleware("http")
async def protect_workspace_requests(request: Request, call_next):
    origin = request.headers.get("origin")
    if request.method not in {"GET", "HEAD", "OPTIONS"} and origin and origin not in allowed_origins:
        return JSONResponse({"detail": "This site cannot make workspace changes."}, status_code=403)
    response = await call_next(request)
    if request.url.path.startswith("/api/v1/"):
        response.headers["Cache-Control"] = "no-store"
    return response


app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
    expose_headers=["Retry-After"],
)

app.include_router(health_router, prefix="/api/v1")
app.include_router(demo_chat_router, prefix="/api/v1")
app.include_router(conversations_router, prefix="/api/v1")
app.include_router(auth_router, prefix="/api/v1")
app.include_router(management_router, prefix="/api/v1")
app.include_router(analytics_router, prefix="/api/v1")
