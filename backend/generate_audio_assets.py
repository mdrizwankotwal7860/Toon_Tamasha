"""Generate original zero-cost local 44.1kHz WAV audio assets & master real team vocals for Toon Tamasha.

Creates:
- 6 dance beats in frontend/assets/audio/dance/
- 10 comedy karaoke backing stems + vocal stems in frontend/assets/audio/songs/
  * If genuine human vocal recordings exist in frontend/assets/audio/songs/raw_vocals/<song_id>.wav (or .mp3/.ogg/.flac when ffmpeg is available),
    applies high-pass noise/rumble cleanup, subtle vocal clarity shelf EQ, safe loudness normalization without over-compression,
    ducks backing music strictly quieter (-8 dB RMS below vocal), marks hasRealVocal=True, and updates lyrics.json durationSec.
  * Otherwise generates clean 44.1kHz backing instrumentals + quiet melodic karaoke guide stems (honestly marked hasRealVocal=False).
- 11 cartoon & cricket/superhero SFX in frontend/assets/audio/sfx/
"""

from __future__ import annotations

import json
import shutil
import subprocess
import tempfile
import wave
from pathlib import Path

import numpy as np
from scipy import signal

SAMPLE_RATE = 44100
ROOT_DIR = Path(__file__).resolve().parent.parent
AUDIO_DIR = ROOT_DIR / "frontend" / "assets" / "audio"
DANCE_DIR = AUDIO_DIR / "dance"
SONGS_DIR = AUDIO_DIR / "songs"
RAW_VOCALS_DIR = SONGS_DIR / "raw_vocals"
SFX_DIR = AUDIO_DIR / "sfx"


def _apply_edge_fades(samples: np.ndarray, fade_sec: float = 0.04, sr: int = SAMPLE_RATE) -> np.ndarray:
    """Apply smooth edge fades to eliminate start/end clicks and sudden cuts."""
    n_fade = min(len(samples) // 4, max(8, int(sr * fade_sec)))
    if n_fade <= 1 or len(samples) < 4:
        return samples.astype(np.float32)
    out = samples.astype(np.float32).copy()
    ramp = np.linspace(0.0, 1.0, n_fade, dtype=np.float32)
    out[:n_fade] *= ramp
    out[-n_fade:] *= ramp[::-1]
    return out


def _write_wav(path: Path, samples: np.ndarray, sr: int = SAMPLE_RATE, target_peak: float = 0.86) -> None:
    """Safely fade edges, normalize below target_peak without clipping, and write mono 16-bit PCM WAV."""
    path.parent.mkdir(parents=True, exist_ok=True)
    clean = _apply_edge_fades(samples, fade_sec=0.04, sr=sr)
    peak = float(np.max(np.abs(clean)))
    if peak > 1e-6:
        clean = clean / peak * target_peak
    pcm = np.clip(clean * 32767.0, -32768, 32767).astype(np.int16)
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(pcm.tobytes())


def _read_audio_mono(path: Path, target_sr: int = SAMPLE_RATE) -> np.ndarray:
    """Read a WAV (or non-WAV via ffmpeg if present) file into float32 mono samples."""
    wav_path = path
    temp_wav: Path | None = None
    if path.suffix.lower() != ".wav":
        ffmpeg_bin = shutil.which("ffmpeg")
        if not ffmpeg_bin:
            raise RuntimeError(f"FFmpeg required to decode non-WAV vocal asset: {path.name}")
        tmp = tempfile.NamedTemporaryFile(suffix=".wav", delete=False)
        tmp.close()
        temp_wav = Path(tmp.name)
        subprocess.run(
            [ffmpeg_bin, "-y", "-i", str(path), "-ac", "1", "-ar", str(target_sr), str(temp_wav)],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        wav_path = temp_wav

    try:
        with wave.open(str(wav_path), "rb") as wf:
            channels = wf.getnchannels()
            sampwidth = wf.getsampwidth()
            sr = wf.getframerate()
            frames = wf.readframes(wf.getnframes())
    finally:
        if temp_wav and temp_wav.exists():
            temp_wav.unlink(missing_ok=True)

    if sampwidth == 2:
        data = np.frombuffer(frames, dtype=np.int16).astype(np.float32) / 32768.0
    elif sampwidth == 1:
        data = (np.frombuffer(frames, dtype=np.uint8).astype(np.float32) - 128.0) / 128.0
    else:
        data = np.frombuffer(frames, dtype=np.int32).astype(np.float32) / 2147483648.0

    if channels > 1:
        data = data.reshape(-1, channels).mean(axis=1)

    if sr != target_sr and len(data) > 0:
        num_out = max(1, int(round(len(data) * (target_sr / float(sr)))))
        data = signal.resample(data, num_out).astype(np.float32)
    return data


def _master_vocal_stem(raw: np.ndarray, sr: int = SAMPLE_RATE) -> np.ndarray:
    """Clean rumble, enhance vocal clarity mildly without over-compressing, and leave healthy headroom."""
    if len(raw) < 16:
        return raw.astype(np.float32)
    centered = raw - float(np.mean(raw))
    # High-pass at 85 Hz removes mic handling / plosive rumble
    b_hp, a_hp = signal.butter(2, 85.0 / (sr * 0.5), btype="high")
    cleaned = signal.lfilter(b_hp, a_hp, centered)
    # Gentle vocal consonant clarity presence around 2.8 kHz (+22% parallel band)
    b_pres, a_pres = signal.butter(2, [2200.0 / (sr * 0.5), 4800.0 / (sr * 0.5)], btype="band")
    present = cleaned + 0.22 * signal.lfilter(b_pres, a_pres, cleaned)
    peak = float(np.max(np.abs(present)))
    if peak > 1e-6:
        present = present / peak * 0.86
    return _apply_edge_fades(present, fade_sec=0.05, sr=sr)


def _rms(samples: np.ndarray) -> float:
    if len(samples) == 0:
        return 0.0
    return float(np.sqrt(np.mean(np.square(samples.astype(np.float64)))))


def _midi_to_hz(midi_note: float) -> float:
    return 440.0 * (2.0 ** ((midi_note - 69.0) / 12.0))


def _env_adsr(n: int, a: float = 0.02, d: float = 0.08, s: float = 0.65, r: float = 0.12) -> np.ndarray:
    if n <= 4:
        return np.ones(n, dtype=np.float32)
    na = max(1, int(n * a))
    nd = max(1, int(n * d))
    nr = max(1, int(n * r))
    ns = max(0, n - na - nd - nr)
    parts = [
        np.linspace(0.0, 1.0, na, dtype=np.float32),
        np.linspace(1.0, s, nd, dtype=np.float32),
        np.full(ns, s, dtype=np.float32),
        np.linspace(s, 0.0, nr, dtype=np.float32),
    ]
    env = np.concatenate(parts)
    if len(env) > n:
        return env[:n]
    if len(env) < n:
        return np.pad(env, (0, n - len(env)))
    return env


def _add_at(buf: np.ndarray, start_sec: float, clip: np.ndarray, gain: float = 1.0) -> None:
    idx = int(round(start_sec * SAMPLE_RATE))
    if idx >= len(buf) or idx + len(clip) <= 0:
        return
    src_start = max(0, -idx)
    dst_start = max(0, idx)
    copy_len = min(len(clip) - src_start, len(buf) - dst_start)
    if copy_len > 0:
        buf[dst_start : dst_start + copy_len] += clip[src_start : src_start + copy_len] * gain


def _kick(duration: float = 0.22, f_start: float = 135.0, f_end: float = 44.0) -> np.ndarray:
    n = int(SAMPLE_RATE * duration)
    t = np.linspace(0.0, duration, n, endpoint=False)
    freq = f_end + (f_start - f_end) * np.exp(-t * 24.0)
    phase = 2.0 * np.pi * np.cumsum(freq) / SAMPLE_RATE
    body = np.sin(phase) * np.exp(-t * 14.0)
    click = np.sin(2.0 * np.pi * 1200.0 * t) * np.exp(-t * 120.0) * 0.25
    return (body + click).astype(np.float32)


def _dhol(duration: float = 0.28, accent: bool = False) -> np.ndarray:
    n = int(SAMPLE_RATE * duration)
    t = np.linspace(0.0, duration, n, endpoint=False)
    base = 110.0 if not accent else 155.0
    freq = 62.0 + base * np.exp(-t * 18.0)
    phase = 2.0 * np.pi * np.cumsum(freq) / SAMPLE_RATE
    bass = np.sin(phase) * np.exp(-t * 10.5)
    slap = np.sin(2.0 * np.pi * 410.0 * t) * np.exp(-t * 28.0) * (0.55 if accent else 0.2)
    rng = np.random.default_rng(7)
    skin = rng.normal(0, 1, n) * np.exp(-t * 45.0) * (0.35 if accent else 0.12)
    return (bass + slap + skin).astype(np.float32)


def _snare(duration: float = 0.16, seed: int = 11) -> np.ndarray:
    n = int(SAMPLE_RATE * duration)
    t = np.linspace(0.0, duration, n, endpoint=False)
    rng = np.random.default_rng(seed)
    noise = rng.normal(0, 1, n) * np.exp(-t * 22.0)
    tone = np.sin(2.0 * np.pi * 195.0 * t) * np.exp(-t * 26.0) * 0.55
    return (noise * 0.65 + tone).astype(np.float32)


def _hihat(duration: float = 0.07, open_hat: bool = False) -> np.ndarray:
    n = int(SAMPLE_RATE * duration)
    t = np.linspace(0.0, duration, n, endpoint=False)
    rng = np.random.default_rng(31)
    noise = rng.normal(0, 1, n)
    b, a = signal.butter(2, 4200.0 / (SAMPLE_RATE * 0.5), btype="high")
    filtered = signal.lfilter(b, a, noise)
    decay = 16.0 if open_hat else 58.0
    return (filtered * np.exp(-t * decay) * 0.45).astype(np.float32)


def _synth_note(
    midi: float,
    duration: float,
    wave_type: str = "saw",
    cutoff: float = 2800.0,
    vibrato_hz: float = 0.0,
) -> np.ndarray:
    n = max(16, int(SAMPLE_RATE * duration))
    t = np.linspace(0.0, duration, n, endpoint=False)
    f0 = _midi_to_hz(midi)
    if vibrato_hz > 0:
        freq = f0 * (1.0 + 0.012 * np.sin(2.0 * np.pi * vibrato_hz * t))
        phase = 2.0 * np.pi * np.cumsum(freq) / SAMPLE_RATE
    else:
        phase = 2.0 * np.pi * f0 * t

    if wave_type == "sine":
        raw = np.sin(phase)
    elif wave_type == "square":
        raw = np.sign(np.sin(phase)) * 0.7 + 0.3 * np.sin(phase)
    elif wave_type == "pluck":
        raw = (
            0.55 * np.sin(phase)
            + 0.3 * np.sin(2.0 * phase)
            + 0.15 * np.sin(3.0 * phase)
        ) * np.exp(-t * 6.5)
    elif wave_type == "tuba":
        raw = 0.65 * np.sin(phase) + 0.35 * np.sin(2.0 * phase) + 0.15 * np.sin(3.0 * phase)
    else:
        saw1 = 2.0 * ((phase / (2.0 * np.pi)) % 1.0) - 1.0
        saw2 = 2.0 * (((phase * 1.004) / (2.0 * np.pi)) % 1.0) - 1.0
        raw = 0.5 * (saw1 + saw2)

    if cutoff < SAMPLE_RATE * 0.45:
        b, a = signal.butter(2, min(0.95, cutoff / (SAMPLE_RATE * 0.5)), btype="low")
        raw = signal.lfilter(b, a, raw)

    return (raw * _env_adsr(n)).astype(np.float32)


def _build_dance_track(style: str, duration: float = 16.0) -> np.ndarray:
    n = int(SAMPLE_RATE * duration)
    buf = np.zeros(n, dtype=np.float32)

    if style == "bollywood":
        bpm = 128.0
        step = 60.0 / bpm / 2.0
        scale = [60, 61, 64, 65, 67, 68, 71, 72]
        melody = [0, 2, 4, 5, 4, 2, 1, 0, 4, 5, 7, 5, 4, 2, 1, 0]
        bass = [36, 36, 43, 36, 37, 37, 43, 36]
        t = 0.0
        idx = 0
        while t < duration - 0.1:
            if idx % 2 == 0:
                _add_at(buf, t, _dhol(0.25, accent=(idx % 4 == 2)), 0.85)
            else:
                _add_at(buf, t, _hihat(0.06), 0.4)
            if idx % 4 == 2:
                _add_at(buf, t, _snare(0.14), 0.55)
            m_note = scale[melody[idx % len(melody)]]
            _add_at(buf, t, _synth_note(m_note, step * 0.9, "saw", cutoff=3400.0, vibrato_hz=5.0), 0.34)
            b_note = bass[(idx // 2) % len(bass)]
            if idx % 2 == 0:
                _add_at(buf, t, _synth_note(b_note, step * 1.6, "tuba", cutoff=800.0), 0.48)
            t += step
            idx += 1

    elif style == "bhangra":
        bpm = 136.0
        step = 60.0 / bpm / 2.0
        tumbi_notes = [62, 62, 65, 67, 65, 62, 60, 62, 67, 69, 70, 69, 67, 65, 64, 62]
        t = 0.0
        idx = 0
        while t < duration - 0.1:
            if idx % 4 in (0, 2, 3):
                _add_at(buf, t, _dhol(0.24, accent=(idx % 4 == 2)), 0.92 if idx % 4 != 3 else 0.6)
            if idx % 4 == 2:
                _add_at(buf, t, _snare(0.12), 0.65)
            _add_at(buf, t, _synth_note(tumbi_notes[idx % len(tumbi_notes)], step * 0.88, "pluck", cutoff=4500.0), 0.52)
            if idx % 4 == 0:
                _add_at(buf, t, _synth_note(38, step * 1.8, "tuba", cutoff=700.0), 0.5)
            t += step
            idx += 1

    elif style == "robot":
        bpm = 118.0
        step = 60.0 / bpm / 4.0
        arp = [48, 60, 55, 60, 51, 63, 58, 63, 46, 58, 53, 58, 43, 55, 50, 55]
        t = 0.0
        idx = 0
        while t < duration - 0.08:
            if idx % 4 == 0:
                _add_at(buf, t, _kick(0.2, 160.0, 48.0), 0.9)
            if idx % 8 == 4:
                _add_at(buf, t, _snare(0.15), 0.7)
            if idx % 2 == 1:
                _add_at(buf, t, _hihat(0.05), 0.45)
            _add_at(buf, t, _synth_note(arp[idx % len(arp)], step * 0.72, "square", cutoff=2200.0), 0.34)
            if idx % 4 == 0:
                _add_at(buf, t, _synth_note(arp[idx % len(arp)] - 12, step * 3.0, "saw", cutoff=950.0), 0.4)
            t += step
            idx += 1

    elif style == "disco":
        bpm = 122.0
        step = 60.0 / bpm / 2.0
        bassline = [45, 57, 45, 57, 48, 60, 48, 60, 50, 62, 50, 62, 43, 55, 45, 57]
        chords = [[69, 72, 76], [72, 76, 79], [74, 77, 81], [67, 71, 74]]
        t = 0.0
        idx = 0
        while t < duration - 0.1:
            if idx % 2 == 0:
                _add_at(buf, t, _kick(0.2, 125.0, 46.0), 0.9)
            else:
                _add_at(buf, t, _hihat(0.09, open_hat=True), 0.5)
            if idx % 4 == 2:
                _add_at(buf, t, _snare(0.15), 0.65)
            _add_at(buf, t, _synth_note(bassline[idx % len(bassline)], step * 0.85, "saw", cutoff=1400.0), 0.52)
            if idx % 4 == 0:
                chord = chords[(idx // 4) % len(chords)]
                for note in chord:
                    _add_at(buf, t, _synth_note(note, step * 1.4, "saw", cutoff=3200.0), 0.2)
            t += step
            idx += 1

    elif style == "funny":
        bpm = 130.0
        step = 60.0 / bpm / 2.0
        oompah = [36, 48, 43, 48, 38, 50, 43, 47]
        quirky = [72, 76, 79, 76, 74, 71, 69, 67, 72, 75, 76, 84, 83, 79, 76, 72]
        t = 0.0
        idx = 0
        while t < duration - 0.1:
            if idx % 2 == 0:
                _add_at(buf, t, _synth_note(oompah[(idx // 2) % len(oompah)], step * 1.4, "tuba", cutoff=750.0), 0.6)
            if idx % 4 == 2:
                _add_at(buf, t, _snare(0.1), 0.45)
            _add_at(buf, t, _synth_note(quirky[idx % len(quirky)], step * 0.6, "pluck", cutoff=3800.0), 0.45)
            if idx % 16 == 12:
                sn = int(SAMPLE_RATE * (step * 2.5))
                st = np.linspace(0.0, step * 2.5, sn, endpoint=False)
                sf = 520.0 + 720.0 * np.sin(np.pi * st / (step * 2.5))
                slide = np.sin(2.0 * np.pi * np.cumsum(sf) / SAMPLE_RATE) * _env_adsr(sn)
                _add_at(buf, t, slide.astype(np.float32), 0.32)
            t += step
            idx += 1

    else:
        bpm = 72.0
        step = 60.0 / bpm
        chords = [[48, 55, 60, 64], [45, 52, 57, 60], [41, 48, 53, 57], [43, 50, 55, 59]]
        t = 0.0
        idx = 0
        while t < duration - 0.2:
            if idx % 2 == 0:
                _add_at(buf, t, _kick(0.45, 95.0, 36.0), 0.95)
            else:
                _add_at(buf, t, _snare(0.28), 0.45)
            if idx % 4 == 0:
                chord = chords[(idx // 4) % len(chords)]
                for note in chord:
                    _add_at(buf, t, _synth_note(note, step * 3.8, "saw", cutoff=1200.0, vibrato_hz=2.5), 0.26)
            _add_at(buf, t, _synth_note(72 + (idx % 4) * 2, step * 0.9, "sine", vibrato_hz=4.0), 0.3)
            t += step
            idx += 1

    return buf


def _melody_guide_note(midi: float, duration: float) -> np.ndarray:
    """Warm flute/synth melody guide note cleanly matched to karaoke phrase timings."""
    n = max(16, int(SAMPLE_RATE * duration))
    t = np.linspace(0.0, duration, n, endpoint=False)
    f0 = _midi_to_hz(midi)
    vibrato = 1.0 + 0.01 * np.sin(2.0 * np.pi * 5.0 * t)
    phase = 2.0 * np.pi * np.cumsum(f0 * vibrato) / SAMPLE_RATE
    raw = 0.65 * np.sin(phase) + 0.25 * np.sin(2.0 * phase) + 0.1 * np.sin(3.0 * phase)
    return (raw * _env_adsr(n, a=0.05, d=0.1, s=0.72, r=0.18)).astype(np.float32)


def _find_raw_vocal_file(song_id: str) -> Path | None:
    if not RAW_VOCALS_DIR.exists():
        return None
    for ext in (".wav", ".mp3", ".ogg", ".flac", ".m4a"):
        candidate = RAW_VOCALS_DIR / f"{song_id}{ext}"
        if candidate.exists():
            return candidate
    return None


def _build_karaoke_stems(song: dict, idx_seed: int = 0) -> tuple[np.ndarray, np.ndarray, np.ndarray, bool, float]:
    """Create balanced 44.1kHz Backing Music + Vocal Lead stems and Combined Mix.

    Always keeps backing music strictly quieter in RMS than the vocal/guide channel.
    """
    perf = song.get("performanceMode", "bollywood_comedy")
    style_map = {
        "bollywood_comedy": "bollywood",
        "funny_rap": "robot",
        "sad_comedy": "slowmotion",
        "desi_celebration": "bhangra",
        "romantic_comedy": "disco",
        "kannada_hindi_mix": "bhangra",
    }

    raw_vocal_path = _find_raw_vocal_file(song["id"])
    has_real_vocal = False
    if raw_vocal_path is not None:
        raw_vocal = _read_audio_mono(raw_vocal_path, target_sr=SAMPLE_RATE)
        vocal_lead = _master_vocal_stem(raw_vocal, sr=SAMPLE_RATE)
        duration = max(4.0, len(vocal_lead) / float(SAMPLE_RATE))
        n = len(vocal_lead)
        has_real_vocal = True
    else:
        duration = float(song.get("durationSec", 18.0))
        n = int(SAMPLE_RATE * duration)
        scales = [
            [60, 62, 64, 67, 69, 67, 64, 62],
            [62, 65, 67, 69, 72, 69, 67, 65],
            [60, 63, 65, 67, 70, 67, 65, 63],
            [64, 67, 69, 71, 72, 71, 69, 67],
        ]
        base_phrase = scales[idx_seed % len(scales)]
        vocal_lead = np.zeros(n, dtype=np.float32)
        for phrase_idx, item in enumerate(song["lyrics"]):
            t_start = float(item.get("start", item.get("t", phrase_idx * 4.0)))
            t_end = float(item.get("end", t_start + 3.4))
            phrase_dur = max(0.8, t_end - t_start)
            note_count = 6 if perf != "funny_rap" else 8
            step = phrase_dur / note_count
            for k in range(note_count):
                note = base_phrase[(k + phrase_idx * 2) % len(base_phrase)]
                if perf == "sad_comedy":
                    note -= 2
                elif perf == "funny_rap":
                    note = 55 + ((k + phrase_idx) % 4) * 2
                _add_at(vocal_lead, t_start + k * step, _melody_guide_note(note, step * 0.8), 0.78)
        vocal_lead = _apply_edge_fades(vocal_lead, fade_sec=0.05)

    # Render backing track and scale backing RMS strictly below vocal RMS (~ -8 dB)
    backing_raw = _build_dance_track(style_map.get(perf, "bollywood"), duration=duration)
    if len(backing_raw) > n:
        backing_raw = backing_raw[:n]
    elif len(backing_raw) < n:
        backing_raw = np.pad(backing_raw, (0, n - len(backing_raw)))
    backing_raw = _apply_edge_fades(backing_raw, fade_sec=0.05)

    v_rms = max(0.05, _rms(vocal_lead))
    b_rms = max(1e-5, _rms(backing_raw))
    target_backing_rms = v_rms * 0.42  # Backing stays clearly quieter than lead vocal!
    backing = np.clip(backing_raw * (target_backing_rms / b_rms), -0.45, 0.45).astype(np.float32)

    combined = _apply_edge_fades(backing * 0.65 + vocal_lead * 0.92, fade_sec=0.05)
    c_peak = float(np.max(np.abs(combined)))
    if c_peak > 0.86:
        combined = (combined / c_peak * 0.86).astype(np.float32)
    return backing, vocal_lead, combined, has_real_vocal, round(duration, 2)


def _build_sfx_assets() -> None:
    """Create crisp slapstick cartoon sound effects for Punch, Cricket & Superhero."""
    n = int(SAMPLE_RATE * 0.35)
    t = np.linspace(0.0, 0.35, n, endpoint=False)
    rng = np.random.default_rng(101)
    whoosh = rng.normal(0, 1, n) * np.exp(-np.abs(t - 0.04) * 35.0) * 0.55
    thump = np.sin(2.0 * np.pi * np.cumsum(50.0 + 180.0 * np.exp(-t * 32.0)) / SAMPLE_RATE) * np.exp(-t * 16.0)
    snap = np.sin(2.0 * np.pi * 680.0 * t) * np.exp(-t * 48.0) * 0.5
    _write_wav(SFX_DIR / "punch.wav", (whoosh + thump + snap).astype(np.float32))

    n = int(SAMPLE_RATE * 0.65)
    t = np.linspace(0.0, 0.65, n, endpoint=False)
    f_boing = 180.0 + 280.0 * (1.0 - np.exp(-t * 5.0)) + 95.0 * np.sin(2.0 * np.pi * 16.0 * t) * np.exp(-t * 3.0)
    boing = np.sin(2.0 * np.pi * np.cumsum(f_boing) / SAMPLE_RATE) * np.exp(-t * 4.0)
    _write_wav(SFX_DIR / "boing.wav", boing.astype(np.float32))

    n = int(SAMPLE_RATE * 0.5)
    bounce = np.zeros(n, dtype=np.float32)
    for offset, pitch in [(0.0, 140.0), (0.18, 195.0), (0.31, 250.0)]:
        _add_at(bounce, offset, _kick(0.14, pitch * 1.4, pitch * 0.55), 0.9)
    _write_wav(SFX_DIR / "bounce.wav", bounce)

    n = int(SAMPLE_RATE * 0.75)
    t = np.linspace(0.0, 0.75, n, endpoint=False)
    f_whistle = 720.0 - 380.0 * t + 75.0 * np.sin(2.0 * np.pi * 11.0 * t)
    whistle = (np.sin(2.0 * np.pi * np.cumsum(f_whistle) / SAMPLE_RATE) * _env_adsr(n, 0.05, 0.1, 0.8, 0.2)).astype(np.float32)
    _write_wav(SFX_DIR / "reaction.wav", whistle)

    n = int(SAMPLE_RATE * 1.1)
    victory = np.zeros(n, dtype=np.float32)
    for offset, note, dur in [(0.0, 60, 0.14), (0.14, 64, 0.14), (0.28, 67, 0.14), (0.44, 72, 0.55)]:
        _add_at(victory, offset, _synth_note(note, dur, "square", cutoff=3600.0, vibrato_hz=4.0), 0.65)
        _add_at(victory, offset, _synth_note(note + 12, dur, "sine", vibrato_hz=4.0), 0.35)
    _write_wav(SFX_DIR / "victory.wav", victory)

    n = int(SAMPLE_RATE * 0.25)
    t = np.linspace(0.0, 0.25, n, endpoint=False)
    rng = np.random.default_rng(202)
    crack = rng.normal(0, 1, n) * np.exp(-t * 52.0) * 0.65
    wood = np.sin(2.0 * np.pi * 340.0 * t) * np.exp(-t * 36.0) * 0.6 + np.sin(2.0 * np.pi * 880.0 * t) * np.exp(-t * 60.0) * 0.35
    _write_wav(SFX_DIR / "bat_hit.wav", (crack + wood).astype(np.float32))

    n = int(SAMPLE_RATE * 1.5)
    rng = np.random.default_rng(303)
    crowd_raw = rng.normal(0, 1, n)
    b, a = signal.butter(2, [320.0 / (SAMPLE_RATE * 0.5), 2400.0 / (SAMPLE_RATE * 0.5)], btype="band")
    crowd = signal.lfilter(b, a, crowd_raw) * _env_adsr(n, 0.12, 0.15, 0.75, 0.35) * 0.45
    horn = np.zeros(n, dtype=np.float32)
    for offset, note, dur in [(0.0, 62, 0.18), (0.18, 66, 0.18), (0.36, 69, 0.65)]:
        _add_at(horn, offset, _synth_note(note, dur, "saw", cutoff=2600.0), 0.55)
    _write_wav(SFX_DIR / "six_cheer.wav", (crowd + horn).astype(np.float32))

    n = int(SAMPLE_RATE * 0.55)
    bowled = np.zeros(n, dtype=np.float32)
    for offset, pitch in [(0.0, 520.0), (0.09, 690.0), (0.19, 430.0)]:
        sn = int(SAMPLE_RATE * 0.14)
        st = np.linspace(0.0, 0.14, sn, endpoint=False)
        clack = (np.sin(2.0 * np.pi * pitch * st) + 0.5 * np.sin(2.0 * np.pi * pitch * 1.7 * st)) * np.exp(-st * 28.0)
        _add_at(bowled, offset, clack.astype(np.float32), 0.7)
    _write_wav(SFX_DIR / "bowled.wav", bowled)

    n = int(SAMPLE_RATE * 0.24)
    t = np.linspace(0.0, 0.24, n, endpoint=False)
    rng = np.random.default_rng(404)
    noise = rng.normal(0, 1, n)
    b, a = signal.butter(2, [280.0 / (SAMPLE_RATE * 0.5), 1400.0 / (SAMPLE_RATE * 0.5)], btype="band")
    whoosh = signal.lfilter(b, a, noise) * np.sin(np.pi * t / 0.24) * 0.85
    _write_wav(SFX_DIR / "whoosh.wav", whoosh.astype(np.float32))

    n = int(SAMPLE_RATE * 0.75)
    t = np.linspace(0.0, 0.75, n, endpoint=False)
    f_laser = 920.0 * np.exp(-t * 4.5) + 120.0
    beam = np.sin(2.0 * np.pi * np.cumsum(f_laser) / SAMPLE_RATE) * _env_adsr(n, 0.04, 0.15, 0.65, 0.25)
    sub = np.sin(2.0 * np.pi * 65.0 * t) * np.exp(-t * 5.0) * 0.6
    _write_wav(SFX_DIR / "hero_blast.wav", (beam * 0.65 + sub).astype(np.float32))

    n = int(SAMPLE_RATE * 0.45)
    t = np.linspace(0.0, 0.45, n, endpoint=False)
    rng = np.random.default_rng(505)
    cape_noise = rng.normal(0, 1, n)
    b, a = signal.butter(2, [220.0 / (SAMPLE_RATE * 0.5), 1800.0 / (SAMPLE_RATE * 0.5)], btype="band")
    cape = signal.lfilter(b, a, cape_noise) * np.sin(np.pi * t / 0.45)
    _write_wav(SFX_DIR / "hero_cape.wav", cape.astype(np.float32))

    n = int(SAMPLE_RATE * 1.4)
    hero_entry = np.zeros(n, dtype=np.float32)
    for offset, note, dur in [(0.0, 48, 0.28), (0.24, 55, 0.28), (0.48, 60, 0.35), (0.76, 64, 0.55)]:
        _add_at(hero_entry, offset, _synth_note(note, dur, "saw", cutoff=2800.0, vibrato_hz=3.5), 0.5)
        _add_at(hero_entry, offset, _synth_note(note + 12, dur, "sine", vibrato_hz=3.5), 0.3)
    _write_wav(SFX_DIR / "hero_entry.wav", hero_entry)


def main() -> None:
    print("Generating clean 44.1kHz Toon Tamasha audio assets...")
    RAW_VOCALS_DIR.mkdir(parents=True, exist_ok=True)
    for style in ("bollywood", "bhangra", "robot", "disco", "funny", "slowmotion"):
        track = _build_dance_track(style, duration=16.0)
        _write_wav(DANCE_DIR / f"{style}.wav", track, target_peak=0.82)
        print(f"  [dance] {style}.wav (44.1kHz)")

    lyrics_file = SONGS_DIR / "lyrics.json"
    manifest = json.loads(lyrics_file.read_text(encoding="utf-8"))
    songs = manifest["songs"]
    guides_dir = SONGS_DIR / "guides"
    vocals_dir = SONGS_DIR / "vocals"
    guides_dir.mkdir(parents=True, exist_ok=True)
    vocals_dir.mkdir(parents=True, exist_ok=True)

    for idx, song in enumerate(songs):
        backing, vocal_or_guide, combined, has_real_vocal, actual_dur = _build_karaoke_stems(song, idx_seed=idx)
        _write_wav(SONGS_DIR / "backing" / f"{song['id']}.wav", backing, target_peak=0.44)
        song["hasRealVocal"] = has_real_vocal
        song["durationSec"] = actual_dur
        song["melodyCueAudio"] = f"/assets/audio/songs/guides/{song['id']}.wav"

        if has_real_vocal:
            _write_wav(vocals_dir / f"{song['id']}.wav", vocal_or_guide, target_peak=0.86)
            _write_wav(SONGS_DIR / f"{song['id']}.wav", combined, target_peak=0.86)
            song["vocalAudio"] = f"/assets/audio/songs/vocals/{song['id']}.wav"
            song["recordingStatus"] = "approved"
            song["audioMode"] = "REAL SONG MODE — Approved Hindi Vocal Recording + Quiet Backing"
        else:
            # Write optional instrumental pitch cue strictly into guides/, never vocals/
            _write_wav(guides_dir / f"{song['id']}.wav", vocal_or_guide, target_peak=0.72)
            _write_wav(SONGS_DIR / f"{song['id']}.wav", backing, target_peak=0.45)
            stale_vocal = vocals_dir / f"{song['id']}.wav"
            stale_vocal.unlink(missing_ok=True)
            song["vocalAudio"] = None
            song["recordingStatus"] = "unrecorded"
            song["audioMode"] = f"KARAOKE INSTRUMENTAL MODE — Record in Studio or Import Real Vocal"
        print(f"  [song]  {song['id']}.wav (real_vocal={has_real_vocal}, dur={actual_dur}s)")

    lyrics_file.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    _build_sfx_assets()
    print("  [sfx]   All cartoon sound effects generated at 44.1kHz!")


if __name__ == "__main__":
    main()
