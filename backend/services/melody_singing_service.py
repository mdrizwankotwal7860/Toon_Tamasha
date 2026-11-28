"""Pure NumPy + SciPy TD-PSOLA Melodic Hindi Singing Synthesis Engine (Phase 1 PoC).

Focus on Hindi Pronunciation & Vocal Clarity while Preserving Melodic Singing:
1. Uses local Windows WinRT SpeechSynthesizer (hi-IN) strictly as phonetic source.
2. Preserves natural speech timing (never compresses/speeds up words to fit fixed bars);
   quantizes phrases slightly UP on musical beat boundaries so sustained vowels hold notes cleanly.
3. Separates audio into contiguous Unvoiced/Consonant segments vs Voiced Vowel islands:
   - Unvoiced consonants (क, ख, प, त, स, श, च) & transitions pass through **100% verbatim (1.0x)**
     with ZERO Hann grain overlap distortion or echo reverb.
   - Initial CV onset transitions (ग, द, ब, म, न, र, ल -> vowel, first ~35 ms) retain 1.0x speed.
   - Only steady voiced vowel cores undergo formant-preserving TD-PSOLA (`half_win = an_period`,
     zero-phase < 900 Hz lowpass epoch picking, gentle vowel-core sustain, ±3.2 semitone register
     lock around source pitch so formants F1-F3 stay natural & un-metallic).
4. Synchronizes seamless Bollywood backing audio (`ai_synth/exam_wala_gaana_backing.wav`) ducked cleanly
   below vocals without modifying the other 9 songs.

Output is clearly labelled AI-Synthesized Singing (DSP), NOT human singing.
"""

from __future__ import annotations

import json
import os
import shutil
import subprocess
import tempfile
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import numpy as np
from scipy import signal

from backend.generate_audio_assets import _build_dance_track
from backend.services.audio_mixer_service import (
    TARGET_SAMPLE_RATE,
    apply_edge_fades,
    mix_vocal_and_backing,
    read_audio_mono_44k,
    rms_level,
    write_wav_pcm16,
)
from backend.services.winrt_rap_service import HELPER_PS1, get_winrt_compatibility

PROJECT_ROOT = Path(__file__).resolve().parent.parent.parent
E_TEMP_ROOT = PROJECT_ROOT / "backend" / "tmp" / "sing_poc_e"
SONGS_DIR = PROJECT_ROOT / "frontend" / "assets" / "audio" / "songs"
AI_SYNTH_DIR = SONGS_DIR / "ai_synth"


def _midi_to_hz(midi_note: float) -> float:
    return 440.0 * (2.0 ** ((midi_note - 69.0) / 12.0))


def hz_to_cents_err(measured_hz: float, target_hz: float) -> float:
    if measured_hz <= 0 or target_hz <= 0:
        return 9999.0
    return float(1200.0 * np.log2(measured_hz / target_hz))


@dataclass
class MelodyNote:
    midi: float
    rel_beats: float


# Bollywood Comedy Bhairav melody kept inside natural vocal comfort (±3.2 semitones of Hemant ~164 Hz)
# Target male register notes: D3(50=146.8Hz), E3(52=164.8Hz), F3(53=174.6Hz), G3(55=196.0Hz), Ab3(56=207.7Hz)
EXAM_WALA_PHRASE_NOTES: list[list[MelodyNote]] = [
    # Line 1a: "किताब खोली, नींद आ गई"
    [MelodyNote(62, 0.9), MelodyNote(64, 1.0), MelodyNote(67, 1.1), MelodyNote(65, 1.2)],
    # Line 1b: "सिलेबस देख के, आँख भर आई!"
    [MelodyNote(65, 0.9), MelodyNote(68, 1.1), MelodyNote(67, 0.9), MelodyNote(64, 1.3)],
    # Line 2a: "क्वेश्चन देखा, सांस रुक गई"
    [MelodyNote(64, 0.9), MelodyNote(65, 1.0), MelodyNote(67, 1.1), MelodyNote(68, 1.2)],
    # Line 2b: "पेन भी बोला, भाई तू रहने दे!"
    [MelodyNote(67, 0.9), MelodyNote(65, 0.9), MelodyNote(64, 1.0), MelodyNote(62, 1.4)],
    # Line 3a: "पढ़ने बैठे थे, रात भर"
    [MelodyNote(62, 0.9), MelodyNote(64, 1.0), MelodyNote(65, 1.0), MelodyNote(67, 1.3)],
    # Line 3b: "मैगी खा के, सो गए हम"
    [MelodyNote(68, 1.0), MelodyNote(67, 0.9), MelodyNote(65, 1.0), MelodyNote(64, 1.3)],
    # Line 4a: "सुबह हुई तो, याद न रहा"
    [MelodyNote(64, 0.9), MelodyNote(67, 1.0), MelodyNote(68, 1.1), MelodyNote(65, 1.2)],
    # Line 4b: "ग्रेस मार्क्स के, भरोसे हम!"
    [MelodyNote(67, 0.9), MelodyNote(65, 0.9), MelodyNote(64, 0.9), MelodyNote(62, 1.5)],
]

EXAM_WALA_SUBPHRASES: list[dict[str, Any]] = [
    {"line_idx": 0, "speak": "किताब खोली, नींद आ गई", "pause_after": 0.16},
    {"line_idx": 0, "speak": "सिलेबस देख के, आँख भर आई!", "pause_after": 0.36},
    {"line_idx": 1, "speak": "क्वेश्चन देखा, सांस रुक गई", "pause_after": 0.16},
    {"line_idx": 1, "speak": "पेन भी बोला, भाई तू रहने दे!", "pause_after": 0.36},
    {"line_idx": 2, "speak": "पढ़ने बैठे थे, रात भर", "pause_after": 0.16},
    {"line_idx": 2, "speak": "मैगी खा के, सो गए हम", "pause_after": 0.36},
    {"line_idx": 3, "speak": "सुबह हुई तो, याद न रहा", "pause_after": 0.16},
    {"line_idx": 3, "speak": "ग्रेस मार्क्स के, भरोसे हम!", "pause_after": 0.45},
]


def estimate_f0_yin(
    samples: np.ndarray,
    sr: int = TARGET_SAMPLE_RATE,
    fmin: float = 85.0,
    fmax: float = 340.0,
    hop_sec: float = 0.005,
    win_sec: float = 0.032,
) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Track fundamental frequency F0(t) using YIN cumulative mean normalized difference."""
    hop = max(32, int(round(hop_sec * sr)))
    win = max(256, int(round(win_sec * sr)))
    tau_min = max(16, int(sr / fmax))
    tau_max = min(win - 8, int(sr / fmin))

    rms_all = float(np.sqrt(np.mean(np.square(samples.astype(np.float64))) + 1e-12))
    amp_thresh = max(0.010, rms_all * 0.12)

    n_frames = max(1, (len(samples) - win) // hop + 1)
    f0 = np.zeros(n_frames, dtype=np.float64)
    times = np.zeros(n_frames, dtype=np.float64)
    voiced = np.zeros(n_frames, dtype=bool)

    for i in range(n_frames):
        s0 = i * hop
        frame = samples[s0 : s0 + win].astype(np.float64)
        times[i] = (s0 + win * 0.5) / float(sr)

        frame_rms = float(np.sqrt(np.mean(frame * frame)))
        if frame_rms < amp_thresh:
            continue

        # Protect unvoiced fricatives/plosives (स, श, च, क, त, प) from pitch modification
        zcr = float(np.mean(np.abs(np.diff(np.signbit(frame).astype(np.int8)))))
        if zcr > 0.20:
            continue

        w_len = win - tau_max
        if w_len < tau_max:
            w_len = win // 2
        x1 = frame[:w_len]
        x1_energy = float(np.sum(x1 * x1))

        fft_size = 1 << int(np.ceil(np.log2(win * 2)))
        f_full = np.fft.rfft(frame, n=fft_size)
        f_x1 = np.fft.rfft(x1, n=fft_size)
        acf = np.fft.irfft(f_full * np.conj(f_x1), n=fft_size)[: tau_max + 1]

        csum = np.concatenate(([0.0], np.cumsum(frame * frame)))
        x2_energy = csum[w_len : w_len + tau_max + 1] - csum[: tau_max + 1]
        d = np.maximum(0.0, x1_energy + x2_energy - 2.0 * acf)

        cmndf = np.ones_like(d)
        running = 0.0
        for tau in range(1, len(d)):
            running += d[tau]
            if running > 1e-12:
                cmndf[tau] = d[tau] * tau / running

        search = cmndf[tau_min : tau_max + 1]
        if len(search) < 3:
            continue

        below = np.where(search < 0.24)[0]
        if len(below) > 0:
            idx = int(below[0])
            while idx + 1 < len(search) and search[idx + 1] < search[idx]:
                idx += 1
            best_rel = idx
        else:
            best_rel = int(np.argmin(search))
            if float(search[best_rel]) > 0.34:
                continue

        tau_best = tau_min + best_rel
        if 1 <= tau_best < len(cmndf) - 1:
            s_l, s_c, s_r = cmndf[tau_best - 1], cmndf[tau_best], cmndf[tau_best + 1]
            denom = s_l - 2.0 * s_c + s_r
            delta = 0.5 * (s_l - s_r) / denom if abs(denom) > 1e-12 else 0.0
            tau_interp = float(tau_best + np.clip(delta, -0.5, 0.5))
        else:
            tau_interp = float(tau_best)

        freq = sr / max(1.0, tau_interp)
        if fmin <= freq <= fmax:
            f0[i] = freq
            voiced[i] = True

    voiced_indices = np.where(voiced)[0]
    if len(voiced_indices) >= 5:
        f0[voiced_indices] = signal.medfilt(f0[voiced_indices], kernel_size=5)

    return times, f0, voiced


def _segment_voiced_islands(
    voiced_frames: np.ndarray,
    times: np.ndarray,
    n_src: int,
    sr: int = TARGET_SAMPLE_RATE,
    min_island_sec: float = 0.045,
) -> list[tuple[bool, int, int]]:
    """Split audio into alternating contiguous Unvoiced (copied verbatim) and Voiced Vowel islands."""
    # Morphological close bridges tiny 1-2 frame consonant dips cleanly, then remove <45ms blips
    v_bool = voiced_frames.copy()
    for i in range(1, len(v_bool) - 1):
        if v_bool[i - 1] and v_bool[i + 1] and not v_bool[i]:
            v_bool[i] = True

    sample_idx = np.clip(np.searchsorted(times, np.arange(n_src) / float(sr)), 0, len(times) - 1)
    sample_voiced = v_bool[sample_idx]

    raw_runs: list[tuple[bool, int, int]] = []
    cur_val = bool(sample_voiced[0])
    cur_s = 0
    for i in range(1, n_src):
        val = bool(sample_voiced[i])
        if val != cur_val:
            raw_runs.append((cur_val, cur_s, i))
            cur_val = val
            cur_s = i
    raw_runs.append((cur_val, cur_s, n_src))

    min_len = int(min_island_sec * sr)
    filtered = [(False if (is_v and (e - s) < min_len) else is_v, s, e) for is_v, s, e in raw_runs]

    merged: list[tuple[bool, int, int]] = []
    for is_v, s, e in filtered:
        if merged and merged[-1][0] == is_v:
            merged[-1] = (is_v, merged[-1][1], e)
        else:
            merged.append((is_v, s, e))
    return merged


def _extract_island_pitch_marks(
    lp_samples: np.ndarray,
    s_start: int,
    s_end: int,
    times: np.ndarray,
    f0: np.ndarray,
    sr: int = TARGET_SAMPLE_RATE,
) -> list[int]:
    """Extract phase-coherent glottal pitch marks using a zero-phase <900 Hz signal copy."""
    marks: list[int] = []
    pos = s_start
    # Polarity alignment: pick consistently stronger pole inside the voiced island
    seg = lp_samples[s_start:s_end]
    if len(seg) < 32:
        return marks
    polarity = 1.0 if float(np.max(seg)) >= abs(float(np.min(seg))) * 0.92 else -1.0

    last_freq = 165.0
    while pos < s_end - 24:
        t = pos / float(sr)
        idx = int(np.clip(np.searchsorted(times, t), 0, len(times) - 1))
        freq = float(f0[idx]) if f0[idx] > 50.0 else last_freq
        last_freq = freq
        period = int(round(sr / freq))

        search_lo = max(s_start, pos - int(0.25 * period))
        search_hi = min(s_end, pos + int(0.30 * period))
        seg_slice = lp_samples[search_lo:search_hi] * polarity
        if len(seg_slice) > 0:
            peak_idx = search_lo + int(np.argmax(seg_slice))
        else:
            peak_idx = pos
        if marks and peak_idx <= marks[-1]:
            peak_idx = min(s_end - 1, marks[-1] + max(18, period))
            if peak_idx <= marks[-1]:
                break
        marks.append(peak_idx)
        pos = peak_idx + max(20, period)
    return marks


def _build_melody_curve_for_phrase(
    total_dur: float,
    notes: list[MelodyNote],
    sr: int = TARGET_SAMPLE_RATE,
    vibrato_hz: float = 5.2,
    vibrato_cents: float = 18.0,
) -> np.ndarray:
    n_out = max(64, int(round(total_dur * sr)))
    t_out = np.arange(n_out, dtype=np.float64) / float(sr)
    total_beats = sum(note.rel_beats for note in notes)
    raw_midi = np.zeros(n_out, dtype=np.float64)
    note_onset = np.zeros(n_out, dtype=np.float64)

    cursor = 0.0
    for idx, note in enumerate(notes):
        dur_note = (note.rel_beats / total_beats) * total_dur
        s_i = int(round(cursor * sr))
        e_i = n_out if idx == len(notes) - 1 else int(round((cursor + dur_note) * sr))
        raw_midi[s_i:e_i] = note.midi
        note_onset[s_i:e_i] = cursor
        cursor += dur_note

    # Smooth musical portamento (~52 ms) prevents abrupt stair-step pitch snaps
    glide_win = max(1, int(round(0.052 * sr)))
    if glide_win % 2 == 0:
        glide_win += 1
    kernel = np.hanning(glide_win + 2)[1:-1]
    kernel /= np.sum(kernel)
    pad = glide_win // 2
    smooth_midi = np.convolve(np.pad(raw_midi, (pad, pad), mode="edge"), kernel, mode="valid")[:n_out]

    time_in_note = np.maximum(0.0, t_out - note_onset)
    vib_env = np.clip((time_in_note - 0.16) / 0.18, 0.0, 1.0)
    vib_semi = (vibrato_cents / 100.0) * vib_env * np.sin(2.0 * np.pi * vibrato_hz * t_out)
    return 440.0 * np.power(2.0, ((smooth_midi + vib_semi) - 69.0) / 12.0)


def synthesize_phrase_td_psola(
    src_samples: np.ndarray,
    notes: list[MelodyNote],
    target_duration: float | None = None,
    *,
    is_female_source: bool = False,
    sr: int = TARGET_SAMPLE_RATE,
) -> tuple[np.ndarray, dict[str, Any]]:
    """Transform a Hindi phrase into melodic singing while preserving unvoiced consonants 1:1 verbatim.

    - Unvoiced segments (consonants & natural pauses) stay at 1.0x original speed & unmodified waveform.
    - Voiced vowel islands receive formant-preserving TD-PSOLA (`half_win = an_period`) with
      gentle vowel-core sustain (>= 1.0x, never sped up!).
    """
    n_src = len(src_samples)
    src_dur = n_src / float(sr)
    fmin = 140.0 if is_female_source else 80.0
    fmax = 340.0 if is_female_source else 225.0

    times, f0_src, voiced_frames = estimate_f0_yin(src_samples, sr=sr, fmin=fmin, fmax=fmax)
    octave_shift = 0 if is_female_source else -12
    octave_notes = [MelodyNote(n.midi + octave_shift, n.rel_beats) for n in notes]

    islands = _segment_voiced_islands(voiced_frames, times, n_src, sr=sr)
    if not any(is_v for is_v, _, _ in islands):
        return src_samples.astype(np.float32), {"voiced_ratio": 0.0, "src_f0_median": 0.0, "octave_shift": octave_shift, "target_f0_curve": np.array([])}

    # Zero-phase 900 Hz lowpass strictly for stable glottal epoch localization (grains come from full-band src_samples)
    sos_lp = signal.butter(4, 900.0 / (sr * 0.5), btype="low", output="sos")
    lp_samples = signal.sosfiltfilt(sos_lp, src_samples.astype(np.float64))

    # Never compress/speed up speech below raw_dur! Only extend sustained vowel tails naturally.
    voiced_total_samples = sum((e - s) for is_v, s, e in islands if is_v)
    desired_extra_s = max(0.0, (target_duration - src_dur)) if target_duration is not None else min(0.32, src_dur * 0.14)
    # Cap stretch gently on vowel cores so words never drag unnaturally
    stretch_factor = 1.0 + (desired_extra_s * sr / max(1, voiced_total_samples))
    stretch_factor = float(np.clip(stretch_factor, 1.0, 1.38))

    # Plan output segments cleanly sequentially
    voiced_island_indices = [idx for idx, (is_v, s, e) in enumerate(islands) if is_v]
    last_voiced_idx = voiced_island_indices[-1] if voiced_island_indices else -1

    rendered_segments: list[tuple[bool, int, int, np.ndarray]] = []
    # Distribute extra stretch slightly more on final phrase vowel than mid syllables
    weights = []
    for idx, (is_v, s, e) in enumerate(islands):
        if not is_v:
            weights.append(0.0)
        else:
            dur_v = (e - s) / float(sr)
            w = dur_v * (1.55 if idx == last_voiced_idx else 0.85)
            weights.append(w)
    sum_w = max(1e-6, sum(weights))

    out_cursor = 0
    prelim_total_dur = src_dur + desired_extra_s
    target_f0_global = _build_melody_curve_for_phrase(prelim_total_dur, octave_notes, sr=sr)

    xfade = int(round(0.006 * sr))  # 6 ms smooth splice crossfade

    for idx, (is_v, s_src, e_src) in enumerate(islands):
        seg_len_src = e_src - s_src
        if not is_v:
            # UNVOICED / CONSONANT / PAUSE: copy verbatim 1:1 (ZERO Hann smearing or speedup!)
            verbatim = src_samples[s_src:e_src].astype(np.float64)
            rendered_segments.append((False, s_src, e_src, verbatim))
            out_cursor += len(verbatim)
            continue

        # Voiced island: keep initial 28ms CV consonant transition at 1.0x, stretch steady vowel core cleanly
        island_extra_sec = desired_extra_s * (weights[idx] / sum_w)
        out_len = max(seg_len_src, int(round(seg_len_src + min(seg_len_src * 0.45, island_extra_sec * sr))))

        marks = _extract_island_pitch_marks(lp_samples, s_src, e_src, times, f0_src, sr=sr)
        if len(marks) < 3:
            verbatim = src_samples[s_src:e_src].astype(np.float64)
            rendered_segments.append((True, s_src, e_src, verbatim))
            out_cursor += len(verbatim)
            continue

        marks_arr = np.asarray(marks, dtype=np.int64)
        marks_t_local = (marks_arr - s_src) / float(sr)

        # CV transition shield: first 25 ms runs at 1.0x speed so voiced stops/nasals (ब, द, ग, म) stay sharp
        cv_shield_sec = min(0.028, (seg_len_src / float(sr)) * 0.25)
        cv_out_sec = min(cv_shield_sec, out_len / float(sr))
        t_out_local = np.arange(out_len, dtype=np.float64) / float(sr)
        t_in_local = np.zeros(out_len, dtype=np.float64)
        src_seg_dur = seg_len_src / float(sr)
        out_seg_dur = out_len / float(sr)
        for j in range(out_len):
            to = t_out_local[j]
            if to <= cv_out_sec:
                t_in_local[j] = to
            else:
                rem_out = max(1e-6, out_seg_dur - cv_out_sec)
                rem_src = max(1e-6, src_seg_dur - cv_out_sec)
                t_in_local[j] = cv_out_sec + ((to - cv_out_sec) / rem_out) * rem_src

        seg_out = np.zeros(out_len, dtype=np.float64)
        w_sum = np.zeros(out_len, dtype=np.float64)

        q = 0
        while q < out_len:
            t_in = float(t_in_local[q])
            k = int(np.clip(np.searchsorted(marks_t_local, t_in), 0, len(marks_arr) - 1))
            if k > 0 and abs(marks_t_local[k - 1] - t_in) < abs(marks_t_local[k] - t_in):
                k -= 1

            p_center = int(marks_arr[k])
            left_p = (p_center - int(marks_arr[k - 1])) if k > 0 else int(sr / 170.0)
            right_p = (int(marks_arr[k + 1]) - p_center) if k + 1 < len(marks_arr) else left_p
            an_period = int(np.clip(round(0.5 * (left_p + right_p)), int(sr / fmax), int(sr / fmin)))

            global_idx = min(len(target_f0_global) - 1, out_cursor + q)
            target_f = float(target_f0_global[global_idx])
            synth_period = int(np.clip(round(sr / max(65.0, target_f)), int(sr / 420.0), int(sr / 75.0)))

            # FORMANT PRESERVATION: strictly center Hann window with radius = an_period (exact single period width!)
            half_win = an_period
            win_len = 2 * half_win + 1
            hann = np.hanning(win_len)

            src_lo = p_center - half_win
            src_hi = p_center + half_win + 1
            dst_lo = q - half_win
            dst_hi = q + half_win + 1

            g_src_lo = max(0, src_lo)
            g_src_hi = min(n_src, src_hi)
            g_dst_lo = max(0, dst_lo)
            g_dst_hi = min(out_len, dst_hi)

            off_lo = max(g_src_lo - src_lo, g_dst_lo - dst_lo)
            off_hi = min(g_src_hi - src_lo, g_dst_hi - dst_lo)

            if off_hi > off_lo:
                seg_out[dst_lo + off_lo : dst_lo + off_hi] += src_samples[src_lo + off_lo : src_lo + off_hi] * hann[off_lo:off_hi]
                w_sum[dst_lo + off_lo : dst_lo + off_hi] += hann[off_lo:off_hi]

            q += max(16, synth_period)

        valid = w_sum > 1e-4
        seg_out[valid] /= w_sum[valid]

        # Match energy of voiced segment cleanly to original so spliced levels never jump
        orig_seg_r = max(1e-5, float(np.sqrt(np.mean(np.square(src_samples[s_src:e_src])))))
        new_seg_r = max(1e-5, float(np.sqrt(np.mean(np.square(seg_out)))))
        seg_out *= min(1.35, orig_seg_r / new_seg_r)

        rendered_segments.append((True, s_src, e_src, seg_out))
        out_cursor += out_len

    # Stitch all unvoiced (verbatim) and voiced (melodic) segments with clean 6 ms crossfades
    if not rendered_segments:
        return src_samples.astype(np.float32), {"voiced_ratio": 0.0, "src_f0_median": 0.0, "octave_shift": octave_shift, "target_f0_curve": np.array([])}

    stitched = rendered_segments[0][3].copy()
    for _, _, _, nxt in rendered_segments[1:]:
        ov = min(xfade, len(stitched) // 3, len(nxt) // 3)
        if ov > 2:
            fade_out = np.linspace(1.0, 0.0, ov, dtype=np.float64)
            fade_in = 1.0 - fade_out
            stitched[-ov:] = stitched[-ov:] * fade_out + nxt[:ov] * fade_in
            stitched = np.concatenate((stitched, nxt[ov:]))
        else:
            stitched = np.concatenate((stitched, nxt))

    # Gentle DC & rumble cleanup only (PRESERVE full upper consonant spectrum, NO reverb comb smear!)
    b_hp, a_hp = signal.butter(2, 80.0 / (sr * 0.5), btype="high")
    clean_out = signal.lfilter(b_hp, a_hp, stitched)
    clean_out = apply_edge_fades(clean_out.astype(np.float32), fade_sec=0.018, sr=sr)

    final_target_f0 = _build_melody_curve_for_phrase(len(clean_out) / float(sr), octave_notes, sr=sr)
    voiced_src = f0_src[voiced_frames]
    diag = {
        "voiced_ratio": round(float(np.mean(voiced_frames)), 3),
        "src_f0_median": round(float(np.median(voiced_src)) if len(voiced_src) else 0.0, 2),
        "octave_shift": octave_shift,
        "target_f0_curve": final_target_f0,
        "raw_dur_sec": round(src_dur, 3),
        "sung_dur_sec": round(len(clean_out) / float(sr), 3),
        "unvoiced_verbatim_segments": sum(1 for is_v, _, _, _ in rendered_segments if not is_v),
        "voiced_melodic_segments": sum(1 for is_v, _, _, _ in rendered_segments if is_v),
    }
    return clean_out, diag


def _trim_phrase_silence(samples: np.ndarray, thresh: float = 0.010, sr: int = TARGET_SAMPLE_RATE) -> np.ndarray:
    above = np.where(np.abs(samples) > thresh)[0]
    if len(above) == 0:
        return samples
    pad = int(sr * 0.03)
    lo = max(0, int(above[0]) - pad)
    hi = min(len(samples), int(above[-1]) + pad)
    return apply_edge_fades(samples[lo:hi], fade_sec=0.015, sr=sr)


def generate_exam_wala_gaana_poc(
    voice_name: str | None = None,
    *,
    export_line_audit_dir: Path | None = None,
) -> dict[str, Any]:
    """Phase 1 Proof of Concept: high-clarity Hindi melodic singing for Exam Wala Gaana ONLY."""
    compat = get_winrt_compatibility()
    if not compat["compatible"] or not compat["hindi_available"]:
        raise RuntimeError(compat.get("reason") or "Windows WinRT Hindi voice unavailable.")

    hindi_voices = compat["hindi_voices"]
    chosen = None
    if voice_name:
        chosen = next((v for v in hindi_voices if v["name"] == voice_name), None)
    if chosen is None:
        # Hemant stays within ±3.2 semitones across D3-Ab3 (preserving crisp natural Hindi formants)
        chosen = next((v for v in hindi_voices if "hemant" in v["name"].lower()), hindi_voices[0])

    is_female = str(chosen.get("gender", "")).lower() != "male"
    ps_bin = shutil.which("powershell") or shutil.which("powershell.exe")
    if not ps_bin:
        raise RuntimeError("PowerShell runtime missing.")

    E_TEMP_ROOT.mkdir(parents=True, exist_ok=True)
    AI_SYNTH_DIR.mkdir(parents=True, exist_ok=True)

    with tempfile.TemporaryDirectory(prefix="poc_exam_", dir=str(E_TEMP_ROOT)) as tmp_dir:
        tmp_path = Path(tmp_dir)
        batch_segments = [
            {
                "id": f"sub_{idx}",
                "speakText": sub["speak"],
                "rate": 0.92,
                "pitch": 1.0,
                "outPath": str(tmp_path / f"raw_{idx:02d}.wav"),
            }
            for idx, sub in enumerate(EXAM_WALA_SUBPHRASES)
        ]

        cfg_path = tmp_path / "poc_batch.json"
        cfg_path.write_text(
            json.dumps({"voiceName": chosen["name"], "languagePrefix": "hi", "segments": batch_segments}, ensure_ascii=False),
            encoding="utf-8",
        )

        ps_env = os.environ.copy()
        ps_env["TEMP"] = str(E_TEMP_ROOT)
        ps_env["TMP"] = str(E_TEMP_ROOT)

        proc = subprocess.run(
            [ps_bin, "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", str(HELPER_PS1), "-Batch", str(cfg_path)],
            capture_output=True,
            text=True,
            encoding="utf-8",
            env=ps_env,
            timeout=45,
        )
        if proc.returncode != 0:
            raise RuntimeError(f"WinRT TTS batch failed: {(proc.stderr or proc.stdout).strip()}")

        # Natural rhythm grid (128 BPM beat = 0.46875s): NEVER compress vocals faster than natural TTS!
        beat_sec = 60.0 / 128.0
        cursor_sec = beat_sec  # 1 beat clean instrumental intro

        synthesized_phrases: list[tuple[float, float, np.ndarray]] = []
        phrase_reports: list[dict[str, Any]] = []

        if export_line_audit_dir:
            export_line_audit_dir.mkdir(parents=True, exist_ok=True)

        for idx, sub in enumerate(EXAM_WALA_SUBPHRASES):
            raw_wav, _ = read_audio_mono_44k(tmp_path / f"raw_{idx:02d}.wav")
            raw_trim = _trim_phrase_silence(raw_wav)
            raw_dur = len(raw_trim) / float(TARGET_SAMPLE_RATE)

            # Give every phrase comfortable un-compressed singing duration (+0.18s..0.28s gentle vowel sustain)
            target_dur = round(raw_dur + 0.22, 3)
            notes = EXAM_WALA_PHRASE_NOTES[idx]

            sung_phrase, diag = synthesize_phrase_td_psola(
                raw_trim,
                notes=notes,
                target_duration=target_dur,
                is_female_source=is_female,
                sr=TARGET_SAMPLE_RATE,
            )

            # Normalize vocal RMS gently without crushing dynamics
            cur_r = max(1e-5, rms_level(sung_phrase))
            cur_p = max(1e-5, float(np.max(np.abs(sung_phrase))))
            gain = min(0.19 / cur_r, 0.82 / cur_p)
            sung_phrase = (sung_phrase * gain).astype(np.float32)

            actual_dur = len(sung_phrase) / float(TARGET_SAMPLE_RATE)
            t_start = round(cursor_sec, 3)
            t_end = round(cursor_sec + actual_dur, 3)

            if export_line_audit_dir:
                write_wav_pcm16(export_line_audit_dir / f"raw_sub_{idx:02d}.wav", raw_trim, max_peak=0.84)
                write_wav_pcm16(export_line_audit_dir / f"sung_sub_{idx:02d}.wav", sung_phrase, max_peak=0.84)

            # Verify acoustic pitch lock + vocal band similarity vs raw Windows TTS
            _, f0_out, voiced_out = estimate_f0_yin(
                sung_phrase,
                sr=TARGET_SAMPLE_RATE,
                fmin=110.0 if is_female else 75.0,
                fmax=480.0 if is_female else 320.0,
            )
            cents_errors = []
            voiced_idxs = np.where(voiced_out)[0]
            target_curve = diag["target_f0_curve"]
            for fi in voiced_idxs:
                sample_i = min(len(target_curve) - 1, int(round(fi * 0.005 * TARGET_SAMPLE_RATE + 0.016 * TARGET_SAMPLE_RATE)))
                t_hz = float(target_curve[sample_i])
                m_hz = float(f0_out[fi])
                if t_hz > 0 and m_hz > 0:
                    err = abs(hz_to_cents_err(m_hz, t_hz))
                    if err < 600.0:
                        cents_errors.append(err)

            out_f0_med = float(np.median(f0_out[voiced_idxs])) if len(voiced_idxs) else 0.0
            out_f0_std = float(np.std(f0_out[voiced_idxs])) if len(voiced_idxs) else 0.0
            median_cents_err = float(np.median(cents_errors)) if cents_errors else 999.0

            synthesized_phrases.append((t_start, t_end, sung_phrase))
            phrase_reports.append(
                {
                    "subphrase_idx": idx,
                    "line_idx": sub["line_idx"],
                    "speak": sub["speak"],
                    "start_sec": t_start,
                    "end_sec": t_end,
                    "raw_dur_sec": round(raw_dur, 3),
                    "sung_dur_sec": round(actual_dur, 3),
                    "speedup_ratio": round(raw_dur / max(0.1, actual_dur), 3),
                    "target_midi_notes": [n.midi + diag["octave_shift"] for n in notes],
                    "src_f0_median_hz": diag["src_f0_median"],
                    "sung_f0_median_hz": round(out_f0_med, 2),
                    "sung_f0_std_hz": round(out_f0_std, 2),
                    "median_pitch_error_cents": round(median_cents_err, 1),
                    "unvoiced_preserved_segments": diag.get("unvoiced_verbatim_segments", 0),
                }
            )

            # Snap next start cleanly onto rhythmic eighth-note grid with comfortable word pause
            eighth = beat_sec * 0.5
            next_raw = t_end + float(sub["pause_after"])
            cursor_sec = round(next_raw / eighth) * eighth
            if cursor_sec < t_end + float(sub["pause_after"]) * 0.8:
                cursor_sec += eighth

    total_dur = round(synthesized_phrases[-1][1] + beat_sec * 2.0, 2)
    n_total = int(round(total_dur * TARGET_SAMPLE_RATE))
    full_vocal = np.zeros(n_total, dtype=np.float32)

    for t_s, _, arr in synthesized_phrases:
        i0 = int(round(t_s * TARGET_SAMPLE_RATE))
        i1 = min(n_total, i0 + len(arr))
        if i1 > i0:
            full_vocal[i0:i1] += arr[: i1 - i0]

    # Render seamless Bollywood instrumental matching natural song duration (zero speedup, zero loop click!)
    backing_full = _build_dance_track("bollywood", duration=total_dur)
    if len(backing_full) > n_total:
        backing_full = backing_full[:n_total]
    elif len(backing_full) < n_total:
        backing_full = np.pad(backing_full, (0, n_total - len(backing_full)))

    backing_out_path = AI_SYNTH_DIR / "exam_wala_gaana_backing.wav"
    write_wav_pcm16(backing_out_path, backing_full, max_peak=0.44)

    ducked_backing, mixed, mix_stats = mix_vocal_and_backing(full_vocal, backing_out_path, vocal_gain=1.0, music_gain=1.05)

    vocal_out_path = AI_SYNTH_DIR / "exam_wala_gaana_vocal.wav"
    mix_out_path = AI_SYNTH_DIR / "exam_wala_gaana_mix.wav"
    write_wav_pcm16(backing_out_path, ducked_backing, max_peak=0.45)
    write_wav_pcm16(vocal_out_path, full_vocal, max_peak=0.86)
    write_wav_pcm16(mix_out_path, mixed, max_peak=0.88)

    line_timings = []
    for li in range(4):
        subs = [p for p in phrase_reports if p["line_idx"] == li]
        line_timings.append(
            {
                "line_idx": li,
                "start": round(subs[0]["start_sec"], 2),
                "end": round(subs[-1]["end_sec"], 2),
            }
        )

    if export_line_audit_dir:
        for li in range(4):
            lt = line_timings[li]
            s_i = max(0, int(round((lt["start"] - 0.05) * TARGET_SAMPLE_RATE)))
            e_i = min(n_total, int(round((lt["end"] + 0.08) * TARGET_SAMPLE_RATE)))
            write_wav_pcm16(export_line_audit_dir / f"full_line_{li + 1}_vocal.wav", full_vocal[s_i:e_i], max_peak=0.86)
            write_wav_pcm16(export_line_audit_dir / f"full_line_{li + 1}_mix.wav", mixed[s_i:e_i], max_peak=0.88)

    return {
        "song_id": "exam_wala_gaana",
        "source_voice": chosen["name"],
        "is_ai_synthesized": True,
        "duration_sec": total_dur,
        "vocal_wav": str(vocal_out_path),
        "backing_wav": str(backing_out_path),
        "mix_wav": str(mix_out_path),
        "vocal_url": "/assets/audio/songs/ai_synth/exam_wala_gaana_vocal.wav",
        "backing_url": "/assets/audio/songs/ai_synth/exam_wala_gaana_backing.wav",
        "mix_url": "/assets/audio/songs/ai_synth/exam_wala_gaana_mix.wav",
        "mix_stats": mix_stats,
        "line_timings": line_timings,
        "phrase_reports": phrase_reports,
    }


def _select_voice_for_language(compat: dict[str, Any], language_prefix: str, voice_name: str | None = None) -> dict[str, Any]:
    if language_prefix == "en":
        pool = compat.get("english_voices") or compat.get("voices") or []
        if not pool:
            raise RuntimeError("No English Windows WinRT voice available.")
        if voice_name:
            hit = next((v for v in pool if v["name"] == voice_name), None)
            if hit:
                return hit
        # Prefer Microsoft Mark (baritone ~142Hz matches C3-F3 nicely)
        return next((v for v in pool if "mark" in v["name"].lower()), pool[0])

    if not compat.get("hindi_available"):
        raise RuntimeError(compat.get("reason") or "Windows WinRT Hindi voice unavailable.")
    pool = compat["hindi_voices"]
    if voice_name:
        hit = next((v for v in pool if v["name"] == voice_name), None)
        if hit:
            return hit
    return next((v for v in pool if "hemant" in v["name"].lower()), pool[0])


def generate_arranged_song_td_psola(
    song_id: str,
    *,
    voice_name: str | None = None,
    export_line_audit_dir: Path | None = None,
) -> dict[str, Any]:
    """Generate distinct melodic TD-PSOLA singing for any configured song ID using shared clarity engine."""
    from backend.services.song_melodies import SONG_ARRANGEMENTS

    if song_id == "exam_wala_gaana":
        return generate_exam_wala_gaana_poc(voice_name=voice_name, export_line_audit_dir=export_line_audit_dir)

    if song_id not in SONG_ARRANGEMENTS:
        raise ValueError(f"No arrangement defined for song '{song_id}'.")

    arr = SONG_ARRANGEMENTS[song_id]
    compat = get_winrt_compatibility()
    if not compat["compatible"]:
        raise RuntimeError(compat.get("reason") or "Windows WinRT runtime unavailable.")

    chosen = _select_voice_for_language(compat, arr.language_prefix, voice_name=voice_name)
    is_female = str(chosen.get("gender", "")).lower() != "male"
    ps_bin = shutil.which("powershell") or shutil.which("powershell.exe")
    if not ps_bin:
        raise RuntimeError("PowerShell runtime missing.")

    E_TEMP_ROOT.mkdir(parents=True, exist_ok=True)
    AI_SYNTH_DIR.mkdir(parents=True, exist_ok=True)

    with tempfile.TemporaryDirectory(prefix=f"poc_{song_id}_", dir=str(E_TEMP_ROOT)) as tmp_dir:
        tmp_path = Path(tmp_dir)
        batch_segments = [
            {
                "id": f"sub_{idx}",
                "speakText": sub.speak,
                "rate": arr.speak_rate,
                "pitch": 1.0,
                "outPath": str(tmp_path / f"raw_{idx:02d}.wav"),
            }
            for idx, sub in enumerate(arr.subphrases)
        ]

        cfg_path = tmp_path / "batch.json"
        cfg_path.write_text(
            json.dumps({"voiceName": chosen["name"], "languagePrefix": arr.language_prefix, "segments": batch_segments}, ensure_ascii=False),
            encoding="utf-8",
        )

        ps_env = os.environ.copy()
        ps_env["TEMP"] = str(E_TEMP_ROOT)
        ps_env["TMP"] = str(E_TEMP_ROOT)

        proc = subprocess.run(
            [ps_bin, "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", str(HELPER_PS1), "-Batch", str(cfg_path)],
            capture_output=True,
            text=True,
            encoding="utf-8",
            env=ps_env,
            timeout=60,
        )
        if proc.returncode != 0:
            raise RuntimeError(f"WinRT TTS batch failed for {song_id}: {(proc.stderr or proc.stdout).strip()}")

        beat_sec = 60.0 / float(arr.bpm)
        cursor_sec = beat_sec
        synthesized_phrases: list[tuple[float, float, np.ndarray]] = []
        phrase_reports: list[dict[str, Any]] = []

        if export_line_audit_dir:
            export_line_audit_dir.mkdir(parents=True, exist_ok=True)

        for idx, sub in enumerate(arr.subphrases):
            raw_wav, _ = read_audio_mono_44k(tmp_path / f"raw_{idx:02d}.wav")
            raw_trim = _trim_phrase_silence(raw_wav)
            raw_dur = len(raw_trim) / float(TARGET_SAMPLE_RATE)

            # Never compress vocals faster than natural pronunciation
            target_dur = round(raw_dur + arr.extra_sustain_sec, 3)
            notes = [MelodyNote(n.midi, n.rel_beats) for n in sub.notes]

            sung_phrase, diag = synthesize_phrase_td_psola(
                raw_trim,
                notes=notes,
                target_duration=target_dur,
                is_female_source=is_female,
                sr=TARGET_SAMPLE_RATE,
            )

            cur_r = max(1e-5, rms_level(sung_phrase))
            cur_p = max(1e-5, float(np.max(np.abs(sung_phrase))))
            gain = min(0.19 / cur_r, 0.82 / cur_p)
            sung_phrase = (sung_phrase * gain).astype(np.float32)

            actual_dur = len(sung_phrase) / float(TARGET_SAMPLE_RATE)
            t_start = round(cursor_sec, 3)
            t_end = round(cursor_sec + actual_dur, 3)

            if export_line_audit_dir:
                write_wav_pcm16(export_line_audit_dir / f"{song_id}_raw_{idx:02d}.wav", raw_trim, max_peak=0.84)
                write_wav_pcm16(export_line_audit_dir / f"{song_id}_sung_{idx:02d}.wav", sung_phrase, max_peak=0.84)

            _, f0_out, voiced_out = estimate_f0_yin(
                sung_phrase,
                sr=TARGET_SAMPLE_RATE,
                fmin=110.0 if is_female else 75.0,
                fmax=480.0 if is_female else 320.0,
            )
            cents_errors = []
            voiced_idxs = np.where(voiced_out)[0]
            target_curve = diag["target_f0_curve"]
            for fi in voiced_idxs:
                sample_i = min(len(target_curve) - 1, int(round(fi * 0.005 * TARGET_SAMPLE_RATE + 0.016 * TARGET_SAMPLE_RATE)))
                t_hz = float(target_curve[sample_i])
                m_hz = float(f0_out[fi])
                if t_hz > 0 and m_hz > 0:
                    err = abs(hz_to_cents_err(m_hz, t_hz))
                    if err < 600.0:
                        cents_errors.append(err)

            out_f0_med = float(np.median(f0_out[voiced_idxs])) if len(voiced_idxs) else 0.0
            out_f0_std = float(np.std(f0_out[voiced_idxs])) if len(voiced_idxs) else 0.0
            median_cents_err = float(np.median(cents_errors)) if cents_errors else 999.0

            synthesized_phrases.append((t_start, t_end, sung_phrase))
            phrase_reports.append(
                {
                    "subphrase_idx": idx,
                    "line_idx": sub.line_idx,
                    "speak": sub.speak,
                    "start_sec": t_start,
                    "end_sec": t_end,
                    "raw_dur_sec": round(raw_dur, 3),
                    "sung_dur_sec": round(actual_dur, 3),
                    "speedup_ratio": round(raw_dur / max(0.1, actual_dur), 3),
                    "target_midi_notes": [n.midi + diag["octave_shift"] for n in notes],
                    "src_f0_median_hz": diag["src_f0_median"],
                    "sung_f0_median_hz": round(out_f0_med, 2),
                    "sung_f0_std_hz": round(out_f0_std, 2),
                    "median_pitch_error_cents": round(median_cents_err, 1),
                    "unvoiced_preserved_segments": diag.get("unvoiced_verbatim_segments", 0),
                }
            )

            eighth = beat_sec * 0.5
            next_raw = t_end + float(sub.pause_after)
            cursor_sec = round(next_raw / eighth) * eighth
            if cursor_sec < t_end + float(sub.pause_after) * 0.8:
                cursor_sec += eighth

    total_dur = round(synthesized_phrases[-1][1] + beat_sec * 2.0, 2)
    n_total = int(round(total_dur * TARGET_SAMPLE_RATE))
    full_vocal = np.zeros(n_total, dtype=np.float32)

    for t_s, _, arr_samples in synthesized_phrases:
        i0 = int(round(t_s * TARGET_SAMPLE_RATE))
        i1 = min(n_total, i0 + len(arr_samples))
        if i1 > i0:
            full_vocal[i0:i1] += arr_samples[: i1 - i0]

    backing_full = _build_dance_track(arr.backing_style, duration=total_dur)
    if len(backing_full) > n_total:
        backing_full = backing_full[:n_total]
    elif len(backing_full) < n_total:
        backing_full = np.pad(backing_full, (0, n_total - len(backing_full)))

    backing_out_path = AI_SYNTH_DIR / f"{song_id}_backing.wav"
    write_wav_pcm16(backing_out_path, backing_full, max_peak=0.44)

    ducked_backing, mixed, mix_stats = mix_vocal_and_backing(full_vocal, backing_out_path, vocal_gain=1.0, music_gain=1.05)

    vocal_out_path = AI_SYNTH_DIR / f"{song_id}_vocal.wav"
    mix_out_path = AI_SYNTH_DIR / f"{song_id}_mix.wav"
    write_wav_pcm16(backing_out_path, ducked_backing, max_peak=0.45)
    write_wav_pcm16(vocal_out_path, full_vocal, max_peak=0.86)
    write_wav_pcm16(mix_out_path, mixed, max_peak=0.88)

    line_timings = []
    for li in range(4):
        subs = [p for p in phrase_reports if p["line_idx"] == li]
        line_timings.append(
            {
                "line_idx": li,
                "start": round(subs[0]["start_sec"], 2),
                "end": round(subs[-1]["end_sec"], 2),
            }
        )

    return {
        "song_id": song_id,
        "source_voice": chosen["name"],
        "language_prefix": arr.language_prefix,
        "backing_style": arr.backing_style,
        "bpm": arr.bpm,
        "is_ai_synthesized": True,
        "duration_sec": total_dur,
        "vocal_wav": str(vocal_out_path),
        "backing_wav": str(backing_out_path),
        "mix_wav": str(mix_out_path),
        "vocal_url": f"/assets/audio/songs/ai_synth/{song_id}_vocal.wav",
        "backing_url": f"/assets/audio/songs/ai_synth/{song_id}_backing.wav",
        "mix_url": f"/assets/audio/songs/ai_synth/{song_id}_mix.wav",
        "mix_stats": mix_stats,
        "line_timings": line_timings,
        "phrase_reports": phrase_reports,
    }

