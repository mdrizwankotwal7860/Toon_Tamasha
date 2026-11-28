"""Deployment, security, CORS, persistent storage, and Linux TTS compatibility tests."""

from __future__ import annotations

import io
import platform
import re
import subprocess
import wave
from pathlib import Path

import numpy as np

from backend.app import create_app

ROOT = Path(__file__).resolve().parent.parent
FRONTEND = ROOT / "frontend"


def _make_wav_file(path: Path, dur: float = 1.0) -> None:
    n = int(22050 * dur)
    t = np.linspace(0.0, dur, n, endpoint=False)
    sig = (0.3 * np.sin(2.0 * np.pi * 240.0 * t)).astype(np.float32)
    pcm = np.clip(sig * 32767.0, -32768, 32767).astype(np.int16)
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(22050)
        wf.writeframes(pcm.tobytes())


def test_zero_production_localhost_references():
    targets = [
        *FRONTEND.glob("*.html"),
        *(FRONTEND / "js").glob("*.js"),
        ROOT / "vercel.json",
        ROOT / "gunicorn.conf.py",
        ROOT / "render.yaml",
        ROOT / "Dockerfile",
        ROOT / "Procfile",
    ]
    bad_url = re.compile(r"https?://(?:localhost|127\.0\.0\.1)", re.IGNORECASE)
    for path in targets:
        text = path.read_text(encoding="utf-8")
        assert not bad_url.search(text), f"Hardcoded local host URL found in {path.name}"


def test_all_frontend_api_fetches_use_config_helper():
    raw_fetch = re.compile(r'fetch\(\s*["\']\/api\/|fetch\(\s*`\/api\/')
    for js_file in (FRONTEND / "js").glob("*.js"):
        if js_file.name in ("config.js", "env-config.js"):
            continue
        text = js_file.read_text(encoding="utf-8")
        assert not raw_fetch.search(text), f"Unconfigured relative /api/ fetch found in {js_file.name}"


def test_cors_strict_allowlist_and_security_headers(monkeypatch):
    monkeypatch.setenv("TOON_TAMASHA_PRODUCTION", "1")
    monkeypatch.setenv("CORS_ALLOWED_ORIGINS", "https://toon-tamasha.vercel.app")
    monkeypatch.setenv("CORS_ALLOW_VERCEL_PREVIEWS", "false")
    monkeypatch.setenv("TOON_TAMASHA_ADMIN_PIN", "super-secret-prod-99")

    app = create_app()
    app.config["TESTING"] = True
    with app.test_client() as client:
        ok_res = client.get("/api/health", headers={"Origin": "https://toon-tamasha.vercel.app"})
        assert ok_res.status_code == 200
        assert ok_res.headers.get("Access-Control-Allow-Origin") == "https://toon-tamasha.vercel.app"
        assert ok_res.headers.get("X-Content-Type-Options") == "nosniff"
        assert ok_res.headers.get("Cross-Origin-Resource-Policy") == "cross-origin"

        blocked_res = client.get("/api/health", headers={"Origin": "https://unauthorized.example"})
        assert blocked_res.status_code == 200
        assert blocked_res.headers.get("Access-Control-Allow-Origin") is None

        # Health must report boolean status without ever leaking secret values
        body = ok_res.get_data(as_text=True)
        assert "super-secret-prod-99" not in body


def test_admin_routes_fail_closed_in_production_without_pin(monkeypatch):
    monkeypatch.setenv("TOON_TAMASHA_PRODUCTION", "1")
    monkeypatch.delenv("TOON_TAMASHA_ADMIN_PIN", raising=False)

    app = create_app()
    app.config["TESTING"] = True
    with app.test_client() as client:
        verify_res = client.post("/api/sing/admin/verify", json={"pin": "2026"})
        assert verify_res.status_code == 503
        assert verify_res.get_json()["authorized"] is False

        del_res = client.post(
            "/api/sing/admin/delete-vocal",
            headers={"X-Admin-Pin": "2026"},
            json={"song_id": "exam_wala_gaana"},
        )
        assert del_res.status_code == 401


def test_persistent_disk_storage_and_media_api_roundtrip(tmp_path, monkeypatch):
    monkeypatch.setenv("STORAGE_BACKEND", "disk")
    monkeypatch.setenv("PERSISTENT_STORAGE_DIR", str(tmp_path))

    app = create_app()
    app.config["TESTING"] = True
    with app.test_client() as client:
        sample_png = b"\x89PNG\r\n\x1a\n" + b"0" * 64
        up = client.post(
            "/api/media/save",
            data={"folder": "cartoons", "file": (io.BytesIO(sample_png), "star.png")},
            content_type="multipart/form-data",
        )
        assert up.status_code == 201
        payload = up.get_json()
        assert payload["storage_backend"] == "disk"
        assert payload["url"].startswith("/api/media/cartoons/")

        got = client.get(payload["url"])
        assert got.status_code == 200
        assert got.data == sample_png

        bad_trav = client.get("/api/media/..%2F..%2Fsecrets.txt")
        assert bad_trav.status_code in (400, 404)


def test_linux_espeak_and_karaoke_fallback(tmp_path, monkeypatch):
    import backend.services.winrt_rap_service as wrs

    monkeypatch.setattr(platform, "system", lambda: "Linux")

    # Case 1: Bare Linux host without espeak-ng -> honest 501 + dance beat fallback URL
    monkeypatch.setattr(wrs, "_find_espeak_ng", lambda: None)
    app = create_app()
    app.config["TESTING"] = True
    with app.test_client() as client:
        st = client.get("/api/sing/status").get_json()
        assert st["winrt"]["hindi_available"] is False
        assert st["winrt"]["engine"] == "none"

        rap = client.post("/api/sing/rap/generate", json={"topic": "wifi down", "language": "hindi", "beatStyle": "bhangra"})
        assert rap.status_code == 501
        data = rap.get_json()
        assert data["winrt_fallback_text_only"] is True
        assert data["fallbackBackingUrl"] == "/assets/audio/dance/bhangra.wav"

    # Case 2: Linux Docker with espeak-ng installed -> full Hindi spoken rap stems generated cleanly
    monkeypatch.setattr(wrs, "_find_espeak_ng", lambda: "/usr/bin/espeak-ng")
    monkeypatch.setattr(wrs, "RAP_SESSIONS_DIR", tmp_path / "rap_sessions")

    def fake_espeak_run(cmd, **_kwargs):
        out_idx = cmd.index("-w") + 1
        _make_wav_file(Path(cmd[out_idx]), dur=0.8)
        return subprocess.CompletedProcess(cmd, 0, "", "")

    monkeypatch.setattr(wrs.subprocess, "run", fake_espeak_run)

    with app.test_client() as client:
        st = client.get("/api/sing/status").get_json()
        assert st["winrt"]["compatible"] is True
        assert st["winrt"]["hindi_available"] is True
        assert st["winrt"]["engine"] == "espeak-ng"

        rap = client.post("/api/sing/rap/generate", json={"topic": "wifi down", "language": "hindi", "beatStyle": "robot"})
        assert rap.status_code == 200
        d = rap.get_json()
        assert d["isSpokenRap"] is True
        assert d["voiceUsed"]["id"] == "espeak-hi"
        assert client.get(d["mixUrl"]).status_code == 200
