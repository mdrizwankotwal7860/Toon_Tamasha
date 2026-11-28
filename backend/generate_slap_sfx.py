"""Generate original comic slapstick SFX & reaction voice clips for SLAP YOUR ENVY (zero paid APIs)."""

from __future__ import annotations

import json
import shutil
import subprocess
from pathlib import Path

import numpy as np
from scipy import signal

from backend.generate_audio_assets import SFX_DIR, _add_at, _env_adsr, _kick, _synth_note, _write_wav
from backend.services.audio_mixer_service import TARGET_SAMPLE_RATE, apply_edge_fades, read_audio_mono_44k
from backend.services.winrt_rap_service import HELPER_PS1

E_TMP_DIR = Path(__file__).resolve().parent / "tmp" / "sing_poc_e" / "slap_sfx"


def _trim_silence(pcm: np.ndarray, sr: int = TARGET_SAMPLE_RATE, threshold: float = 0.015) -> np.ndarray:
    idx = np.where(np.abs(pcm) > threshold)[0]
    if len(idx) == 0:
        return pcm
    pad = int(0.025 * sr)
    s = max(0, int(idx[0]) - pad)
    e = min(len(pcm), int(idx[-1]) + pad)
    return pcm[s:e]


def build_slap_procedural_sfx() -> list[str]:
    """Synthesize punchy comic wind-up, whip whoosh, PAAADAAAK impact, thunder zap & dizzy stars WAVs."""
    created: list[str] = []
    SFX_DIR.mkdir(parents=True, exist_ok=True)

    # 1. slap_windup.wav — comedic rising coil-up swoosh + whistle tension (0.55s)
    dur_wu = 0.55
    n_wu = int(TARGET_SAMPLE_RATE * dur_wu)
    t_wu = np.linspace(0.0, dur_wu, n_wu, endpoint=False)
    rng = np.random.default_rng(701)
    b_wu, a_wu = signal.butter(2, [200.0 / (TARGET_SAMPLE_RATE * 0.5), 1100.0 / (TARGET_SAMPLE_RATE * 0.5)], btype="band")
    air_wu = signal.lfilter(b_wu, a_wu, rng.normal(0, 1, n_wu)) * np.sin(np.pi * t_wu / dur_wu) * 0.65
    f_rise = 170.0 + 340.0 * ((t_wu / dur_wu) ** 1.7)
    tone_wu = np.sin(2.0 * np.pi * np.cumsum(f_rise) / TARGET_SAMPLE_RATE) * _env_adsr(n_wu, 0.06, 0.08, 0.65, 0.14) * 0.35
    _write_wav(SFX_DIR / "slap_windup.wav", (air_wu + tone_wu).astype(np.float32), target_peak=0.82)
    created.append("slap_windup.wav")

    # 2. slap_swing.wav — fast hand-whip whoosh cutting air toward cheek (0.24s)
    dur_sw = 0.24
    n_sw = int(TARGET_SAMPLE_RATE * dur_sw)
    t_sw = np.linspace(0.0, dur_sw, n_sw, endpoint=False)
    rng_sw = np.random.default_rng(702)
    b_sw, a_sw = signal.butter(2, [380.0 / (TARGET_SAMPLE_RATE * 0.5), 3200.0 / (TARGET_SAMPLE_RATE * 0.5)], btype="band")
    whip_noise = signal.lfilter(b_sw, a_sw, rng_sw.normal(0, 1, n_sw))
    env_sw = (np.sin(np.pi * t_sw / dur_sw) ** 0.7) * np.exp(-np.abs(t_sw - 0.14) * 14.0)
    f_sw = 220.0 + 980.0 * (t_sw / dur_sw)
    sine_sw = np.sin(2.0 * np.pi * np.cumsum(f_sw) / TARGET_SAMPLE_RATE) * env_sw * 0.28
    _write_wav(SFX_DIR / "slap_swing.wav", (whip_noise * env_sw * 1.1 + sine_sw).astype(np.float32), target_peak=0.86)
    created.append("slap_swing.wav")

    # 3. slap_paadaak.wav — iconic layered comic PAAADAAAK impact + room slapback (0.48s)
    dur_pk = 0.48
    n_pk = int(TARGET_SAMPLE_RATE * dur_pk)
    t_pk = np.linspace(0.0, dur_pk, n_pk, endpoint=False)
    rng_pk = np.random.default_rng(703)
    # Sharp palm-on-cheek leather crack transient
    b_hi, a_hi = signal.butter(2, [950.0 / (TARGET_SAMPLE_RATE * 0.5), 5400.0 / (TARGET_SAMPLE_RATE * 0.5)], btype="band")
    crack = signal.lfilter(b_hi, a_hi, rng_pk.normal(0, 1, n_pk)) * np.exp(-t_pk * 46.0) * 1.35
    # Cartoon cheek wobble mid snap
    mid_pop = np.sin(2.0 * np.pi * np.cumsum(560.0 * np.exp(-t_pk * 22.0) + 125.0) / TARGET_SAMPLE_RATE) * np.exp(-t_pk * 21.0) * 0.75
    # Deep comic bass punch
    sub_thump = _kick(0.18, 170.0, 44.0)
    dry = crack + mid_pop
    _add_at(dry, 0.0, sub_thump, 0.85)
    # Brief slapstick hall echo
    wet = dry.copy()
    echo_offset = int(0.072 * TARGET_SAMPLE_RATE)
    if echo_offset < n_pk:
        wet[echo_offset:] += dry[: n_pk - echo_offset] * 0.28
    _write_wav(SFX_DIR / "slap_paadaak.wav", wet.astype(np.float32), target_peak=0.88)
    created.append("slap_paadaak.wav")

    # 4. slap_thunder.wav — electric lightning crack + cartoon thunder boom (0.65s)
    dur_th = 0.65
    n_th = int(TARGET_SAMPLE_RATE * dur_th)
    t_th = np.linspace(0.0, dur_th, n_th, endpoint=False)
    rng_th = np.random.default_rng(704)
    zap_mod = 680.0 + 420.0 * np.sign(np.sin(2.0 * np.pi * 24.0 * t_th))
    zap = np.sign(np.sin(2.0 * np.pi * np.cumsum(zap_mod) / TARGET_SAMPLE_RATE)) * np.exp(-t_th * 9.0) * 0.45
    crackle = rng_th.normal(0, 1, n_th) * np.exp(-t_th * 14.0) * 0.75
    boom = _kick(0.32, 130.0, 36.0)
    thunder = zap + crackle
    _add_at(thunder, 0.0, boom, 0.9)
    _write_wav(SFX_DIR / "slap_thunder.wav", thunder.astype(np.float32), target_peak=0.88)
    created.append("slap_thunder.wav")

    # 5. slap_stars.wav — orbiting cartoon stars & dizzy birdies twinkle (0.95s)
    dur_st = 0.95
    n_st = int(TARGET_SAMPLE_RATE * dur_st)
    stars = np.zeros(n_st, dtype=np.float32)
    notes = [(0.00, 76, 0.14), (0.11, 80, 0.14), (0.22, 83, 0.14), (0.34, 88, 0.16), (0.48, 83, 0.16), (0.62, 91, 0.28)]
    for off, midi, ndur in notes:
        _add_at(stars, off, _synth_note(midi, ndur, "sine", vibrato_hz=7.5), 0.52)
        _add_at(stars, off, _synth_note(midi + 12, ndur, "triangle", cutoff=4200.0, vibrato_hz=7.5), 0.22)
    _write_wav(SFX_DIR / "slap_stars.wav", stars, target_peak=0.84)
    created.append("slap_stars.wav")

    return created


def build_slap_reaction_voices() -> list[str]:
    """Generate 4 expressive comic Hindi reaction voice WAVs offline using installed Windows WinRT."""
    ps_bin = shutil.which("powershell") or shutil.which("powershell.exe")
    if not ps_bin or not HELPER_PS1.exists():
        print("PowerShell / WinRT helper missing; skipping WinRT reaction voice WAVs.")
        return []

    E_TMP_DIR.mkdir(parents=True, exist_ok=True)
    lines = [
        ("slap_react_arey", "अरे भाई!"),
        ("slap_react_izzat", "मेरी इज़्ज़त का क्या हुआ?!"),
        ("slap_react_maine", "मैंने क्या किया था भाई?!"),
        ("slap_react_baskar", "बस कर भाई!"),
    ]
    cfg = {
        "voiceName": "Microsoft Hemant",
        "languagePrefix": "hi",
        "segments": [
            {
                "id": sid,
                "speakText": txt,
                "rate": 1.06,
                "pitch": 1.18,
                "outPath": str(E_TMP_DIR / f"{sid}_raw.wav"),
            }
            for sid, txt in lines
        ],
    }
    cfg_path = E_TMP_DIR / "slap_react_cfg.json"
    cfg_path.write_text(json.dumps(cfg, ensure_ascii=False, indent=2), encoding="utf-8")

    proc = subprocess.run(
        [ps_bin, "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", str(HELPER_PS1), "-Batch", str(cfg_path)],
        capture_output=True,
        text=True,
        encoding="utf-8",
        timeout=30,
    )
    if proc.returncode != 0:
        print(f"WinRT synthesis warning: {proc.stderr}")
        return []

    created: list[str] = []
    for sid, _ in lines:
        raw_path = E_TMP_DIR / f"{sid}_raw.wav"
        if not raw_path.exists():
            continue
        pcm, _ = read_audio_mono_44k(raw_path)
        trimmed = apply_edge_fades(_trim_silence(pcm), sr=TARGET_SAMPLE_RATE, fade_sec=0.010)
        _write_wav(SFX_DIR / f"{sid}.wav", trimmed, target_peak=0.86)
        created.append(f"{sid}.wav")
    return created


def main() -> None:
    s1 = build_slap_procedural_sfx()
    s2 = build_slap_reaction_voices()
    print("Generated Slap SFX:", s1)
    print("Generated Slap Reaction Voices:", s2)


if __name__ == "__main__":
    main()
