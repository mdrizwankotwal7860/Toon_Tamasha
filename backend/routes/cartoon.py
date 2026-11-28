"""API routes for local cartoonization, face framing hint, and optional FFmpeg conversion."""

from __future__ import annotations

import io
import shutil
import subprocess
import tempfile
from pathlib import Path

from flask import Blueprint, Response, jsonify, request, send_file

from backend.services.cartoon_service import (
    CartoonOptions,
    ImageValidationError,
    cartoonize_image_bytes,
    detect_face_in_bytes,
)
from backend.services.storage_service import storage_service

cartoon_bp = Blueprint("cartoon", __name__, url_prefix="/api")


def _parse_crop_box(form: dict[str, str]) -> tuple[float, float, float, float] | None:
    """Parse optional normalized crop_x, crop_y, crop_w, crop_h fields."""
    keys = ("crop_x", "crop_y", "crop_w", "crop_h")
    if not all(k in form and form[k] != "" for k in keys):
        return None
    try:
        return tuple(float(form[k]) for k in keys)  # type: ignore[return-value]
    except ValueError as exc:
        raise ImageValidationError("Invalid crop coordinates.") from exc


@cartoon_bp.get("/health")
def health_check() -> Response:
    """Return service status and non-secret deployment diagnostics."""
    import os
    import cv2

    from backend.services.sing_library_service import is_admin_pin_env_configured

    return jsonify(
        {
            "status": "ok",
            "app": "TOON TAMASHA",
            "opencv_version": cv2.__version__,
            "ffmpeg_available": shutil.which("ffmpeg") is not None,
            "espeak_available": shutil.which("espeak-ng") is not None,
            "admin_pin_configured": is_admin_pin_env_configured(),
            "cors_configured": bool(os.environ.get("CORS_ALLOWED_ORIGINS", "").strip()),
            "storage": storage_service.status_summary(),
            "zero_paid_api": True,
        }
    )


@cartoon_bp.get("/capabilities")
def capabilities() -> Response:
    """Expose supported cartoon styles, limits, and local export capabilities."""
    return jsonify(
        {
            "styles": [
                {
                    "id": "smooth",
                    "name": "Smooth Cartoon",
                    "description": "Soft shading, fine outlines, and natural facial details",
                },
                {
                    "id": "3d",
                    "name": "3D Cartoon",
                    "description": "Rounded appearance, vibrant colours, and smooth facial rendering",
                },
                {
                    "id": "comic",
                    "name": "Comic Cartoon",
                    "description": "Bold clean outlines, vibrant colours, and expressive shading",
                },
            ],
            "allowed_formats": ["JPEG", "PNG", "WEBP"],
            "max_file_mb": 10,
            "target_max_dim": 1024,
            "ffmpeg_available": shutil.which("ffmpeg") is not None,
        }
    )


@cartoon_bp.post("/detect-face")
def detect_face_route() -> tuple[Response, int] | Response:
    """Suggest initial face bounding box from an uploaded portrait without storing anything."""
    uploaded = request.files.get("image")
    if uploaded is None:
        return jsonify({"error": "No 'image' file provided."}), 400

    try:
        raw_bytes = uploaded.read()
        result = detect_face_in_bytes(raw_bytes)
        return jsonify(result)
    except ImageValidationError as exc:
        return jsonify({"error": str(exc)}), 400


@cartoon_bp.post("/cartoonize")
def cartoonize_route() -> tuple[Response, int] | Response:
    """Convert an uploaded portrait photograph into a cartoon using local OpenCV."""
    uploaded = request.files.get("image")
    if uploaded is None:
        return jsonify({"error": "No 'image' file provided."}), 400

    try:
        crop_box = _parse_crop_box(request.form)
        options = CartoonOptions.from_raw(
            style=request.form.get("style"),
            intensity=request.form.get("intensity"),
            edge_strength=request.form.get("edge_strength"),
            saturation=request.form.get("saturation"),
            bg_mode=request.form.get("bg_mode"),
            crop_box=crop_box,
        )
        raw_bytes = uploaded.read()
        result = cartoonize_image_bytes(raw_bytes, options)
    except ImageValidationError as exc:
        return jsonify({"error": str(exc)}), 400

    if request.args.get("format") == "png" or request.form.get("response_format") == "png":
        return send_file(
            io.BytesIO(result["png_bytes"]),
            mimetype="image/png",
            as_attachment=False,
            download_name=f"toon-tamasha-{options.style}.png",
        )

    payload = {k: v for k, v in result.items() if k != "png_bytes"}
    return jsonify(payload)


@cartoon_bp.post("/export/convert-mp4")
def convert_webm_to_mp4() -> tuple[Response, int] | Response:
    """Optionally convert a recorded WebM clip to MP4 using local FFmpeg when installed."""
    ffmpeg_bin = shutil.which("ffmpeg")
    if ffmpeg_bin is None:
        return (
            jsonify(
                {
                    "error": "FFmpeg is not installed on this machine. Native WebM download is ready!",
                    "ffmpeg_available": False,
                }
            ),
            501,
        )

    video_file = request.files.get("video")
    if video_file is None:
        return jsonify({"error": "No 'video' file provided."}), 400

    with tempfile.TemporaryDirectory(prefix="toon_tamasha_") as tmp_dir:
        tmp_path = Path(tmp_dir)
        in_path = tmp_path / "input.webm"
        out_path = tmp_path / "output.mp4"
        video_file.save(in_path)

        cmd = [
            ffmpeg_bin,
            "-y",
            "-i",
            str(in_path),
            "-c:v",
            "libx264",
            "-preset",
            "fast",
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "aac",
            "-movflags",
            "+faststart",
            str(out_path),
        ]
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=60)
        if proc.returncode != 0 or not out_path.exists():
            return jsonify({"error": "Local FFmpeg conversion failed."}), 500

        mp4_bytes = out_path.read_bytes()

    return send_file(
        io.BytesIO(mp4_bytes),
        mimetype="video/mp4",
        as_attachment=True,
        download_name="toon-tamasha-performance.mp4",
    )
