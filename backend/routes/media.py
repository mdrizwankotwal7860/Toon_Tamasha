"""API routes for persistent/external media storage (uploaded cartoons, audio stems, and clips)."""

from __future__ import annotations

import base64
import io
import uuid
from pathlib import Path

from flask import Blueprint, Response, jsonify, request, send_file

from backend.services.storage_service import StorageError, storage_service

media_bp = Blueprint("media", __name__, url_prefix="/api/media")

MAX_MEDIA_BYTES = 12 * 1024 * 1024
ALLOWED_EXT_MIME = {
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".wav": "audio/wav",
    ".webm": "video/webm",
}


@media_bp.get("/status")
def media_storage_status() -> Response:
    """Expose non-secret storage configuration diagnostics."""
    return jsonify(storage_service.status_summary())


@media_bp.post("/save")
def save_persisted_media() -> tuple[Response, int] | Response:
    """Optionally persist a generated cartoon image, audio clip, or WebM reel to configured storage."""
    raw_bytes: bytes | None = None
    filename = "media.png"
    folder = "uploads"

    uploaded = request.files.get("file")
    if uploaded is not None:
        raw_bytes = uploaded.read()
        filename = uploaded.filename or filename
        folder = request.form.get("folder", "uploads")
    else:
        payload = request.get_json(silent=True) or {}
        data_url = str(payload.get("data_url") or "")
        folder = str(payload.get("folder") or "uploads")
        if data_url.startswith("data:") and ";base64," in data_url:
            header, b64 = data_url.split(";base64,", 1)
            mime_part = header[5:].lower()
            ext = next((e for e, m in ALLOWED_EXT_MIME.items() if m == mime_part), ".png")
            filename = f"capture{ext}"
            try:
                raw_bytes = base64.b64decode(b64, validate=True)
            except Exception:
                return jsonify({"error": "Invalid base64 media payload."}), 400

    if not raw_bytes:
        return jsonify({"error": "No media file or valid data_url provided."}), 400
    if len(raw_bytes) > MAX_MEDIA_BYTES:
        return jsonify({"error": "Media exceeds 12 MB storage upload limit."}), 400

    ext = Path(filename).suffix.lower()
    if ext not in ALLOWED_EXT_MIME:
        return jsonify({"error": f"Unsupported file extension '{ext}'."}), 400

    safe_folder = "".join(ch for ch in folder if ch.isalnum() or ch in ("-", "_")) or "uploads"
    key = f"{safe_folder}/{uuid.uuid4().hex[:16]}{ext}"

    try:
        saved = storage_service.put_bytes(key, raw_bytes, content_type=ALLOWED_EXT_MIME[ext])
        return jsonify(saved), 201
    except StorageError as exc:
        return jsonify({"error": str(exc)}), 400


@media_bp.get("/<path:key>")
def serve_persisted_media(key: str) -> tuple[Response, int] | Response:
    """Serve stored media cleanly across origins when backed by persistent disk or S3 proxy."""
    try:
        hit = storage_service.get_bytes(key)
    except StorageError as exc:
        return jsonify({"error": str(exc)}), 400

    if hit is None:
        return jsonify({"error": "Media item not found."}), 404

    raw_bytes, mime = hit
    resp = send_file(io.BytesIO(raw_bytes), mimetype=mime, as_attachment=False)
    resp.headers["Cache-Control"] = "public, max-age=86400"
    return resp
