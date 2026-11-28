"""Integration tests for Hybrid Hindi Comedy Singing Engine (Mode A Recording Studio & Mode B WinRT Auto Comedy Rap)."""

from __future__ import annotations

import io
import json
import shutil
import wave
from pathlib import Path

import numpy as np
import pytest

import backend.services.sing_library_service as lib_svc
from backend.app import create_app
from backend.services.audio_mixer_service import write_wav_pcm16

ROOT = Path(__file__).resolve().parent.parent


def _make_wav_bytes(duration_sec: float = 3.2, freq: float = 280.0, amp: float = 0.45, sr: int = 44100) -> bytes:
    n = int(sr * duration_sec)
    t = np.linspace(0.0, duration_sec, n, endpoint=False)
    sig = (amp * np.sin(2.0 * np.pi * freq * t)).astype(np.float32)
    pcm = np.clip(sig * 32767.0, -32768, 32767).astype(np.int16)
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(pcm.tobytes())
    return buf.getvalue()


@pytest.fixture()
def client():
    app = create_app()
    app.config["TESTING"] = True
    with app.test_client() as c:
        yield c


def test_sing_status_and_songs_endpoint(client):
    res = client.get("/api/sing/status")
    assert res.status_code == 200
    data = res.get_json()
    assert data["zero_paid_api"] is True
    assert data["total_songs"] == 10
    assert "winrt" in data
    assert isinstance(data["winrt"]["voices"], list)

    songs_res = client.get("/api/sing/songs")
    assert songs_res.status_code == 200
    songs = songs_res.get_json()["songs"]
    assert len(songs) == 10
    # Unrecorded instrumental tracks must NEVER be labelled hasRealVocal=true
    for s in songs:
        if s["recordingStatus"] == "unrecorded":
            assert s["hasRealVocal"] is False
            assert s["vocalAudio"] is None


def test_admin_pin_and_recording_lifecycle_isolated(client, tmp_path, monkeypatch):
    monkeypatch.setenv("TOON_TAMASHA_ADMIN_PIN", "9876")

    # Copy real songs metadata & Exam Wala Gaana backing stem into temp workspace
    songs_dir = tmp_path / "songs"
    backing_dir = songs_dir / "backing"
    vocals_dir = songs_dir / "vocals"
    raw_dir = songs_dir / "raw_vocals"
    backing_dir.mkdir(parents=True)
    vocals_dir.mkdir(parents=True)
    raw_dir.mkdir(parents=True)

    orig_manifest = lib_svc.MANIFEST_PATH
    shutil.copy2(orig_manifest, songs_dir / "lyrics.json")
    write_wav_pcm16(backing_dir / "exam_wala_gaana.wav", np.full(44100 * 4, 0.25, dtype=np.float32), max_peak=0.4)

    monkeypatch.setattr(lib_svc, "SONGS_DIR", songs_dir)
    monkeypatch.setattr(lib_svc, "RAW_VOCALS_DIR", raw_dir)
    monkeypatch.setattr(lib_svc, "VOCALS_DIR", vocals_dir)
    monkeypatch.setattr(lib_svc, "BACKING_DIR", backing_dir)
    monkeypatch.setattr(lib_svc, "MANIFEST_PATH", songs_dir / "lyrics.json")

    # 1. Wrong PIN must be rejected
    assert client.post("/api/sing/admin/verify", json={"pin": "wrong"}).status_code == 401
    assert client.post("/api/sing/admin/verify", json={"pin": "9876"}).status_code == 200

    # 2. Invalid/too-short/silent files rejected with 400
    bad_short = client.post(
        "/api/sing/admin/save-vocal",
        headers={"X-Admin-Pin": "9876"},
        data={"song_id": "exam_wala_gaana", "audio": (io.BytesIO(_make_wav_bytes(0.4)), "short.wav")},
        content_type="multipart/form-data",
    )
    assert bad_short.status_code == 400

    bad_silent = client.post(
        "/api/sing/admin/save-vocal",
        headers={"X-Admin-Pin": "9876"},
        data={"song_id": "exam_wala_gaana", "audio": (io.BytesIO(_make_wav_bytes(3.0, amp=0.0002)), "silent.wav")},
        content_type="multipart/form-data",
    )
    assert bad_silent.status_code == 400

    # 3. Milestone #1: Save valid WAV vocal -> sets hasRealVocal=True, archives raw backup, mixes ducked backing
    timings = [
        {"start": 0.2, "end": 1.0},
        {"start": 1.1, "end": 1.9},
        {"start": 2.0, "end": 2.6},
        {"start": 2.7, "end": 3.5},
    ]
    save_res = client.post(
        "/api/sing/admin/save-vocal",
        headers={"X-Admin-Pin": "9876"},
        data={
            "song_id": "exam_wala_gaana",
            "overwrite": "false",
            "timings_json": json.dumps(timings),
            "audio": (io.BytesIO(_make_wav_bytes(3.8, freq=310.0, amp=0.45)), "exam_take1.wav"),
        },
        content_type="multipart/form-data",
    )
    assert save_res.status_code == 200
    payload = save_res.get_json()
    assert payload["song"]["hasRealVocal"] is True
    assert payload["song"]["recordingStatus"] == "approved"
    assert payload["song"]["vocalAudio"] == "/assets/audio/songs/vocals/exam_wala_gaana.wav"
    assert payload["mix_stats"]["vocal_rms"] > payload["mix_stats"]["backing_rms"] * 1.8
    assert abs(payload["song"]["durationSec"] - 3.8) < 0.08
    assert (vocals_dir / "exam_wala_gaana.wav").exists()
    assert (songs_dir / "exam_wala_gaana.wav").exists()
    assert len(list(raw_dir.glob("exam_wala_gaana_original_*.wav"))) == 1

    # 4. Prevent accidental silent overwrite (409 Conflict unless overwrite=true)
    conflict_res = client.post(
        "/api/sing/admin/save-vocal",
        headers={"X-Admin-Pin": "9876"},
        data={
            "song_id": "exam_wala_gaana",
            "overwrite": "false",
            "audio": (io.BytesIO(_make_wav_bytes(3.5)), "exam_take2.wav"),
        },
        content_type="multipart/form-data",
    )
    assert conflict_res.status_code == 409

    # 5. Update lyric timings cleanly
    timing_res = client.post(
        "/api/sing/admin/update-timings",
        headers={"X-Admin-Pin": "9876"},
        json={"song_id": "exam_wala_gaana", "timings": [{"start": 0.1, "end": 0.9}, {"start": 1.0, "end": 1.8}, {"start": 1.9, "end": 2.5}, {"start": 2.6, "end": 3.4}]},
    )
    assert timing_res.status_code == 200
    assert timing_res.get_json()["song"]["lyrics"][0]["start"] == 0.1

    # 6. Delete test recording resets cleanly back to KARAOKE INSTRUMENTAL MODE
    del_res = client.post(
        "/api/sing/admin/delete-vocal",
        headers={"X-Admin-Pin": "9876"},
        json={"song_id": "exam_wala_gaana"},
    )
    assert del_res.status_code == 200
    assert del_res.get_json()["song"]["hasRealVocal"] is False
    assert del_res.get_json()["song"]["vocalAudio"] is None
    assert del_res.get_json()["song"]["recordingStatus"] == "unrecorded"


def test_auto_comedy_rap_winrt_hindi_and_cleanup(client):
    # Verify non-repetitive multilingual rap lyric generation
    for lang in ("hindi", "hinglish", "kannada", "english"):
        r = client.post("/api/sing/rap/lyrics", json={"topic": "college attendance", "language": lang, "seed": 11})
        assert r.status_code == 200
        d = r.get_json()
        assert len(d["segments"]) == 6
        assert all(seg["text"].strip() for seg in d["segments"])

    status = client.get("/api/sing/status").get_json()
    winrt = status["winrt"]
    if not winrt.get("hindi_available"):
        # Verify honest refusal without substituting English voices for Hindi text
        fail_res = client.post("/api/sing/rap/generate", json={"topic": "college attendance", "language": "hindi"})
        assert fail_res.status_code == 501
        assert fail_res.get_json()["winrt_fallback_text_only"] is True
        return

    # Test every installed Hindi voice (e.g., Microsoft Hemant & Microsoft Kalpana) cleanly
    for h_voice in winrt["hindi_voices"]:
        gen_res = client.post(
            "/api/sing/rap/generate",
            json={
                "topic": "college attendance",
                "language": "hindi",
                "voiceName": h_voice["name"],
                "beatStyle": "robot",
                "bpm": 112,
            },
        )
        assert gen_res.status_code == 200
        rap = gen_res.get_json()
        assert rap["isSpokenRap"] is True
        assert rap["voiceUsed"]["name"] == h_voice["name"]
        assert rap["stats"]["voice_rms"] > rap["stats"]["backing_rms"] * 1.8

        for url_key in ("vocalUrl", "backingUrl", "mixUrl"):
            wav_res = client.get(rap[url_key])
            assert wav_res.status_code == 200
            with wave.open(io.BytesIO(wav_res.data), "rb") as wf:
                assert wf.getframerate() == 44100
                assert wf.getnchannels() == 1
                pcm = np.frombuffer(wf.readframes(wf.getnframes()), dtype=np.int16).astype(np.float32) / 32767.0
                assert float(np.max(np.abs(pcm))) <= 0.90

        prev_end = 0.0
        for seg in rap["segments"]:
            assert seg["start"] >= prev_end - 0.01
            assert seg["end"] > seg["start"]
            assert seg["end"] <= rap["durationSec"]
            prev_end = seg["end"]

        del_res = client.delete(f"/api/sing/rap/session/{rap['sessionId']}")
        assert del_res.status_code == 200
        assert del_res.get_json()["removed"] is True
        assert client.get(rap["vocalUrl"]).status_code == 404


def test_all_ten_songs_td_psola_melodic_singing_verified(client):
    """Verify all 10 Toon Tamasha songs use unique AI-synthesized TD-PSOLA vocals & synced lyrics cleanly."""
    import hashlib
    import wave

    import numpy as np

    from backend.services.melody_singing_service import (
        AI_SYNTH_DIR,
        SONGS_DIR,
        estimate_f0_yin,
    )
    from backend.services.song_melodies import SONG_ARRANGEMENTS

    assert SONGS_DIR.exists()
    songs = client.get("/api/sing/songs").get_json()["songs"]
    assert len(songs) == 10
    song_ids = {s["id"] for s in songs}
    assert set(SONG_ARRANGEMENTS) == (song_ids - {"exam_wala_gaana"})

    expected_files = sorted(
        f"{sid}_{suffix}.wav"
        for sid in song_ids
        for suffix in ("backing", "mix", "vocal")
    )
    ai_files = sorted(p.name for p in AI_SYNTH_DIR.glob("*.wav"))
    assert ai_files == expected_files

    vocal_hashes: set[str] = set()
    mix_hashes: set[str] = set()

    for song in songs:
        sid = song["id"]
        assert song["hasRealVocal"] is False
        assert song.get("hasAiSynthVocal") is True
        assert song["vocalAudio"] is None
        assert "not human" in song["audioMode"].lower()
        assert song["synthVocalAudio"] == f"/assets/audio/songs/ai_synth/{sid}_vocal.wav"
        assert song["synthBackingAudio"] == f"/assets/audio/songs/ai_synth/{sid}_backing.wav"
        assert song["synthMixAudio"] == f"/assets/audio/songs/ai_synth/{sid}_mix.wav"
        assert song["audio"] == song["synthMixAudio"]

        assert len(song["lyrics"]) == 4
        for line in song["lyrics"]:
            assert line["text"].strip()
            assert 0.0 <= float(line["start"]) < float(line["end"]) <= float(song["durationSec"]) + 0.05

        for url in (song["synthVocalAudio"], song["synthBackingAudio"], song["synthMixAudio"]):
            r = client.get(url)
            assert r.status_code == 200
            assert len(r.data) > 100000

        voc_path = AI_SYNTH_DIR / f"{sid}_vocal.wav"
        back_path = AI_SYNTH_DIR / f"{sid}_backing.wav"
        mix_path = AI_SYNTH_DIR / f"{sid}_mix.wav"

        vocal_hashes.add(hashlib.sha256(voc_path.read_bytes()).hexdigest())
        mix_hashes.add(hashlib.sha256(mix_path.read_bytes()).hexdigest())

        stems = {}
        for key, path in (("voc", voc_path), ("back", back_path), ("mix", mix_path)):
            with wave.open(str(path), "rb") as wf:
                assert wf.getframerate() == 44100
                assert wf.getnchannels() == 1
                pcm = np.frombuffer(wf.readframes(wf.getnframes()), dtype=np.int16).astype(np.float32) / 32767.0
            stems[key] = pcm

        voc_rms = float(np.sqrt(np.mean(stems["voc"] ** 2)))
        back_rms = float(np.sqrt(np.mean(stems["back"] ** 2)))
        mix_peak = float(np.max(np.abs(stems["mix"])))
        assert voc_rms > back_rms * 1.4, f"Vocal buried under backing for {sid}"
        assert back_rms >= 0.03, f"Backing too quiet for {sid}"
        assert mix_peak <= 0.90, f"Mix clipping in {sid}: peak={mix_peak}"

        # Downsample vocal stem to 22050 Hz and verify genuine pitch contour modulation via YIN
        voc_22k = stems["voc"][::2]
        _, f0, voiced_mask = estimate_f0_yin(voc_22k, sr=22050, fmin=75.0, fmax=260.0)
        voiced = f0[voiced_mask]
        assert len(voiced) >= 120, f"Too few voiced frames in {sid}: {len(voiced)}"
        assert float(np.std(voiced)) >= 14.0, f"Pitch contour too flat in {sid}: {np.std(voiced):.2f} Hz"

    # Every song must have its own distinct synthesized vocal & mix performance
    assert len(vocal_hashes) == 10
    assert len(mix_hashes) == 10
