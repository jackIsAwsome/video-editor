"""
Video Effects Editor - Backend Server
Usage:
    python server.py --dev          # Development mode (API only, CORS wide open)
    python server.py                # Production mode (serves frontend + API)
"""
import sys
import os

# Add server directory to path for imports
sys.path.insert(0, os.path.dirname(__file__))

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from database import init_db
from config import DEV_MODE

app = FastAPI(title="Video Effects Editor API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

from routers.auth_routes import router as auth_router
from routers.effect_routes import router as effect_router
from routers.project_routes import router as project_router
from routers.admin_routes import router as admin_router

app.include_router(auth_router, prefix="/api/auth", tags=["auth"])
app.include_router(effect_router, prefix="/api/effects", tags=["effects"])
app.include_router(project_router, prefix="/api/projects", tags=["projects"])
app.include_router(admin_router, prefix="/api/admin", tags=["admin"])


@app.get("/api/health")
def health():
    return {"status": "ok", "db": True}


@app.on_event("startup")
def on_startup():
    init_db()


if __name__ == "__main__":
    import uvicorn
    import argparse

    parser = argparse.ArgumentParser(description="Video Effects Editor Server")
    parser.add_argument("--dev", action="store_true", help="Development mode")
    parser.add_argument("--host", default="0.0.0.0", help="Host to bind")
    parser.add_argument("--port", type=int, default=8000, help="Port to bind")
    args = parser.parse_args()

    # In production mode, mount static files to serve the frontend
    # In dev mode, skip this so the frontend can run separately (e.g. via file:// or live-server)
    if not args.dev:
        static_dir = os.path.normpath(os.path.join(os.path.dirname(__file__), ".."))
        if os.path.exists(os.path.join(static_dir, "index.html")):
            app.mount("/", StaticFiles(directory=static_dir, html=True), name="static")

    print(f"\n  Server starting at http://{args.host}:{args.port}")
    print(f"  API docs at http://{args.host}:{args.port}/docs")
    print(f"  Mode: {'DEVELOPMENT' if args.dev else 'PRODUCTION'}\n")

    uvicorn.run(app, host=args.host, port=args.port)
