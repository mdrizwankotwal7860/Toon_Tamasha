"""Unit, route, asset, and image-quality tests for Toon Tamasha."""

from __future__ import annotations

import io
import json
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw
import pytest

from backend.app import create_app

ROOT = Path(__file__).resolve().parent.parent
FRONTEND = ROOT / "frontend"


def _make_portrait_bytes(
    fmt: str = "PNG",
    size: tuple[int, int] = (768, 768),
    skin_rgb: tuple[int, int, int] = (232, 184, 152),
    bg_rgb: tuple[int, int, int] = (235, 225, 250),
    face_ratio: tuple[float, float] = (0.56, 0.72),
    lighting_gain: float = 1.0,
) -> bytes:
    """Create a synthetic front-facing portrait across varied skin tones, shapes, lighting, and resolutions."""
    img = Image.new("RGB", size, bg_rgb)
    draw = ImageDraw.Draw(img)
    w, h = size
    fw = w * face_ratio[0]
    fh = h * face_ratio[1]
    x0, y0 = (w - fw) * 0.5, (h - fh) * 0.5
    x1, y1 = x0 + fw, y0 + fh

    skin = tuple(max(15, min(250, int(c * lighting_gain))) for c in skin_rgb)
    outline = (42, 26, 20)
    lw = max(2, int(w / 140))

    # Hair crown + neck
    draw.ellipse([x0 - fw * 0.04, y0 - fh * 0.06, x1 + fw * 0.04, y0 + fh * 0.52], fill=(45, 30, 28))
    draw.rectangle([w * 0.42, y1 - fh * 0.08, w * 0.58, h], fill=skin)

    # Head oval
    draw.ellipse([x0, y0, x1, y1], fill=skin, outline=outline, width=lw)

    # Eyes with iris + glint
    eye_y = y0 + fh * 0.40
    eye_r = max(6, int(fw * 0.085))
    for ex in (w * 0.5 - fw * 0.21, w * 0.5 + fw * 0.21):
        draw.ellipse([ex - eye_r, eye_y - eye_r * 0.75, ex + eye_r, eye_y + eye_r * 0.75], fill=(255, 255, 255), outline=outline, width=max(1, lw // 2))
        draw.ellipse([ex - eye_r * 0.45, eye_y - eye_r * 0.45, ex + eye_r * 0.45, eye_y + eye_r * 0.45], fill=(28, 22, 34))
        draw.ellipse([ex + eye_r * 0.1, eye_y - eye_r * 0.3, ex + eye_r * 0.35, eye_y - eye_r * 0.05], fill=(255, 255, 255))

    # Eyebrows, nose & lips
    draw.arc([w * 0.5 - fw * 0.30, eye_y - fh * 0.12, w * 0.5 - fw * 0.10, eye_y - fh * 0.04], 190, 350, fill=outline, width=lw)
    draw.arc([w * 0.5 + fw * 0.10, eye_y - fh * 0.12, w * 0.5 + fw * 0.30, eye_y - fh * 0.04], 190, 350, fill=outline, width=lw)
    nose_color = tuple(max(10, c - 26) for c in skin)
    draw.polygon([(w * 0.5, y0 + fh * 0.48), (w * 0.5 - fw * 0.06, y0 + fh * 0.62), (w * 0.5 + fw * 0.06, y0 + fh * 0.62)], fill=nose_color)
    draw.arc([w * 0.5 - fw * 0.22, y0 + fh * 0.64, w * 0.5 + fw * 0.22, y0 + fh * 0.80], start=15, end=165, fill=(140, 48, 56), width=lw)

    buf = io.BytesIO()
    img.save(buf, format=fmt)
    return buf.getvalue()


def _decode_data_url_to_bgr(data_url: str) -> np.ndarray:
    import base64

    b64 = data_url.split(",", 1)[1]
    raw = np.frombuffer(base64.b64decode(b64), dtype=np.uint8)
    return cv2.imdecode(raw, cv2.IMREAD_COLOR)


@pytest.fixture()
def client():
    app = create_app()
    app.config["TESTING"] = True
    with app.test_client() as c:
        yield c


def test_health_and_capabilities(client):
    health = client.get("/api/health")
    assert health.status_code == 200
    data = health.get_json()
    assert data["status"] == "ok"
    assert data["zero_paid_api"] is True
    assert "opencv_version" in data

    caps = client.get("/api/capabilities")
    assert caps.status_code == 200
    caps_json = caps.get_json()
    styles = {s["id"] for s in caps_json["styles"]}
    assert styles == {"smooth", "3d", "comic"}
    assert caps_json["target_max_dim"] == 1024


def test_frontend_pages_and_mime_types(client):
    for route in [
        "/",
        "/dance.html",
        "/sing.html",
        "/punch.html",
        "/cricket.html",
        "/superhero.html",
        "/slap.html",
        "/dance",
        "/sing",
        "/punch",
        "/cricket",
        "/superhero",
        "/slap",
    ]:
        res = client.get(route)
        assert res.status_code == 200
        assert b"TOON TAMASHA" in res.data

    js_res = client.get("/js/avatar-controller.js")
    assert js_res.status_code == 200
    assert "javascript" in js_res.mimetype

    css_res = client.get("/css/style.css")
    assert css_res.status_code == 200
    assert "css" in css_res.mimetype


def test_all_manifest_audio_assets_exist_and_serve(client):
    dances = json.loads((FRONTEND / "assets" / "animations" / "dances.json").read_text(encoding="utf-8"))["dances"]
    assert len(dances) == 6
    for dance in dances:
        res = client.get(dance["audio"])
        assert res.status_code == 200
        assert len(res.data) > 10000

    songs = json.loads((FRONTEND / "assets" / "audio" / "songs" / "lyrics.json").read_text(encoding="utf-8"))["songs"]
    assert len(songs) == 10
    import wave
    from backend.generate_audio_assets import _master_vocal_stem, _rms

    for song in songs:
        assert isinstance(song.get("hasRealVocal"), bool)
        assert song.get("recordingStatus") in ("unrecorded", "approved")
        assert float(song["durationSec"]) >= 4.0
        for line in song["lyrics"]:
            assert "start" in line and "end" in line and line["start"] < line["end"]
            assert line["text"].strip()

        check_keys = ["audio", "backingAudio", "melodyCueAudio"]
        if song["hasRealVocal"]:
            assert song["vocalAudio"]
            check_keys.append("vocalAudio")
        else:
            assert song["vocalAudio"] is None

        for key in check_keys:
            res = client.get(song[key])
            assert res.status_code == 200
            assert len(res.data) > 10000

        back_wav = FRONTEND / song["backingAudio"].lstrip("/")
        mix_wav = FRONTEND / song["audio"].lstrip("/")
        stem_list = [("back", back_wav), ("mix", mix_wav)]
        if song["hasRealVocal"]:
            stem_list.append(("voc", FRONTEND / song["vocalAudio"].lstrip("/")))
        metrics = {}
        for label, wp in stem_list:
            with wave.open(str(wp), "rb") as wf:
                assert wf.getframerate() == 44100
                assert wf.getnchannels() == 1
                pcm = np.frombuffer(wf.readframes(wf.getnframes()), dtype=np.int16).astype(np.float32) / 32767.0
            peak = float(np.max(np.abs(pcm)))
            assert peak <= 0.90, f"Clipping/high peak {peak} in {wp.name}"
            metrics[label] = float(np.sqrt(np.mean(pcm * pcm)))
        if "voc" in metrics:
            assert metrics["back"] < metrics["voc"] * 0.6

    # Verify vocal mastering strips 40 Hz rumble cleanly without clipping vocal body
    t = np.linspace(0.0, 1.0, 44100, endpoint=False)
    dirty = 0.45 * np.sin(2.0 * np.pi * 40.0 * t) + 0.35 * np.sin(2.0 * np.pi * 320.0 * t)
    mastered = _master_vocal_stem(dirty.astype(np.float32), sr=44100)
    assert float(np.max(np.abs(mastered))) <= 0.88
    assert _rms(mastered) > 0.15

    # Verify real raw_vocals WAV ingestion resamples to 44.1kHz, updates duration, and keeps backing quieter
    import tempfile
    import backend.generate_audio_assets as gen

    orig_raw = gen.RAW_VOCALS_DIR
    try:
        with tempfile.TemporaryDirectory() as td:
            td_path = Path(td)
            gen.RAW_VOCALS_DIR = td_path
            fake_raw = td_path / "exam_wala_gaana.wav"
            t_raw = np.linspace(0.0, 6.5, int(22050 * 6.5), endpoint=False)
            sig = 0.08 * np.sin(2.0 * np.pi * 35.0 * t_raw) + 0.45 * np.sin(2.0 * np.pi * 440.0 * t_raw)
            gen._write_wav(fake_raw, sig.astype(np.float32), sr=22050)
            b_stem, v_stem, c_mix, has_real, actual_dur = gen._build_karaoke_stems(songs[0], idx_seed=0)
            assert has_real is True
            assert abs(actual_dur - 6.5) < 0.05
            assert _rms(b_stem) < _rms(v_stem) * 0.55
            assert float(np.max(np.abs(c_mix))) <= 0.99
    finally:
        gen.RAW_VOCALS_DIR = orig_raw

    for sfx in [
        "punch",
        "boing",
        "bounce",
        "reaction",
        "victory",
        "bat_hit",
        "six_cheer",
        "bowled",
        "whoosh",
        "hero_blast",
        "hero_cape",
        "hero_entry",
        "slap_windup",
        "slap_swing",
        "slap_paadaak",
        "slap_thunder",
        "slap_stars",
        "slap_react_arey",
        "slap_react_izzat",
        "slap_react_maine",
        "slap_react_baskar",
    ]:
        res = client.get(f"/assets/audio/sfx/{sfx}.wav")
        assert res.status_code == 200
        assert len(res.data) > 1000


def test_detect_face_endpoint_and_head_box(client):
    img_bytes = _make_portrait_bytes(size=(800, 900))
    res = client.post(
        "/api/detect-face",
        data={"image": (io.BytesIO(img_bytes), "portrait.png")},
        content_type="multipart/form-data",
    )
    assert res.status_code == 200
    payload = res.get_json()
    assert "face_detection" in payload
    assert payload["source_meta"]["original_width"] == 800
    assert payload["source_meta"]["original_height"] == 900

    # Verify padded head_box helper generously covers hair top, chin bottom, and both ears
    from backend.services.cartoon_service import _compute_padded_head_box

    head = _compute_padded_head_box(300, 300, 200, 200, 1000, 1000)
    hx, hy, hw, hh = head["pixels"]
    assert hx <= 210  # >= 0.45*fw side margin for left ear
    assert hy <= 160  # >= 0.70*fh top margin for hair & forehead
    assert hx + hw >= 590  # right ear margin
    assert hy + hh >= 580  # >= 0.40*fh bottom margin for jawline & chin


@pytest.mark.parametrize("bg_mode", ["original", "cutout"])
@pytest.mark.parametrize("size", [(640, 740), (900, 1400), (1400, 900)])
def test_complete_head_aspect_and_background_modes(client, bg_mode, size):
    img_bytes = _make_portrait_bytes(fmt="PNG", size=size)
    res = client.post(
        "/api/cartoonize",
        data={
            "image": (io.BytesIO(img_bytes), "portrait.png"),
            "style": "smooth",
            "bg_mode": bg_mode,
        },
        content_type="multipart/form-data",
    )
    assert res.status_code == 200
    payload = res.get_json()
    assert payload["bg_mode"] == bg_mode
    w, h = payload["width"], payload["height"]
    # Verify aspect ratio preserved with zero stretching
    expected_ratio = size[0] / float(size[1])
    actual_ratio = w / float(h)
    assert abs(expected_ratio - actual_ratio) < 0.015
    assert max(w, h) <= 1024 and max(w, h) >= 512


@pytest.mark.parametrize("style", ["smooth", "3d", "comic", "soft", "caricature"])
@pytest.mark.parametrize("fmt", ["PNG", "JPEG", "WEBP"])
def test_cartoonize_all_styles_and_formats(client, style, fmt):
    img_bytes = _make_portrait_bytes(fmt=fmt, size=(640, 640))
    res = client.post(
        "/api/cartoonize",
        data={
            "image": (io.BytesIO(img_bytes), f"face.{fmt.lower()}"),
            "style": style,
            "intensity": "65",
            "edge_strength": "55",
            "saturation": "60",
        },
        content_type="multipart/form-data",
    )
    assert res.status_code == 200
    payload = res.get_json()
    expected_style = {"soft": "smooth", "caricature": "3d"}.get(style, style)
    assert payload["style"] == expected_style
    assert payload["image_data_url"].startswith("data:image/png;base64,")
    # Never unnecessarily downscaled below 512px when source >= 512px
    assert payload["width"] == 640
    assert payload["height"] == 640
    assert payload["pipeline_metrics"]["processed_dimensions"] == [640, 640]


def test_high_resolution_aspect_preservation_and_metrics(client):
    # High-res 1600x2000 portrait (4:5 aspect ratio)
    hi_res = _make_portrait_bytes(fmt="JPEG", size=(1600, 2000))
    res = client.post(
        "/api/cartoonize",
        data={"image": (io.BytesIO(hi_res), "hires.jpg"), "style": "smooth"},
        content_type="multipart/form-data",
    )
    assert res.status_code == 200
    payload = res.get_json()
    # Scaled proportionally to TARGET_MAX_DIM=1024 -> 819x1024 (no stretching, >= 512px)
    assert payload["height"] == 1024
    assert payload["width"] == 819
    metrics = payload["pipeline_metrics"]
    assert metrics["original_dimensions"] == [1600, 2000]
    assert metrics["output_compression"] == "lossless_png"


@pytest.mark.parametrize(
    "skin_rgb,face_ratio,lighting_gain",
    [
        ((242, 204, 184), (0.62, 0.64), 1.0),   # Fair skin, rounder face, normal light
        ((206, 152, 114), (0.52, 0.74), 1.08),  # Medium/olive skin, oval face, bright
        ((152, 100, 72), (0.46, 0.78), 0.95),   # Brown skin, narrower face
        ((96, 62, 48), (0.56, 0.72), 0.85),     # Deep skin tone, softer/dimmer lighting
    ],
)
def test_skin_tone_lighting_and_sharpness_quality(client, skin_rgb, face_ratio, lighting_gain):
    src_bytes = _make_portrait_bytes(
        fmt="PNG",
        size=(600, 600),
        skin_rgb=skin_rgb,
        face_ratio=face_ratio,
        lighting_gain=lighting_gain,
    )
    src_bgr = cv2.imdecode(np.frombuffer(src_bytes, np.uint8), cv2.IMREAD_COLOR)
    src_lab = cv2.cvtColor(src_bgr, cv2.COLOR_BGR2Lab).astype(np.float32)

    for style in ("smooth", "3d", "comic"):
        res = client.post(
            "/api/cartoonize",
            data={"image": (io.BytesIO(src_bytes), "test.png"), "style": style},
            content_type="multipart/form-data",
        )
        assert res.status_code == 200
        out_bgr = _decode_data_url_to_bgr(res.get_json()["image_data_url"])
        assert out_bgr.shape == (600, 600, 3)

        # Verify natural skin chroma preserved (center cheek ROI LAB a/b delta stays natural)
        out_lab = cv2.cvtColor(out_bgr, cv2.COLOR_BGR2Lab).astype(np.float32)
        roi_src = src_lab[240:340, 240:360]
        roi_out = out_lab[240:340, 240:360]
        chroma_shift = np.sqrt(
            (roi_src[:, :, 1].mean() - roi_out[:, :, 1].mean()) ** 2
            + (roi_src[:, :, 2].mean() - roi_out[:, :, 2].mean()) ** 2
        )
        assert chroma_shift < 18.0, f"Excessive skin chroma shift ({chroma_shift:.1f}) for {style}"

        # Verify facial features stay sharp (eye-region Laplacian variance remains healthy)
        eye_crop = cv2.cvtColor(out_bgr[200:290, 170:430], cv2.COLOR_BGR2GRAY)
        sharpness = cv2.Laplacian(eye_crop, cv2.CV_64F).var()
        assert sharpness > 40.0, f"Eye detail too blurry ({sharpness:.1f}) for {style}"


def test_cartoonize_crop_and_validation_errors(client):
    bad = client.post(
        "/api/cartoonize",
        data={"image": (io.BytesIO(b"not an image"), "bad.png")},
        content_type="multipart/form-data",
    )
    assert bad.status_code == 400
    assert "error" in bad.get_json()

    tiny = _make_portrait_bytes(size=(32, 32))
    small_res = client.post(
        "/api/cartoonize",
        data={"image": (io.BytesIO(tiny), "tiny.png")},
        content_type="multipart/form-data",
    )
    assert small_res.status_code == 400

    img_bytes = _make_portrait_bytes(size=(800, 800))
    cropped = client.post(
        "/api/cartoonize",
        data={
            "image": (io.BytesIO(img_bytes), "face.png"),
            "style": "comic",
            "crop_x": "0.1",
            "crop_y": "0.1",
            "crop_w": "0.8",
            "crop_h": "0.8",
        },
        content_type="multipart/form-data",
    )
    assert cropped.status_code == 200
    assert cropped.get_json()["width"] == 640
