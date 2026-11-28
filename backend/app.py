"""Main Flask application serving the Toon Tamasha frontend and local OpenCV API."""

from __future__ import annotations

import mimetypes
import os
import re
import sys
from pathlib import Path

from flask import Flask, Response, send_from_directory
from flask_cors import CORS

# Ensure standard web MIME types regardless of host OS registry settings.
mimetypes.add_type("application/javascript", ".js")
mimetypes.add_type("text/css", ".css")
mimetypes.add_type("image/svg+xml", ".svg")
mimetypes.add_type("audio/wav", ".wav")

# Allow running `python backend/app.py` directly from repo root or backend/.
PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from backend.routes.cartoon import cartoon_bp  # noqa: E402
from backend.routes.media import media_bp  # noqa: E402
from backend.routes.sing import sing_bp  # noqa: E402
from backend.services.cartoon_service import MAX_FILE_BYTES  # noqa: E402

FRONTEND_DIR = PROJECT_ROOT / "frontend"


def is_production_runtime() -> bool:
    return (
        os.environ.get("TOON_TAMASHA_PRODUCTION", "").strip().lower() in ("1", "true", "yes")
        or os.environ.get("FLASK_ENV", "").strip().lower() == "production"
        or bool(os.environ.get("RENDER", "").strip())
    )


def resolve_cors_origins() -> list[str | re.Pattern[str]]:
    """Build strict allowlist from CORS_ALLOWED_ORIGINS (never '*' in production)."""
    raw = os.environ.get("CORS_ALLOWED_ORIGINS", "").strip()
    origins: list[str | re.Pattern[str]] = [
        item.strip().rstrip("/") for item in raw.split(",") if item.strip()
    ]
    if os.environ.get("CORS_ALLOW_VERCEL_PREVIEWS", "").strip().lower() in ("1", "true", "yes"):
        origins.append(re.compile(r"^https://[a-zA-Z0-9-]+\.vercel\.app$"))

    if not origins and not is_production_runtime():
        # Local development convenience across split local ports
        origins.append(re.compile(r"^https?://(127\.0\.0\.1|localhost)(:\d+)?$"))
    return origins


def create_app() -> Flask:
    """Create and configure the Flask application."""
    app = Flask(
        __name__,
        static_folder=str(FRONTEND_DIR),
        static_url_path="",
    )
    app.config["MAX_CONTENT_LENGTH"] = MAX_FILE_BYTES + (4 * 1024 * 1024)

    cors_origins = resolve_cors_origins()
    CORS(
        app,
        resources={
            r"/api/*": {
                "origins": cors_origins or [],
                "methods": ["GET", "POST", "DELETE", "OPTIONS"],
                "allow_headers": ["Content-Type", "X-Admin-Pin"],
                "expose_headers": ["Content-Disposition"],
                "supports_credentials": False,
                "max_age": 3600,
            }
        },
    )
    app.register_blueprint(cartoon_bp)
    app.register_blueprint(media_bp)
    app.register_blueprint(sing_bp)

    @app.after_request
    def apply_security_headers(resp: Response) -> Response:
        resp.headers.setdefault("X-Content-Type-Options", "nosniff")
        resp.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        resp.headers.setdefault("Cross-Origin-Resource-Policy", "cross-origin")
        return resp

    @app.get("/")
    def serve_index() -> Response:
        return send_from_directory(FRONTEND_DIR, "index.html")

    @app.get("/dance")
    @app.get("/dance.html")
    def serve_dance() -> Response:
        return send_from_directory(FRONTEND_DIR, "dance.html")

    @app.get("/sing")
    @app.get("/sing.html")
    def serve_sing() -> Response:
        return send_from_directory(FRONTEND_DIR, "sing.html")

    @app.get("/punch")
    @app.get("/punch.html")
    def serve_punch() -> Response:
        return send_from_directory(FRONTEND_DIR, "punch.html")

    @app.get("/cricket")
    @app.get("/cricket.html")
    def serve_cricket() -> Response:
        return send_from_directory(FRONTEND_DIR, "cricket.html")

    @app.get("/superhero")
    @app.get("/superhero.html")
    def serve_superhero() -> Response:
        return send_from_directory(FRONTEND_DIR, "superhero.html")

    @app.get("/slap")
    @app.get("/slap.html")
    def serve_slap() -> Response:
        return send_from_directory(FRONTEND_DIR, "slap.html")

    @app.errorhandler(413)
    def payload_too_large(_err: Exception) -> tuple[dict[str, str], int]:
        return {"error": "Uploaded file is too large. Maximum allowed size is 10 MB."}, 413

    return app


app = create_app()

if __name__ == "__main__":
    port = int(os.environ.get("PORT", "5000"))
    host = os.environ.get("HOST", "0.0.0.0")
    print(f"TOON TAMASHA API listening on {host}:{port} (zero paid APIs)")
    app.run(host=host, port=port, debug=False)
