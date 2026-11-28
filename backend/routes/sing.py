"""Flask API routes for Hybrid Hindi Comedy Singing Studio (Real Song Recording Studio & WinRT Auto Comedy Rap)."""

from __future__ import annotations

import platform
import time
from pathlib import Path
from typing import Any

from flask import Blueprint, Response, jsonify, request, send_file

from backend.services.audio_mixer_service import AudioProcessingError, is_ffmpeg_available
from backend.services.rap_lyrics_service import generate_comedy_rap_lyrics
from backend.services.sing_library_service import (
    AuthError,
    ConflictError,
    delete_song_vocal_recording,
    is_admin_pin_env_configured,
    is_production_runtime,
    load_manifest,
    save_official_vocal_recording,
    update_song_lyric_timings,
    verify_admin_pin,
)
from backend.services import winrt_rap_service as wrs
from backend.services.winrt_rap_service import (
    WinRtUnavailableError,
    delete_rap_session,
    get_winrt_compatibility,
    synthesize_rhythmic_comedy_rap,
)

sing_bp = Blueprint("sing", __name__, url_prefix="/api/sing")

_FAILED_PIN_ATTEMPTS: dict[str, list[float]] = {}
_PIN_WINDOW_SEC = 120.0
_PIN_MAX_FAILURES = 8


def _is_pin_rate_limited(client_ip: str) -> bool:
    now = time.monotonic()
    recent = [ts for ts in _FAILED_PIN_ATTEMPTS.get(client_ip, []) if now - ts < _PIN_WINDOW_SEC]
    _FAILED_PIN_ATTEMPTS[client_ip] = recent
    return len(recent) >= _PIN_MAX_FAILURES


def _record_pin_failure(client_ip: str) -> None:
    now = time.monotonic()
    recent = [ts for ts in _FAILED_PIN_ATTEMPTS.get(client_ip, []) if now - ts < _PIN_WINDOW_SEC]
    recent.append(now)
    _FAILED_PIN_ATTEMPTS[client_ip] = recent


@sing_bp.get("/status")
def sing_status() -> Response:
    """Inspect local FFmpeg, Windows WinRT voices, and real vocal counts dynamically."""
    winrt = get_winrt_compatibility()
    manifest = load_manifest()
    songs = manifest.get("songs", [])
    real_count = sum(1 for s in songs if s.get("hasRealVocal"))
    return jsonify(
        {
            "zero_paid_api": True,
            "ffmpeg_available": is_ffmpeg_available(),
            "python_version": platform.python_version(),
            "admin_pin_env_configured": is_admin_pin_env_configured(),
            "total_songs": len(songs),
            "real_vocal_songs": real_count,
            "winrt": winrt,
        }
    )


@sing_bp.get("/songs")
def list_songs() -> Response:
    manifest = load_manifest()
    return jsonify(manifest)


@sing_bp.post("/admin/verify")
def verify_admin() -> tuple[Response, int] | Response:
    if is_production_runtime() and not is_admin_pin_env_configured():
        return (
            jsonify(
                {
                    "authorized": False,
                    "error": "Admin authentication unavailable: TOON_TAMASHA_ADMIN_PIN is not configured on the server.",
                }
            ),
            503,
        )

    client_ip = (request.headers.get("X-Forwarded-For") or request.remote_addr or "unknown").split(",")[0].strip()
    if _is_pin_rate_limited(client_ip):
        return (
            jsonify({"authorized": False, "error": "Too many failed PIN attempts. Please wait 2 minutes."}),
            429,
        )

    data = request.get_json(silent=True) or {}
    pin = request.headers.get("X-Admin-Pin") or data.get("pin")
    if not verify_admin_pin(pin):
        _record_pin_failure(client_ip)
        return jsonify({"authorized": False, "error": "Incorrect Administrator PIN."}), 401

    _FAILED_PIN_ATTEMPTS.pop(client_ip, None)
    return jsonify({"authorized": True})


@sing_bp.post("/admin/save-vocal")
def admin_save_vocal() -> tuple[Response, int] | Response:
    pin = request.headers.get("X-Admin-Pin") or request.form.get("admin_pin")
    song_id = request.form.get("song_id", "")
    overwrite = request.form.get("overwrite", "false").lower() in ("1", "true", "yes")
    timings_json = request.form.get("timings_json")
    uploaded = request.files.get("audio")

    if uploaded is None:
        return jsonify({"error": "No 'audio' recording file provided."}), 400

    try:
        result = save_official_vocal_recording(
            song_id,
            uploaded.filename or "recording.wav",
            uploaded.read(),
            admin_pin=pin,
            overwrite=overwrite,
            timings_json=timings_json,
        )
        return jsonify(result)
    except AuthError as exc:
        return jsonify({"error": str(exc)}), 401
    except ConflictError as exc:
        return jsonify({"error": str(exc), "conflict": True}), 409
    except AudioProcessingError as exc:
        return jsonify({"error": str(exc), "ffmpeg_available": is_ffmpeg_available()}), 400


@sing_bp.post("/admin/update-timings")
def admin_update_timings() -> tuple[Response, int] | Response:
    data = request.get_json(silent=True) or {}
    pin = request.headers.get("X-Admin-Pin") or data.get("admin_pin")
    song_id = data.get("song_id", "")
    timings = data.get("timings", [])
    try:
        return jsonify(update_song_lyric_timings(song_id, timings, admin_pin=pin))
    except AuthError as exc:
        return jsonify({"error": str(exc)}), 401
    except AudioProcessingError as exc:
        return jsonify({"error": str(exc)}), 400


@sing_bp.post("/admin/delete-vocal")
def admin_delete_vocal() -> tuple[Response, int] | Response:
    data = request.get_json(silent=True) or {}
    pin = request.headers.get("X-Admin-Pin") or data.get("admin_pin")
    song_id = data.get("song_id", "")
    try:
        return jsonify(delete_song_vocal_recording(song_id, admin_pin=pin))
    except AuthError as exc:
        return jsonify({"error": str(exc)}), 401
    except AudioProcessingError as exc:
        return jsonify({"error": str(exc)}), 400


@sing_bp.post("/rap/lyrics")
def api_rap_lyrics() -> Response:
    data = request.get_json(silent=True) or {}
    topic = str(data.get("topic") or "College Attendance")
    language = str(data.get("language") or "hindi")
    seed = data.get("seed")
    result = generate_comedy_rap_lyrics(topic=topic, language=language, seed=seed)
    return jsonify(result)


@sing_bp.post("/rap/generate")
def api_rap_generate() -> tuple[Response, int] | Response:
    data: dict[str, Any] = request.get_json(silent=True) or {}
    topic = str(data.get("topic") or "College Attendance")
    language = str(data.get("language") or "hindi")
    voice_name = data.get("voiceName")
    beat_style = str(data.get("beatStyle") or "robot")
    bpm = float(data.get("bpm") or 112.0)

    segments = data.get("segments")
    if not isinstance(segments, list) or not segments:
        generated = generate_comedy_rap_lyrics(topic=topic, language=language)
        segments = generated["segments"]
        title = generated["title"]
    else:
        title = str(data.get("title") or f"{topic} — Comedy Rap")

    try:
        rap_audio = synthesize_rhythmic_comedy_rap(
            segments,
            language=language,
            voice_name=voice_name,
            beat_style=beat_style,
            bpm=bpm,
        )
        rap_audio["title"] = title
        rap_audio["language"] = language
        return jsonify(rap_audio)
    except WinRtUnavailableError as exc:
        style_key = beat_style if beat_style in ("robot", "bollywood", "bhangra", "disco", "funny", "slowmotion") else "robot"
        return jsonify(
            {
                "error": str(exc),
                "winrt_fallback_text_only": True,
                "fallbackBackingUrl": f"/assets/audio/dance/{style_key}.wav",
                "segments": segments,
                "title": title,
            }
        ), 501


@sing_bp.get("/rap/session/<session_id>/<stem_name>")
def serve_rap_audio(session_id: str, stem_name: str) -> tuple[Response, int] | Response:
    safe_id = "".join(ch for ch in session_id if ch.isalnum() or ch in ("-", "_"))
    if stem_name not in ("vocal.wav", "backing.wav", "mix.wav"):
        return jsonify({"error": "Invalid stem name."}), 404
    base_dir = wrs.RAP_SESSIONS_DIR.resolve()
    target = (base_dir / safe_id / stem_name).resolve()
    if not target.exists() or not str(target).startswith(str(base_dir)):
        return jsonify({"error": "Temporary comedy rap audio session not found."}), 404
    return send_file(target, mimetype="audio/wav")


@sing_bp.delete("/rap/session/<session_id>")
def cleanup_rap_audio(session_id: str) -> Response:
    removed = delete_rap_session(session_id)
    return jsonify({"removed": removed})
