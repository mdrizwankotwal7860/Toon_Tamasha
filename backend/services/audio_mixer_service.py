"""Local zero-cost audio mastering, validation, noise reduction, and backing ducking service.

Uses local FFmpeg when available on PATH for multi-format decoding and gentle filtering,
or SciPy + NumPy 44.1kHz PCM DSP for lossless WAV uploads without paid APIs.
"""

from __future__ import annotations

import shutil
import subprocess
import tempfile
import wave
from pathlib import Path
from typing import Any

import numpy as np
from scipy import signal

TARGET_SAMPLE_RATE = 44100
MAX_VOCAL_FILE_BYTES = 20 * 1024 * 1024
MIN_VOCAL_DURATION_SEC = 1.5
MAX_VOCAL_DURATION_SEC = 180.0
ALLOWED_AUDIO_EXTENSIONS = {".wav", ".mp3", ".webm", ".ogg", ".m4a"}


class AudioProcessingError(ValueError):
    """Raised when an uploaded audio file fails validation, duration, or decoding."""


def is_ffmpeg_available() -> bool:
    return shutil.which("ffmpeg") is not None


def validate_audio_bytes(filename: str, data: bytes) -> str:
    """Validate uploaded audio file extension, size, and magic header bytes."""
    if not data:
        raise AudioProcessingError("Uploaded audio file is empty.")
    if len(data) > MAX_VOCAL_FILE_BYTES:
        raise AudioProcessingError("Uploaded audio exceeds the 20 MB maximum limit.")

    ext = Path(filename or "recording.wav").suffix.lower()
    if ext not in ALLOWED_AUDIO_EXTENSIONS:
        raise AudioProcessingError(f"Unsupported audio format '{ext}'. Allowed: WAV, MP3, WEBM, OGG, M4A.")

    head = data[:16]
    if ext == ".wav" and not (head[:4] == b"RIFF" and head[8:12] == b"WAVE"):
        raise AudioProcessingError("Invalid WAV header signature.")
    if ext == ".webm" and not head.startswith(b"\x1a\x45\xdf\xa3"):
        raise AudioProcessingError("Invalid WebM audio container header.")
    if ext == ".ogg" and not head.startswith(b"OggS"):
        raise AudioProcessingError("Invalid OGG audio header.")
    return ext


def read_audio_mono_44k(path: Path) -> tuple[np.ndarray, str]:
    """Read WAV natively or decode MP3/WEBM/OGG/M4A via FFmpeg if installed.

    Returns `(float32 mono samples at 44100Hz, decoder_used)`.
    """
    ext = path.suffix.lower()
    temp_wav: Path | None = None
    wav_path = path
    decoder = "python-wave"

    if ext != ".wav":
        ffmpeg_bin = shutil.which("ffmpeg")
        if ffmpeg_bin is None:
            raise AudioProcessingError(
                f"FFmpeg is not installed on this computer to decode '{ext}' files on the server. "
                "Please record directly in the Studio (which sends uncompressed WAV) or upload a WAV file, "
                "or install FFmpeg and add it to PATH."
            )
        tmp = tempfile.NamedTemporaryFile(suffix=".wav", delete=False)
        tmp.close()
        temp_wav = Path(tmp.name)
        proc = subprocess.run(
            [ffmpeg_bin, "-y", "-i", str(path), "-ac", "1", "-ar", str(TARGET_SAMPLE_RATE), str(temp_wav)],
            capture_output=True,
            text=True,
            timeout=60,
        )
        if proc.returncode != 0 or not temp_wav.exists():
            temp_wav.unlink(missing_ok=True)
            raise AudioProcessingError("FFmpeg failed to decode the uploaded audio file.")
        wav_path = temp_wav
        decoder = "ffmpeg"

    try:
        with wave.open(str(wav_path), "rb") as wf:
            channels = wf.getnchannels()
            sampwidth = wf.getsampwidth()
            sr = wf.getframerate()
            frames = wf.readframes(wf.getnframes())
    except wave.Error as exc:
        raise AudioProcessingError(f"Unable to read PCM WAV data: {exc}") from exc
    finally:
        if temp_wav and temp_wav.exists():
            temp_wav.unlink(missing_ok=True)

    if sampwidth == 2:
        data = np.frombuffer(frames, dtype=np.int16).astype(np.float32) / 32768.0
    elif sampwidth == 1:
        data = (np.frombuffer(frames, dtype=np.uint8).astype(np.float32) - 128.0) / 128.0
    elif sampwidth == 4:
        data = np.frombuffer(frames, dtype=np.int32).astype(np.float32) / 2147483648.0
    else:
        raise AudioProcessingError(f"Unsupported WAV bit depth ({sampwidth * 8}-bit).")

    if channels > 1:
        data = data.reshape(-1, channels).mean(axis=1)

    if sr != TARGET_SAMPLE_RATE and len(data) > 0:
        out_len = max(1, int(round(len(data) * (TARGET_SAMPLE_RATE / float(sr)))))
        data = signal.resample(data, out_len).astype(np.float32)

    return data.astype(np.float32), decoder


def rms_level(samples: np.ndarray) -> float:
    if len(samples) == 0:
        return 0.0
    return float(np.sqrt(np.mean(np.square(samples.astype(np.float64)))))


def apply_edge_fades(samples: np.ndarray, fade_sec: float = 0.04, sr: int = TARGET_SAMPLE_RATE) -> np.ndarray:
    n_fade = min(len(samples) // 4, max(8, int(sr * fade_sec)))
    if n_fade <= 1 or len(samples) < 4:
        return samples.astype(np.float32)
    out = samples.astype(np.float32).copy()
    ramp = np.linspace(0.0, 1.0, n_fade, dtype=np.float32)
    out[:n_fade] *= ramp
    out[-n_fade:] *= ramp[::-1]
    return out


def write_wav_pcm16(path: Path, samples: np.ndarray, sr: int = TARGET_SAMPLE_RATE, max_peak: float = 0.88) -> None:
    """Write mono 16-bit PCM WAV with soft fades and guaranteed non-clipping peak."""
    path.parent.mkdir(parents=True, exist_ok=True)
    clean = apply_edge_fades(samples, fade_sec=0.04, sr=sr)
    peak = float(np.max(np.abs(clean)))
    if peak > max_peak and peak > 1e-6:
        clean = clean * (max_peak / peak)
    pcm = np.clip(clean * 32767.0, -32768, 32767).astype(np.int16)
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(pcm.tobytes())


def process_vocal_recording(
    raw_samples: np.ndarray,
    sr: int = TARGET_SAMPLE_RATE,
    min_duration_sec: float = MIN_VOCAL_DURATION_SEC,
) -> np.ndarray:
    """Clean mic rumble, softly reduce hiss, gently normalize voice without crushing dynamics."""
    duration = len(raw_samples) / float(sr)
    if duration < min_duration_sec:
        raise AudioProcessingError(
            f"Recording is too short ({duration:.1f}s). Minimum duration is {min_duration_sec:.1f}s."
        )
    if duration > MAX_VOCAL_DURATION_SEC:
        raise AudioProcessingError(f"Recording exceeds {MAX_VOCAL_DURATION_SEC:.0f}s maximum.")

    centered = raw_samples - float(np.mean(raw_samples))
    if rms_level(centered) < 0.004:
        raise AudioProcessingError("Recording is nearly silent. Please sing closer to your microphone and retry.")

    # Gentle high-pass (85 Hz) for breath pop / rumble cleanup without hurting vocal warmth
    b_hp, a_hp = signal.butter(2, 85.0 / (sr * 0.5), btype="high")
    cleaned = signal.lfilter(b_hp, a_hp, centered)

    # Gentle low-pass (13.5 kHz) reduces harsh hiss without dulling clarity
    b_lp, a_lp = signal.butter(2, min(0.95, 13500.0 / (sr * 0.5)), btype="low")
    cleaned = signal.lfilter(b_lp, a_lp, cleaned)

    # Mild speech/vocal intelligibility presence boost around 2.8 kHz
    b_pres, a_pres = signal.butter(2, [2200.0 / (sr * 0.5), 4600.0 / (sr * 0.5)], btype="band")
    enhanced = cleaned + 0.18 * signal.lfilter(b_pres, a_pres, cleaned)

    # Gentle loudness target (~0.18 RMS) capped cleanly below clipping (0.86 peak)
    cur_rms = max(1e-5, rms_level(enhanced))
    cur_peak = max(1e-5, float(np.max(np.abs(enhanced))))
    target_rms = 0.18
    gain = min(target_rms / cur_rms, 0.86 / cur_peak)
    normalized = (enhanced * gain).astype(np.float32)
    return apply_edge_fades(normalized, fade_sec=0.05, sr=sr)


def mix_vocal_and_backing(
    vocal_samples: np.ndarray,
    backing_path: Path,
    vocal_gain: float = 1.0,
    music_gain: float = 0.38,
) -> tuple[np.ndarray, np.ndarray, dict[str, Any]]:
    """Align backing track to vocal length, duck backing clearly quieter than vocals, and prevent clipping."""
    n_voc = len(vocal_samples)
    if backing_path.exists():
        backing_raw, _ = read_audio_mono_44k(backing_path)
    else:
        backing_raw = np.zeros(n_voc, dtype=np.float32)

    if len(backing_raw) == 0:
        backing_raw = np.zeros(n_voc, dtype=np.float32)

    # Loop/tile backing cleanly if the user's vocal recording runs longer than the base backing stem
    if len(backing_raw) < n_voc:
        reps = int(np.ceil(n_voc / float(len(backing_raw))))
        backing_aligned = np.tile(backing_raw, reps)[:n_voc]
    else:
        backing_aligned = backing_raw[:n_voc]

    backing_aligned = apply_edge_fades(backing_aligned, fade_sec=0.08, sr=TARGET_SAMPLE_RATE)

    # Envelope-aware ducking: lower backing slightly more while voice is actively singing
    win = int(TARGET_SAMPLE_RATE * 0.12)
    abs_v = np.abs(vocal_samples)
    kernel = np.ones(max(1, win), dtype=np.float32) / float(max(1, win))
    env = np.convolve(abs_v, kernel, mode="same")
    duck_curve = 1.0 - np.clip(env / 0.25, 0.0, 0.35)

    v_rms = max(0.05, rms_level(vocal_samples))
    b_rms = max(1e-5, rms_level(backing_aligned))
    # Force backing track strictly quieter (~ -8.5 dB RMS relative to vocal before ducking)
    target_backing_rms = v_rms * 0.38 * music_gain
    ducked_backing = backing_aligned * (target_backing_rms / b_rms) * duck_curve
    ducked_backing = np.clip(ducked_backing, -0.45, 0.45).astype(np.float32)

    combined = (vocal_samples * vocal_gain) + ducked_backing
    c_peak = float(np.max(np.abs(combined)))
    if c_peak > 0.88:
        combined = combined * (0.88 / c_peak)
    combined = apply_edge_fades(combined, fade_sec=0.05, sr=TARGET_SAMPLE_RATE)

    stats = {
        "sample_rate": TARGET_SAMPLE_RATE,
        "duration_sec": round(n_voc / float(TARGET_SAMPLE_RATE), 2),
        "vocal_rms": round(rms_level(vocal_samples), 4),
        "backing_rms": round(rms_level(ducked_backing), 4),
        "mix_peak": round(float(np.max(np.abs(combined))), 4),
    }
    return ducked_backing, combined.astype(np.float32), stats
