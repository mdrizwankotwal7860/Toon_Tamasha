"""Local official Hindi Comedy Song Library & Team Recording Management service.

Handles:
- Local configurable Administrator PIN verification (via TOON_TAMASHA_ADMIN_PIN or .env; never exposed to client JS).
- Safe filenames & path-traversal-proof validation against lyrics.json.
- Separate untouched raw vocal backup archival in raw_vocals/.
- Non-destructive overwrite protection unless overwrite=true is explicitly passed.
- Processed vocal & final mix generation via audio_mixer_service.
- Deletion of test recordings & saving admin-reviewed {start, end} lyric timings.
"""

from __future__ import annotations

import hmac
import json
import os
import time
from pathlib import Path
from typing import Any

from backend.services.audio_mixer_service import (
    AudioProcessingError,
    is_ffmpeg_available,
    mix_vocal_and_backing,
    process_vocal_recording,
    read_audio_mono_44k,
    validate_audio_bytes,
    write_wav_pcm16,
)
from backend.services.storage_service import storage_service

PROJECT_ROOT = Path(__file__).resolve().parent.parent.parent
SONGS_DIR = PROJECT_ROOT / "frontend" / "assets" / "audio" / "songs"
RAW_VOCALS_DIR = SONGS_DIR / "raw_vocals"
VOCALS_DIR = SONGS_DIR / "vocals"
BACKING_DIR = SONGS_DIR / "backing"
GUIDES_DIR = SONGS_DIR / "guides"
MANIFEST_PATH = SONGS_DIR / "lyrics.json"
MANIFEST_STORAGE_KEY = "songs/lyrics_override.json"


class AuthError(PermissionError):
    """Raised when the local administrator PIN is missing or invalid."""


class ConflictError(RuntimeError):
    """Raised when attempting to overwrite an approved recording without confirmation."""


def is_production_runtime() -> bool:
    return (
        os.environ.get("TOON_TAMASHA_PRODUCTION", "").strip().lower() in ("1", "true", "yes")
        or os.environ.get("FLASK_ENV", "").strip().lower() == "production"
        or bool(os.environ.get("RENDER", "").strip())
    )


def _load_configured_admin_pin() -> tuple[str, bool]:
    """Load Admin PIN from environment or optional .env file; fail closed in production."""
    env_pin = os.environ.get("TOON_TAMASHA_ADMIN_PIN", "").strip()
    if env_pin:
        return env_pin, True

    dotenv_path = PROJECT_ROOT / ".env"
    if dotenv_path.exists():
        for raw_line in dotenv_path.read_text(encoding="utf-8").splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            if k.strip() == "TOON_TAMASHA_ADMIN_PIN":
                cleaned = v.strip().strip('"').strip("'")
                if cleaned:
                    return cleaned, True

    if is_production_runtime():
        return "", False

    # Local loopback dev fallback only when running outside production
    return "2026", False


def verify_admin_pin(provided_pin: str | None) -> bool:
    configured, _ = _load_configured_admin_pin()
    candidate = (provided_pin or "").strip()
    if not configured or not candidate:
        return False
    return hmac.compare_digest(candidate, configured)


def require_admin_pin(provided_pin: str | None) -> None:
    if not verify_admin_pin(provided_pin):
        if is_production_runtime() and not is_admin_pin_env_configured():
            raise AuthError("Server administrator PIN is not configured (set TOON_TAMASHA_ADMIN_PIN).")
        raise AuthError("Invalid or missing Administrator PIN. Check TOON_TAMASHA_ADMIN_PIN.")


def is_admin_pin_env_configured() -> bool:
    _, from_env = _load_configured_admin_pin()
    return from_env


def load_manifest() -> dict[str, Any]:
    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    if storage_service.is_persistent_configured():
        try:
            persisted = storage_service.get_bytes(MANIFEST_STORAGE_KEY)
            if persisted:
                raw_bytes, _ = persisted
                override = json.loads(raw_bytes.decode("utf-8"))
                by_id = {s["id"]: s for s in override.get("songs", []) if isinstance(s, dict) and s.get("id")}
                if by_id:
                    manifest["songs"] = [by_id.get(s["id"], s) for s in manifest.get("songs", [])]
        except Exception:
            pass
    return manifest


def save_manifest(manifest: dict[str, Any]) -> None:
    payload_text = json.dumps(manifest, indent=2, ensure_ascii=False) + "\n"
    if storage_service.is_persistent_configured():
        storage_service.put_bytes(
            MANIFEST_STORAGE_KEY,
            payload_text.encode("utf-8"),
            content_type="application/json",
        )
    try:
        tmp_path = MANIFEST_PATH.with_suffix(".tmp.json")
        tmp_path.write_text(payload_text, encoding="utf-8")
        tmp_path.replace(MANIFEST_PATH)
    except OSError:
        if not storage_service.is_persistent_configured():
            raise


def get_song_or_raise(manifest: dict[str, Any], song_id: str) -> dict[str, Any]:
    safe_id = "".join(ch for ch in (song_id or "") if ch.isalnum() or ch == "_")
    for song in manifest.get("songs", []):
        if song["id"] == safe_id:
            return song
    raise AudioProcessingError(f"Unknown song_id '{song_id}'.")


def _safe_raw_backup_paths(song_id: str) -> list[Path]:
    RAW_VOCALS_DIR.mkdir(parents=True, exist_ok=True)
    return sorted(RAW_VOCALS_DIR.glob(f"{song_id}*"))


def save_official_vocal_recording(
    song_id: str,
    filename: str,
    raw_bytes: bytes,
    *,
    admin_pin: str | None,
    overwrite: bool = False,
    timings_json: str | None = None,
) -> dict[str, Any]:
    """Validate, backup untouched raw vocal, master processed vocal + ducked mix, and update metadata."""
    require_admin_pin(admin_pin)
    manifest = load_manifest()
    song = get_song_or_raise(manifest, song_id)

    if song.get("hasRealVocal") and not overwrite:
        raise ConflictError(
            f"Song '{song['title']}' already has an approved official vocal recording. "
            "Confirm overwrite to archive a backup and replace it."
        )

    ext = validate_audio_bytes(filename, raw_bytes)
    RAW_VOCALS_DIR.mkdir(parents=True, exist_ok=True)
    VOCALS_DIR.mkdir(parents=True, exist_ok=True)
    BACKING_DIR.mkdir(parents=True, exist_ok=True)

    # Archive previous raw recording safely before saving new untouched raw original
    ts = time.strftime("%Y%m%d_%H%M%S")
    existing_raw = RAW_VOCALS_DIR / f"{song['id']}{ext}"
    if existing_raw.exists():
        archive_path = RAW_VOCALS_DIR / f"{song['id']}_backup_{ts}{ext}"
        existing_raw.replace(archive_path)

    # Keep temporary staging separate before validation passes so invalid files never pollute official slots
    staging_path = RAW_VOCALS_DIR / f".staging_{song['id']}_{ts}{ext}"
    try:
        staging_path.write_bytes(raw_bytes)
        raw_samples, decoder_used = read_audio_mono_44k(staging_path)
        processed_vocal = process_vocal_recording(raw_samples)
    except Exception:
        staging_path.unlink(missing_ok=True)
        raise

    raw_backup_path = RAW_VOCALS_DIR / f"{song['id']}_original_{ts}{ext}"
    staging_path.replace(raw_backup_path)

    backing_path = BACKING_DIR / f"{song['id']}.wav"
    _, mixed_samples, mix_stats = mix_vocal_and_backing(processed_vocal, backing_path)

    processed_vocal_path = VOCALS_DIR / f"{song['id']}.wav"
    final_mix_path = SONGS_DIR / f"{song['id']}.wav"
    write_wav_pcm16(processed_vocal_path, processed_vocal, max_peak=0.86)
    write_wav_pcm16(final_mix_path, mixed_samples, max_peak=0.88)

    vocal_url = f"/assets/audio/songs/vocals/{song['id']}.wav"
    mix_url = f"/assets/audio/songs/{song['id']}.wav"
    if storage_service.is_persistent_configured():
        storage_service.put_bytes(
            f"songs/raw_vocals/{raw_backup_path.name}",
            raw_backup_path.read_bytes(),
        )
        voc_saved = storage_service.put_bytes(
            f"songs/vocals/{song['id']}.wav",
            processed_vocal_path.read_bytes(),
            content_type="audio/wav",
        )
        mix_saved = storage_service.put_bytes(
            f"songs/{song['id']}.wav",
            final_mix_path.read_bytes(),
            content_type="audio/wav",
        )
        vocal_url = voc_saved["url"]
        mix_url = mix_saved["url"]

    if timings_json:
        parsed_timings = json.loads(timings_json)
        if isinstance(parsed_timings, list) and len(parsed_timings) == len(song.get("lyrics", [])):
            for idx, item in enumerate(parsed_timings):
                start_val = float(item.get("start", song["lyrics"][idx]["start"]))
                end_val = float(item.get("end", song["lyrics"][idx]["end"]))
                if end_val > start_val >= 0:
                    song["lyrics"][idx]["start"] = round(start_val, 2)
                    song["lyrics"][idx]["end"] = round(end_val, 2)

    song["hasRealVocal"] = True
    song["recordingStatus"] = "approved"
    song["vocalAudio"] = vocal_url
    song["audio"] = mix_url
    song["durationSec"] = mix_stats["duration_sec"]
    song["audioMode"] = "REAL SONG MODE — Approved Hindi Vocal Recording + Quiet Backing"
    song["updatedAt"] = ts
    save_manifest(manifest)

    return {
        "status": "approved",
        "song": song,
        "mix_stats": mix_stats,
        "decoder": decoder_used,
        "ffmpeg_available": is_ffmpeg_available(),
        "backup_filename": raw_backup_path.name,
    }


def update_song_lyric_timings(
    song_id: str,
    timings: list[dict[str, Any]],
    *,
    admin_pin: str | None,
) -> dict[str, Any]:
    """Allow administrator to mark start/end timestamps of each lyric line during review."""
    require_admin_pin(admin_pin)
    manifest = load_manifest()
    song = get_song_or_raise(manifest, song_id)
    if not isinstance(timings, list) or len(timings) != len(song.get("lyrics", [])):
        raise AudioProcessingError("Timings list length must match song lyrics length.")

    for idx, item in enumerate(timings):
        start_v = float(item["start"])
        end_v = float(item["end"])
        if start_v < 0 or end_v <= start_v:
            raise AudioProcessingError(f"Invalid timestamp range at line {idx + 1}: {start_v}..{end_v}")
        song["lyrics"][idx]["start"] = round(start_v, 2)
        song["lyrics"][idx]["end"] = round(end_v, 2)

    save_manifest(manifest)
    return {"status": "updated", "song": song}


def delete_song_vocal_recording(song_id: str, *, admin_pin: str | None) -> dict[str, Any]:
    """Delete test/approved vocal assets for a song and restore clean KARAOKE INSTRUMENTAL MODE."""
    require_admin_pin(admin_pin)
    manifest = load_manifest()
    song = get_song_or_raise(manifest, song_id)

    for raw_file in _safe_raw_backup_paths(song["id"]):
        raw_file.unlink(missing_ok=True)

    # Restore clean guide/backing only if previously overwritten, and reset real-vocal flags honestly
    backing_path = BACKING_DIR / f"{song['id']}.wav"
    mix_path = SONGS_DIR / f"{song['id']}.wav"
    if backing_path.exists():
        b_samples, _ = read_audio_mono_44k(backing_path)
        write_wav_pcm16(mix_path, b_samples, max_peak=0.45)
        song["durationSec"] = round(len(b_samples) / 44100.0, 2)

    song["hasRealVocal"] = False
    song["recordingStatus"] = "unrecorded"
    song["vocalAudio"] = None
    song["audioMode"] = f"KARAOKE INSTRUMENTAL MODE — Record Microphone or Import Real Vocal WAV"
    save_manifest(manifest)
    return {"status": "deleted", "song": song}
