"""Windows WinRT SpeechSynthesizer integration for Automatic Hindi Comedy Rap.

Communicates with the local Windows 10/11 WinRT runtime via `winrt_tts_helper.ps1`,
dynamically enumerates installed voices (never assuming fixed voices exist or silently
substituting English voices for Hindi), synthesizes each rap segment separately, aligns
lines to musical beat boundaries with deliberate comedy punchline pauses, and outputs
clean 44.1kHz vocal + beat stems with exact measured {start, end} segment timings.
"""

from __future__ import annotations

import json
import os
import platform
import shutil
import subprocess
import tempfile
import time
import uuid
from pathlib import Path
from typing import Any

import numpy as np

from backend.generate_audio_assets import _build_dance_track
from backend.services.audio_mixer_service import (
    TARGET_SAMPLE_RATE,
    apply_edge_fades,
    process_vocal_recording,
    read_audio_mono_44k,
    rms_level,
    write_wav_pcm16,
)

PROJECT_ROOT = Path(__file__).resolve().parent.parent.parent
HELPER_PS1 = Path(__file__).resolve().parent / "winrt_tts_helper.ps1"
RAP_SESSIONS_DIR = PROJECT_ROOT / "backend" / "tmp" / "rap_sessions"
MAX_SESSION_AGE_SEC = 3600


class WinRtUnavailableError(RuntimeError):
    """Raised when Windows WinRT SpeechSynthesis or requested Hindi voice is unavailable."""


def _find_powershell() -> str | None:
    return shutil.which("powershell") or shutil.which("powershell.exe")


def _find_espeak_ng() -> str | None:
    return shutil.which("espeak-ng") or shutil.which("espeak")


def get_winrt_compatibility() -> dict[str, Any]:
    """Inspect OS, Windows WinRT voices, or Linux espeak-ng Hindi/English fallback dynamically."""
    if platform.system() != "Windows":
        espeak_bin = _find_espeak_ng()
        if espeak_bin:
            voices = [
                {
                    "id": "espeak-hi",
                    "name": "Linux eSpeak-NG Hindi",
                    "language": "hi-IN",
                    "gender": "Neutral",
                },
                {
                    "id": "espeak-en",
                    "name": "Linux eSpeak-NG English",
                    "language": "en-US",
                    "gender": "Neutral",
                },
            ]
            return {
                "compatible": True,
                "engine": "espeak-ng",
                "os": platform.system(),
                "powershell_found": False,
                "espeak_found": True,
                "voices": voices,
                "hindi_voices": [voices[0]],
                "english_voices": [voices[1]],
                "hindi_available": True,
                "preferred_hindi_voice": voices[0],
                "reason": "Linux espeak-ng Hindi & English offline voice synthesis active.",
            }
        return {
            "compatible": False,
            "engine": "none",
            "os": platform.system(),
            "powershell_found": False,
            "espeak_found": False,
            "voices": [],
            "hindi_voices": [],
            "english_voices": [],
            "hindi_available": False,
            "reason": (
                "Linux runtime without espeak-ng: Mode A pre-generated 10 Hindi AI-synth songs remain active, "
                "and Mode B uses beat-synced text karaoke fallback (install espeak-ng via Docker for Hindi voice)."
            ),
        }

    ps_bin = _find_powershell()
    if not ps_bin or not HELPER_PS1.exists():
        return {
            "compatible": False,
            "os": "Windows",
            "powershell_found": bool(ps_bin),
            "voices": [],
            "hindi_voices": [],
            "english_voices": [],
            "hindi_available": False,
            "reason": "Windows PowerShell runtime or winrt_tts_helper.ps1 is missing.",
        }

    try:
        proc = subprocess.run(
            [ps_bin, "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", str(HELPER_PS1), "-List"],
            capture_output=True,
            text=True,
            encoding="utf-8",
            timeout=15,
        )
        if proc.returncode != 0:
            return {
                "compatible": False,
                "os": "Windows",
                "powershell_found": True,
                "voices": [],
                "hindi_voices": [],
                "english_voices": [],
                "hindi_available": False,
                "reason": (proc.stderr or "WinRT enumeration failed.").strip(),
            }
        raw_out = (proc.stdout or "[]").strip()
        voices = json.loads(raw_out) if raw_out else []
        if isinstance(voices, dict):
            voices = [voices]
    except Exception as exc:
        return {
            "compatible": False,
            "os": "Windows",
            "powershell_found": True,
            "voices": [],
            "hindi_voices": [],
            "english_voices": [],
            "hindi_available": False,
            "reason": f"WinRT check failed: {exc}",
        }

    hindi_voices = [v for v in voices if str(v.get("language", "")).lower().startswith("hi")]
    english_voices = [v for v in voices if str(v.get("language", "")).lower().startswith("en")]
    preferred_hindi = None
    for candidate_name in ("Microsoft Hemant", "Microsoft Kalpana"):
        match = next((v for v in hindi_voices if candidate_name.lower() in v["name"].lower()), None)
        if match:
            preferred_hindi = match
            break
    if not preferred_hindi and hindi_voices:
        preferred_hindi = hindi_voices[0]

    reason = ""
    if not hindi_voices:
        reason = (
            "No Hindi (hi-IN) Windows OneCore speech voice is installed on this PC. "
            "Install Hindi Text-to-Speech in Windows Settings -> Time & language -> Speech, "
            "and use text-karaoke / mic fallback meanwhile."
        )

    return {
        "compatible": True,
        "os": f"Windows {platform.release()}",
        "python": platform.python_version(),
        "powershell_found": True,
        "voices": voices,
        "hindi_voices": hindi_voices,
        "english_voices": english_voices,
        "hindi_available": len(hindi_voices) > 0,
        "preferred_hindi_voice": preferred_hindi,
        "reason": reason,
    }


def _trim_silence(samples: np.ndarray, threshold: float = 0.012, sr: int = TARGET_SAMPLE_RATE) -> np.ndarray:
    if len(samples) < 64:
        return samples
    above = np.where(np.abs(samples) > threshold)[0]
    if len(above) == 0:
        return samples[: int(sr * 0.2)]
    pad = int(sr * 0.03)
    start = max(0, int(above[0]) - pad)
    end = min(len(samples), int(above[-1]) + pad)
    return apply_edge_fades(samples[start:end], fade_sec=0.015, sr=sr)


def prune_old_rap_sessions(max_age_sec: int = MAX_SESSION_AGE_SEC) -> int:
    """Clean temporary comedy-rap audio directories older than max_age_sec."""
    if not RAP_SESSIONS_DIR.exists():
        return 0
    now = time.time()
    removed = 0
    for child in RAP_SESSIONS_DIR.iterdir():
        if child.is_dir():
            try:
                if now - child.stat().st_mtime > max_age_sec:
                    shutil.rmtree(child, ignore_errors=True)
                    removed += 1
            except OSError:
                pass
    return removed


def delete_rap_session(session_id: str) -> bool:
    safe_id = "".join(ch for ch in (session_id or "") if ch.isalnum() or ch in ("-", "_"))
    target = RAP_SESSIONS_DIR / safe_id
    if safe_id and target.exists() and target.is_dir():
        shutil.rmtree(target, ignore_errors=True)
        return True
    return False


def synthesize_rhythmic_comedy_rap(
    segments: list[dict[str, Any]],
    *,
    language: str = "hindi",
    voice_name: str | None = None,
    beat_style: str = "robot",
    bpm: float = 112.0,
) -> dict[str, Any]:
    """Synthesize spoken segments via Windows WinRT SpeechSynthesizer and sync to a rhythmic beat."""
    compat = get_winrt_compatibility()
    if not compat["compatible"]:
        raise WinRtUnavailableError(compat["reason"])

    lang = (language or "hindi").lower()
    needs_hindi_voice = lang in ("hindi", "hinglish", "kannada")
    if needs_hindi_voice and not compat["hindi_available"]:
        # Explicitly obey: NEVER silently substitute an English voice for Hindi lyrics
        raise WinRtUnavailableError(compat["reason"])

    candidate_voices = compat["hindi_voices"] if needs_hindi_voice else (compat["english_voices"] or compat["voices"])
    if not candidate_voices:
        raise WinRtUnavailableError("No compatible Windows speech voices available for the selected language.")

    selected_voice = None
    if voice_name:
        selected_voice = next((v for v in candidate_voices if v["name"] == voice_name), None)
        if not selected_voice and needs_hindi_voice:
            # Do not fall back to English when a specific non-English voice is requested for Hindi
            selected_voice = compat["preferred_hindi_voice"]
    if not selected_voice:
        selected_voice = compat["preferred_hindi_voice"] if needs_hindi_voice else candidate_voices[0]

    prune_old_rap_sessions()
    session_id = uuid.uuid4().hex[:12]
    session_dir = RAP_SESSIONS_DIR / session_id
    session_dir.mkdir(parents=True, exist_ok=True)

    with tempfile.TemporaryDirectory(prefix="winrt_rap_") as tmp_dir:
        tmp_path = Path(tmp_dir)
        batch_segments = []
        for idx, seg in enumerate(segments):
            speak_text = str(seg.get("speakText") or seg.get("text") or "").strip()
            if not speak_text:
                continue
            out_wav = tmp_path / f"seg_{idx:02d}.wav"
            batch_segments.append(
                {
                    "id": str(seg.get("id") or f"seg_{idx}"),
                    "role": str(seg.get("role") or "Verse"),
                    "displayText": str(seg.get("text") or speak_text),
                    "speakText": speak_text,
                    "rate": float(seg.get("rate", 1.08)),
                    "pitch": float(seg.get("pitch", 1.0)),
                    "pauseBeforeSec": float(seg.get("pauseBeforeSec", 0.16)),
                    "outPath": str(out_wav),
                }
            )

        if not batch_segments:
            raise WinRtUnavailableError("No spoken lyric lines provided to synthesize.")

        if compat.get("engine") == "espeak-ng":
            espeak_bin = _find_espeak_ng()
            assert espeak_bin is not None
            espeak_lang = "hi" if needs_hindi_voice else "en"
            for item in batch_segments:
                wpm = str(max(115, min(220, int(round(155 * float(item["rate"]))))))
                proc = subprocess.run(
                    [espeak_bin, "-v", espeak_lang, "-s", wpm, "-w", item["outPath"], item["speakText"]],
                    capture_output=True,
                    text=True,
                    encoding="utf-8",
                    timeout=20,
                )
                if proc.returncode != 0 or not Path(item["outPath"]).exists():
                    shutil.rmtree(session_dir, ignore_errors=True)
                    raise WinRtUnavailableError(f"espeak-ng synthesis failed: {proc.stderr.strip()}")
        else:
            ps_bin = _find_powershell()
            assert ps_bin is not None
            cfg_path = tmp_path / "batch_cfg.json"
            cfg_path.write_text(
                json.dumps(
                    {
                        "voiceName": selected_voice["name"],
                        "languagePrefix": "hi" if needs_hindi_voice else "en",
                        "segments": batch_segments,
                    },
                    ensure_ascii=False,
                ),
                encoding="utf-8",
            )

            proc = subprocess.run(
                [ps_bin, "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", str(HELPER_PS1), "-Batch", str(cfg_path)],
                capture_output=True,
                text=True,
                encoding="utf-8",
                timeout=45,
            )
            if proc.returncode != 0:
                shutil.rmtree(session_dir, ignore_errors=True)
                raise WinRtUnavailableError(f"WinRT synthesis failed: {(proc.stderr or proc.stdout).strip()}")

        # Measure real WAV length for every segment and place on musical beat grid!
        beat_sec = 60.0 / max(80.0, min(145.0, float(bpm)))
        eighth_sec = beat_sec * 0.5
        cursor_sec = beat_sec  # Give 1 clean beat of rhythmic intro before voice enters!

        timeline_segments: list[dict[str, Any]] = []
        segment_arrays: list[tuple[float, np.ndarray]] = []

        for seg in batch_segments:
            wav_file = Path(seg["outPath"])
            samples, _ = read_audio_mono_44k(wav_file)
            trimmed = _trim_silence(samples)
            processed = process_vocal_recording(trimmed, min_duration_sec=0.35)
            seg_dur = len(processed) / float(TARGET_SAMPLE_RATE)

            # Snap cursor cleanly to next eighth-note beat after comic pause
            raw_start = cursor_sec + seg["pauseBeforeSec"]
            snapped_start = round(raw_start / eighth_sec) * eighth_sec
            if snapped_start < cursor_sec + 0.08:
                snapped_start += eighth_sec

            actual_start = round(float(snapped_start), 3)
            actual_end = round(float(snapped_start + seg_dur), 3)

            segment_arrays.append((actual_start, processed))
            timeline_segments.append(
                {
                    "id": seg["id"],
                    "role": seg["role"],
                    "text": seg["displayText"],
                    "start": actual_start,
                    "end": actual_end,
                    "durationSec": round(seg_dur, 3),
                }
            )
            cursor_sec = actual_end + 0.14

    total_duration = round(max(6.0, cursor_sec + beat_sec * 1.5), 2)
    n_total = int(round(total_duration * TARGET_SAMPLE_RATE))

    vocal_track = np.zeros(n_total, dtype=np.float32)
    for start_sec, arr in segment_arrays:
        idx0 = int(round(start_sec * TARGET_SAMPLE_RATE))
        end0 = min(n_total, idx0 + len(arr))
        copy_n = end0 - idx0
        if copy_n > 0:
            vocal_track[idx0:end0] += arr[:copy_n]

    # Build fresh local backing beat (`robot` = crisp hip-hop, `bollywood` = desi comic rap)
    raw_beat = _build_dance_track(beat_style if beat_style in ("robot", "bollywood", "bhangra", "disco") else "robot", duration=total_duration)
    if len(raw_beat) > n_total:
        raw_beat = raw_beat[:n_total]
    elif len(raw_beat) < n_total:
        raw_beat = np.pad(raw_beat, (0, n_total - len(raw_beat)))

    # Duck backing cleanly quieter than spoken Hindi rap voice (-9 dB target ratio)
    v_active = vocal_track[np.abs(vocal_track) > 0.015]
    v_rms = max(0.08, rms_level(v_active if len(v_active) > 100 else vocal_track))
    b_rms = max(1e-5, rms_level(raw_beat))
    backing_track = np.clip(raw_beat * ((v_rms * 0.34) / b_rms), -0.38, 0.38).astype(np.float32)

    # Gentle beat duck during spoken syllables so Hindi pronunciation stays ultra clear
    win = int(TARGET_SAMPLE_RATE * 0.09)
    env = np.convolve(np.abs(vocal_track), np.ones(max(1, win), dtype=np.float32) / float(max(1, win)), mode="same")
    duck = 1.0 - np.clip(env / 0.22, 0.0, 0.38)
    backing_track = apply_edge_fades((backing_track * duck).astype(np.float32), fade_sec=0.06)

    mix_track = apply_edge_fades(vocal_track * 0.92 + backing_track, fade_sec=0.05)

    vocal_wav = session_dir / "vocal.wav"
    backing_wav = session_dir / "backing.wav"
    mix_wav = session_dir / "mix.wav"
    write_wav_pcm16(vocal_wav, vocal_track, max_peak=0.86)
    write_wav_pcm16(backing_wav, backing_track, max_peak=0.40)
    write_wav_pcm16(mix_wav, mix_track, max_peak=0.88)

    return {
        "sessionId": session_id,
        "voiceUsed": selected_voice,
        "hindiVoicesAvailable": compat["hindi_voices"],
        "isSpokenRap": True,
        "modeLabel": "HINDI COMEDY RAP / SPOKEN RHYTHMIC PERFORMANCE",
        "durationSec": total_duration,
        "vocalUrl": f"/api/sing/rap/session/{session_id}/vocal.wav",
        "backingUrl": f"/api/sing/rap/session/{session_id}/backing.wav",
        "mixUrl": f"/api/sing/rap/session/{session_id}/mix.wav",
        "segments": timeline_segments,
        "stats": {
            "voice_rms": round(v_rms, 4),
            "backing_rms": round(rms_level(backing_track), 4),
            "sample_rate": TARGET_SAMPLE_RATE,
        },
    }
