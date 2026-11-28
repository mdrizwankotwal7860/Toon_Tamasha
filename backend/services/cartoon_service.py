"""Local OpenCV high-resolution cartoonization and face-framing service (zero paid APIs)."""

from __future__ import annotations

import base64
import io
import logging
import time
from dataclasses import dataclass
from typing import Any

import cv2
import numpy as np
from PIL import Image, ImageOps, UnidentifiedImageError

logger = logging.getLogger("toon_tamasha.cartoon")

ALLOWED_FORMATS = {"JPEG", "PNG", "WEBP"}
ALLOWED_BG_MODES = {"original", "cutout"}
CANONICAL_STYLES = {"smooth", "3d", "comic"}
STYLE_ALIASES = {
    "smooth": "smooth",
    "smooth cartoon": "smooth",
    "soft": "smooth",
    "3d": "3d",
    "3d cartoon": "3d",
    "caricature": "3d",
    "comic": "comic",
    "comic cartoon": "comic",
}
MAX_FILE_BYTES = 10 * 1024 * 1024  # 10 MB
MIN_DIMENSION = 64
MAX_DIMENSION = 8000
TARGET_MAX_DIM = 1024


class ImageValidationError(ValueError):
    """Raised when an uploaded image fails format, size, or dimension checks."""


@dataclass(frozen=True)
class CartoonOptions:
    """Validated parameters controlling the local OpenCV cartoonization pipeline."""

    style: str = "smooth"
    intensity: float = 0.65
    edge_strength: float = 0.55
    saturation: float = 0.60
    bg_mode: str = "original"
    crop_box: tuple[float, float, float, float] | None = None

    @classmethod
    def from_raw(
        cls,
        style: str | None = None,
        intensity: float | str | None = None,
        edge_strength: float | str | None = None,
        saturation: float | str | None = None,
        bg_mode: str | None = None,
        crop_box: tuple[float, float, float, float] | None = None,
    ) -> "CartoonOptions":
        """Normalize raw request parameters into bounded values."""
        raw_style = (style or "smooth").strip().lower()
        clean_style = STYLE_ALIASES.get(raw_style)
        if clean_style not in CANONICAL_STYLES:
            raise ImageValidationError(
                f"Unsupported cartoon style '{raw_style}'. Choose from: smooth, 3d, comic."
            )

        clean_bg = (bg_mode or "original").strip().lower()
        if clean_bg not in ALLOWED_BG_MODES:
            clean_bg = "original"

        return cls(
            style=clean_style,
            intensity=_clamp_unit(intensity, default=0.65),
            edge_strength=_clamp_unit(edge_strength, default=0.55),
            saturation=_clamp_unit(saturation, default=0.60),
            bg_mode=clean_bg,
            crop_box=crop_box,
        )


def _clamp_unit(raw_value: float | str | None, default: float) -> float:
    """Convert either 0..1 or 0..100 numeric input into a clamped 0.0..1.0 float."""
    if raw_value is None or raw_value == "":
        return default
    try:
        val = float(raw_value)
    except (TypeError, ValueError) as exc:
        raise ImageValidationError(f"Invalid numeric parameter: {raw_value}") from exc
    if val > 1.0:
        val = val / 100.0
    return max(0.0, min(1.0, val))


def _load_face_cascade() -> cv2.CascadeClassifier | None:
    """Load OpenCV's built-in frontal face Haar cascade without external downloads."""
    try:
        cascade_path = cv2.data.haarcascades + "haarcascade_frontalface_default.xml"
        cascade = cv2.CascadeClassifier(cascade_path)
        return None if cascade.empty() else cascade
    except Exception:
        return None


_FACE_CASCADE = _load_face_cascade()


def decode_and_validate_image(raw_bytes: bytes) -> tuple[np.ndarray, dict[str, Any]]:
    """Decode uploaded bytes, validate format/dimensions, and apply EXIF orientation."""
    if not raw_bytes:
        raise ImageValidationError("Uploaded file is empty.")
    if len(raw_bytes) > MAX_FILE_BYTES:
        raise ImageValidationError(
            f"Image exceeds maximum allowed size of {MAX_FILE_BYTES // (1024 * 1024)} MB."
        )

    try:
        with Image.open(io.BytesIO(raw_bytes)) as img:
            img_format = (img.format or "").upper()
            if img_format not in ALLOWED_FORMATS:
                raise ImageValidationError(
                    f"Unsupported image format '{img_format or 'unknown'}'. Please upload JPEG, PNG, or WEBP."
                )
            width, height = img.size
            if width < MIN_DIMENSION or height < MIN_DIMENSION:
                raise ImageValidationError(
                    f"Image dimensions ({width}x{height}) are too small. Minimum is {MIN_DIMENSION}x{MIN_DIMENSION}."
                )
            if width > MAX_DIMENSION or height > MAX_DIMENSION:
                raise ImageValidationError(
                    f"Image dimensions ({width}x{height}) exceed maximum {MAX_DIMENSION}px."
                )

            oriented = ImageOps.exif_transpose(img)
            if oriented.mode in ("RGBA", "LA") or (
                oriented.mode == "P" and "transparency" in oriented.info
            ):
                rgba = oriented.convert("RGBA")
                backdrop = Image.new("RGBA", rgba.size, (248, 245, 255, 255))
                composed = Image.alpha_composite(backdrop, rgba).convert("RGB")
            else:
                composed = oriented.convert("RGB")
    except ImageValidationError:
        raise
    except (UnidentifiedImageError, OSError) as exc:
        raise ImageValidationError("Could not read image file. Please upload a valid JPEG, PNG, or WEBP.") from exc

    rgb_array = np.array(composed, dtype=np.uint8)
    bgr_array = cv2.cvtColor(rgb_array, cv2.COLOR_RGB2BGR)
    meta = {
        "source_format": img_format,
        "source_bytes": len(raw_bytes),
        "original_width": int(bgr_array.shape[1]),
        "original_height": int(bgr_array.shape[0]),
    }
    return bgr_array, meta


def apply_normalized_crop(
    image: np.ndarray, crop_box: tuple[float, float, float, float] | None
) -> np.ndarray:
    """Apply an optional normalized (x, y, w, h) crop in [0, 1] coordinates without distortion."""
    if crop_box is None:
        return image
    h, w = image.shape[:2]
    nx, ny, nw, nh = crop_box
    x1 = max(0, min(w - 1, int(round(nx * w))))
    y1 = max(0, min(h - 1, int(round(ny * h))))
    cw = max(MIN_DIMENSION, int(round(nw * w)))
    ch = max(MIN_DIMENSION, int(round(nh * h)))
    x2 = min(w, x1 + cw)
    y2 = min(h, y1 + ch)
    if (x2 - x1) < 16 or (y2 - y1) < 16:
        return image
    return image[y1:y2, x1:x2]


def resize_preserving_aspect(image: np.ndarray, max_dim: int = TARGET_MAX_DIM) -> np.ndarray:
    """Only downscale images larger than max_dim; keep original resolution at <= max_dim."""
    h, w = image.shape[:2]
    longest = max(h, w)
    if longest <= max_dim:
        return image
    scale = max_dim / float(longest)
    new_w = max(2, int(round(w * scale)))
    new_h = max(2, int(round(h * scale)))
    return cv2.resize(image, (new_w, new_h), interpolation=cv2.INTER_AREA)


def _compute_padded_head_box(
    fx: int, fy: int, fw: int, fh: int, img_w: int, img_h: int
) -> dict[str, Any]:
    """Expand inner Haar face box generously so full hair, forehead, ears, jaw, and chin fit."""
    pad_top = int(round(fh * 0.72))
    pad_bottom = int(round(fh * 0.42))
    pad_side = int(round(fw * 0.48))

    x1 = max(0, fx - pad_side)
    y1 = max(0, fy - pad_top)
    x2 = min(img_w, fx + fw + pad_side)
    y2 = min(img_h, fy + fh + pad_bottom)

    hw = max(1, x2 - x1)
    hh = max(1, y2 - y1)
    return {
        "x": round(x1 / float(img_w), 4),
        "y": round(y1 / float(img_h), 4),
        "w": round(hw / float(img_w), 4),
        "h": round(hh / float(img_h), 4),
        "pixels": [int(x1), int(y1), int(hw), int(hh)],
    }


def detect_primary_face(image: np.ndarray) -> dict[str, Any]:
    """Detect the largest front-facing face using OpenCV Haar cascades if available."""
    if _FACE_CASCADE is None:
        return {"face_detected": False, "box": None, "head_box": None, "pixels": None}

    h, w = image.shape[:2]
    # Run cascade on a balanced grayscale copy if image is huge, then map back to full coords.
    detect_scale = 1.0
    max_side = max(h, w)
    if max_side > 900:
        detect_scale = 900.0 / float(max_side)
        small_w = max(64, int(round(w * detect_scale)))
        small_h = max(64, int(round(h * detect_scale)))
        gray = cv2.cvtColor(cv2.resize(image, (small_w, small_h), interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2GRAY)
    else:
        gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)

    gray = cv2.equalizeHist(gray)
    gh, gw = gray.shape[:2]
    min_side = max(32, int(min(gh, gw) * 0.14))
    faces = _FACE_CASCADE.detectMultiScale(
        gray,
        scaleFactor=1.08,
        minNeighbors=5,
        minSize=(min_side, min_side),
    )
    if len(faces) == 0:
        return {"face_detected": False, "box": None, "head_box": None, "pixels": None}

    fx_s, fy_s, fw_s, fh_s = max(faces, key=lambda rect: int(rect[2]) * int(rect[3]))
    inv = 1.0 / detect_scale
    fx = int(round(fx_s * inv))
    fy = int(round(fy_s * inv))
    fw = int(round(fw_s * inv))
    fh = int(round(fh_s * inv))

    return {
        "face_detected": True,
        "box": {
            "x": round(fx / float(w), 4),
            "y": round(fy / float(h), 4),
            "w": round(fw / float(w), 4),
            "h": round(fh / float(h), 4),
        },
        "pixels": [fx, fy, fw, fh],
        "head_box": _compute_padded_head_box(fx, fy, fw, fh, w, h),
    }


def _controlled_smooth(
    image: np.ndarray, intensity: float, passes: int = 2, sigma_r: float = 0.28
) -> np.ndarray:
    """Apply full-resolution edge-preserving & bilateral smoothing without downsampling blur."""
    res_scale = max(0.8, min(1.8, max(image.shape[:2]) / 640.0))
    sigma_s = 32.0 + intensity * 28.0
    epf = cv2.edgePreservingFilter(
        image,
        flags=cv2.RECURS_FILTER,
        sigma_s=float(sigma_s),
        sigma_r=float(sigma_r),
    )

    out = epf
    d = 7 if res_scale <= 1.2 else 9
    sigma_c = int(round(22 + intensity * 24))
    sigma_sp = int(round(16 * res_scale + intensity * 14))
    for _ in range(passes):
        out = cv2.bilateralFilter(out, d=d, sigmaColor=sigma_c, sigmaSpace=sigma_sp)
    return out


def _preserve_micro_detail(
    original: np.ndarray, smoothed: np.ndarray, detail_amount: float = 0.24
) -> np.ndarray:
    """Blend subtle edge-gated facial micro-detail (eyes, iris, lashes, lips) back cleanly."""
    if detail_amount <= 0.0:
        return smoothed
    orig_lab = cv2.cvtColor(original, cv2.COLOR_BGR2Lab).astype(np.float32)
    sm_lab = cv2.cvtColor(smoothed, cv2.COLOR_BGR2Lab).astype(np.float32)

    orig_l = orig_lab[:, :, 0]
    blur_l = cv2.GaussianBlur(orig_l, (0, 0), sigmaX=1.3)
    high_freq = orig_l - blur_l

    # Gate detail restoration by local gradient strength so flat skin stays smooth.
    gx = cv2.Scharr(sm_lab[:, :, 0], cv2.CV_32F, 1, 0)
    gy = cv2.Scharr(sm_lab[:, :, 0], cv2.CV_32F, 0, 1)
    grad = np.sqrt(gx * gx + gy * gy)
    gate = np.clip((grad - 18.0) / 85.0, 0.0, 1.0)

    sm_lab[:, :, 0] = np.clip(sm_lab[:, :, 0] + high_freq * gate * detail_amount, 0.0, 255.0)
    return cv2.cvtColor(sm_lab.astype(np.uint8), cv2.COLOR_Lab2BGR)


def _soft_lab_cel_shading(
    image: np.ndarray, levels: int = 10, blend_strength: float = 0.32
) -> np.ndarray:
    """Apply smooth cel-shading strictly on CIELAB luminance L so skin tones never shift hue."""
    lab = cv2.cvtColor(image, cv2.COLOR_BGR2Lab).astype(np.float32)
    L = lab[:, :, 0]
    step = 255.0 / max(4.0, float(levels))
    phase = L / step
    base_bin = np.floor(phase)
    frac = phase - base_bin
    # Smooth S-curve between luminance bands prevents harsh contour banding on cheeks.
    smooth_frac = 0.5 + 0.5 * np.tanh((frac - 0.5) * 4.0)
    quant_L = (base_bin + smooth_frac) * step
    lab[:, :, 0] = np.clip(L * (1.0 - blend_strength) + quant_L * blend_strength, 0.0, 255.0)
    return cv2.cvtColor(lab.astype(np.uint8), cv2.COLOR_Lab2BGR)


def _enhance_natural_vibrancy(
    image: np.ndarray, saturation_level: float, contrast_gain: float = 1.05
) -> np.ndarray:
    """Lift vibrancy gently without oversaturating skin tones or blowing highlights."""
    hsv = cv2.cvtColor(image, cv2.COLOR_BGR2HSV).astype(np.float32)
    sat = hsv[:, :, 1] / 255.0
    # Selective vibrance: boost muted hues slightly more than already rich skin hues.
    boost = (saturation_level - 0.5) * 0.42 + 0.10
    hsv[:, :, 1] = np.clip((sat + boost * sat * (1.0 - sat * 0.45)) * 255.0, 0.0, 255.0)
    val = hsv[:, :, 2]
    hsv[:, :, 2] = np.clip((val - 128.0) * contrast_gain + 130.0, 0.0, 255.0)
    return cv2.cvtColor(hsv.astype(np.uint8), cv2.COLOR_HSV2BGR)


def _extract_clean_outlines(
    smoothed_bgr: np.ndarray, edge_strength: float, bold: bool = False
) -> np.ndarray:
    """Extract smooth, anti-aliased structural contours (0.0=clear, 1.0=ink line)."""
    lab_l = cv2.cvtColor(smoothed_bgr, cv2.COLOR_BGR2Lab)[:, :, 0].astype(np.float32)
    # Multi-scale Scharr gradient on smoothed luminance ignores skin pores cleanly.
    gx = cv2.Scharr(lab_l, cv2.CV_32F, 1, 0) / 16.0
    gy = cv2.Scharr(lab_l, cv2.CV_32F, 0, 1) / 16.0
    grad_mag = np.sqrt(gx * gx + gy * gy)

    # Subtle Difference-of-Gaussians reinforces eye/lip boundaries cleanly.
    g1 = cv2.GaussianBlur(lab_l, (0, 0), sigmaX=1.0)
    g2 = cv2.GaussianBlur(lab_l, (0, 0), sigmaX=2.2)
    dog_dark = np.maximum(0.0, g2 - g1)

    combined = grad_mag * 0.72 + dog_dark * 2.2

    low_thr = 14.0 - edge_strength * 5.5
    high_thr = (28.0 if bold else 36.0) - edge_strength * 8.0
    high_thr = max(low_thr + 4.0, high_thr)

    line_alpha = np.clip((combined - low_thr) / (high_thr - low_thr), 0.0, 1.0)
    if bold and edge_strength > 0.45:
        kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2, 2))
        line_alpha = cv2.dilate(line_alpha, kernel, iterations=1)

    # Soft Gaussian anti-aliasing eliminates staircase pixelation along contours.
    line_alpha = cv2.GaussianBlur(line_alpha, (0, 0), sigmaX=0.65)
    return np.clip(line_alpha, 0.0, 1.0)


def _composite_soft_ink(
    color_bgr: np.ndarray, line_alpha: np.ndarray, ink_opacity: float
) -> np.ndarray:
    """Blend soft anti-aliased deep indigo-charcoal outlines onto colored cartoon pixels."""
    ink_bgr = np.array([38, 22, 28], dtype=np.float32)
    alpha = (line_alpha * ink_opacity)[:, :, np.newaxis]
    blended = color_bgr.astype(np.float32) * (1.0 - alpha) + ink_bgr * alpha
    return np.clip(blended, 0, 255).astype(np.uint8)


def _apply_3d_lighting_shading(
    image: np.ndarray, intensity: float, face_box: dict[str, Any] | None
) -> np.ndarray:
    """Create a smooth rounded 3D-shaded look via gentle radial depth & highlight shaping."""
    h, w = image.shape[:2]
    if face_box:
        cx = (face_box["x"] + face_box["w"] * 0.5) * w
        cy = (face_box["y"] + face_box["h"] * 0.45) * h
        rad = max(w, h) * max(0.35, max(face_box["w"], face_box["h"]) * 0.85)
    else:
        cx, cy = w * 0.5, h * 0.45
        rad = min(w, h) * 0.48

    yy, xx = np.indices((h, w), dtype=np.float32)
    dist = np.sqrt((xx - cx) ** 2 + (yy - cy) ** 2)
    norm = np.clip(dist / max(1.0, rad), 0.0, 1.25)

    # Soft center highlight + gentle outer ambient curve gives rounded sculpted volume.
    sculpt = 1.0 + (0.07 + intensity * 0.06) * np.exp(-(norm ** 2) * 2.1) - (0.06 + intensity * 0.05) * (norm ** 1.6)
    lab = cv2.cvtColor(image, cv2.COLOR_BGR2Lab).astype(np.float32)
    lab[:, :, 0] = np.clip(lab[:, :, 0] * sculpt, 0.0, 255.0)
    return cv2.cvtColor(lab.astype(np.uint8), cv2.COLOR_Lab2BGR)


def _render_smooth_cartoon(image: np.ndarray, options: CartoonOptions) -> np.ndarray:
    """Style A (SMOOTH CARTOON): Soft shading, fine outlines, natural facial details."""
    smoothed = _controlled_smooth(image, options.intensity, passes=2, sigma_r=0.26)
    detailed = _preserve_micro_detail(image, smoothed, detail_amount=0.28)
    shaded = _soft_lab_cel_shading(detailed, levels=12, blend_strength=0.22 + options.intensity * 0.14)
    vibrant = _enhance_natural_vibrancy(shaded, options.saturation, contrast_gain=1.03)
    outlines = _extract_clean_outlines(smoothed, options.edge_strength * 0.85, bold=False)
    ink_opacity = 0.18 + options.edge_strength * 0.28
    return _composite_soft_ink(vibrant, outlines, ink_opacity=ink_opacity)


def _render_3d_cartoon(
    image: np.ndarray, options: CartoonOptions, face_box: dict[str, Any] | None
) -> np.ndarray:
    """Style B (3D CARTOON): Rounded appearance, vibrant colours, smooth facial rendering."""
    smoothed = _controlled_smooth(image, min(1.0, options.intensity + 0.08), passes=3, sigma_r=0.32)
    detailed = _preserve_micro_detail(image, smoothed, detail_amount=0.24)
    sculpted = _apply_3d_lighting_shading(detailed, options.intensity, face_box)
    shaded = _soft_lab_cel_shading(sculpted, levels=14, blend_strength=0.18)
    vibrant = _enhance_natural_vibrancy(shaded, min(1.0, options.saturation + 0.12), contrast_gain=1.07)
    outlines = _extract_clean_outlines(smoothed, options.edge_strength * 0.65, bold=False)
    ink_opacity = 0.08 + options.edge_strength * 0.18
    return _composite_soft_ink(vibrant, outlines, ink_opacity=ink_opacity)


def _render_comic_cartoon(image: np.ndarray, options: CartoonOptions) -> np.ndarray:
    """Style C (COMIC CARTOON): Bold but clean outlines, vibrant colours, expressive appearance."""
    smoothed = _controlled_smooth(image, options.intensity, passes=2, sigma_r=0.28)
    detailed = _preserve_micro_detail(image, smoothed, detail_amount=0.25)
    shaded = _soft_lab_cel_shading(detailed, levels=8, blend_strength=0.34 + options.intensity * 0.16)
    vibrant = _enhance_natural_vibrancy(shaded, min(1.0, options.saturation + 0.10), contrast_gain=1.08)
    outlines = _extract_clean_outlines(smoothed, min(1.0, options.edge_strength + 0.10), bold=True)
    ink_opacity = 0.46 + options.edge_strength * 0.34
    return _composite_soft_ink(vibrant, outlines, ink_opacity=ink_opacity)


def _extract_safe_head_alpha(
    bgr_img: np.ndarray, face_box: dict[str, Any] | None
) -> tuple[np.ndarray | None, bool]:
    """Conservatively separate outer backdrop from head/hair/ears via seeded GrabCut.

    Returns (alpha_uint8_or_None, cutout_applied). If segmentation appears over-aggressive
    and risks clipping hair, ears, or facial features, returns (None, False) so the
    original background is safely preserved instead of damaging the face.
    """
    h, w = bgr_img.shape[:2]
    scale = min(1.0, 360.0 / float(max(h, w)))
    sw = max(64, int(round(w * scale)))
    sh = max(64, int(round(h * scale)))
    small = cv2.resize(bgr_img, (sw, sh), interpolation=cv2.INTER_AREA) if scale < 1.0 else bgr_img

    mask = np.full((sh, sw), cv2.GC_PR_BGD, dtype=np.uint8)
    # Definite background only in extreme outer corner/edge margins
    border = max(3, int(round(min(sw, sh) * 0.05)))
    mask[:border, :border] = cv2.GC_BGD
    mask[:border, -border:] = cv2.GC_BGD

    if face_box:
        cx = int(round((face_box["x"] + face_box["w"] * 0.5) * sw))
        cy = int(round((face_box["y"] + face_box["h"] * 0.45) * sh))
        core_rx = max(12, int(round(face_box["w"] * sw * 0.46)))
        core_ry = max(14, int(round(face_box["h"] * sh * 0.56)))
        head_rx = max(core_rx + 8, int(round(face_box["w"] * sw * 0.86)))
        head_ry = max(core_ry + 10, int(round(face_box["h"] * sh * 0.96)))
    else:
        cx, cy = sw // 2, int(round(sh * 0.48))
        core_rx, core_ry = int(round(sw * 0.24)), int(round(sh * 0.31))
        head_rx, head_ry = int(round(sw * 0.42)), int(round(sh * 0.46))

    # Probable foreground covers generous head + hair + ears + chin region
    cv2.ellipse(mask, (cx, cy), (head_rx, head_ry), 0, 0, 360, int(cv2.GC_PR_FGD), -1)
    # Definite foreground locks central face (eyes, nose, mouth, forehead, chin)
    cv2.ellipse(mask, (cx, cy), (core_rx, core_ry), 0, 0, 360, int(cv2.GC_FGD), -1)

    bgd_model = np.zeros((1, 65), np.float64)
    fgd_model = np.zeros((1, 65), np.float64)
    try:
        cv2.grabCut(small, mask, None, bgd_model, fgd_model, 3, cv2.GC_INIT_WITH_MASK)
    except cv2.error:
        return None, False

    fg_binary = np.where((mask == cv2.GC_FGD) | (mask == cv2.GC_PR_FGD), 255, 0).astype(np.uint8)
    # Close tiny interior holes while preserving outer hair boundary
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7))
    fg_clean = cv2.morphologyEx(fg_binary, cv2.MORPH_CLOSE, kernel)

    # Safety check: ensure we kept a valid portrait without eating core face or keeping 100% rect
    fg_ratio = float(np.count_nonzero(fg_clean)) / float(fg_clean.size)
    core_check = np.zeros_like(fg_clean)
    cv2.ellipse(core_check, (cx, cy), (core_rx, core_ry), 0, 0, 360, 255, -1)
    core_kept = float(np.count_nonzero(fg_clean & core_check)) / float(max(1, np.count_nonzero(core_check)))
    if fg_ratio < 0.30 or fg_ratio > 0.96 or core_kept < 0.92:
        return None, False

    alpha_full = cv2.resize(fg_clean, (w, h), interpolation=cv2.INTER_LINEAR)
    alpha_feathered = cv2.GaussianBlur(alpha_full, (0, 0), sigmaX=2.2)
    return np.clip(alpha_feathered, 0, 255).astype(np.uint8), True


def cartoonize_image_bytes(raw_bytes: bytes, options: CartoonOptions) -> dict[str, Any]:
    """Run the full high-resolution local OpenCV cartoon conversion pipeline."""
    t_start = time.perf_counter()

    bgr_img, meta = decode_and_validate_image(raw_bytes)
    cropped = apply_normalized_crop(bgr_img, options.crop_box)
    crop_h, crop_w = cropped.shape[:2]
    working = resize_preserving_aspect(cropped, max_dim=TARGET_MAX_DIM)
    face_info = detect_primary_face(working)

    if options.style == "smooth":
        cartoon_bgr = _render_smooth_cartoon(working, options)
    elif options.style == "3d":
        cartoon_bgr = _render_3d_cartoon(working, options, face_info.get("box"))
    else:
        cartoon_bgr = _render_comic_cartoon(working, options)

    cutout_applied = False
    output_img = cartoon_bgr
    if options.bg_mode == "cutout":
        alpha, cutout_applied = _extract_safe_head_alpha(working, face_info.get("box"))
        if cutout_applied and alpha is not None:
            bgra = cv2.cvtColor(cartoon_bgr, cv2.COLOR_BGR2BGRA)
            bgra[:, :, 3] = alpha
            output_img = bgra

    success, encoded = cv2.imencode(".png", output_img, [cv2.IMWRITE_PNG_COMPRESSION, 3])
    if not success:
        raise RuntimeError("Failed to encode cartoonized PNG output.")

    png_bytes = encoded.tobytes()
    b64_png = base64.b64encode(png_bytes).decode("ascii")
    elapsed_ms = round((time.perf_counter() - t_start) * 1000.0, 1)

    out_h, out_w = output_img.shape[:2]
    pipeline_metrics = {
        "original_dimensions": [meta["original_width"], meta["original_height"]],
        "cropped_dimensions": [int(crop_w), int(crop_h)],
        "detected_face_dimensions": face_info.get("pixels"),
        "processed_dimensions": [int(out_w), int(out_h)],
        "source_format": meta["source_format"],
        "source_bytes": meta["source_bytes"],
        "output_format": "PNG",
        "output_compression": "lossless_png_rgba" if cutout_applied else "lossless_png",
        "output_bytes": len(png_bytes),
        "bg_mode": options.bg_mode,
        "cutout_applied": cutout_applied,
    }

    logger.info(
        "Cartoonize[%s,bg=%s]: orig=%s crop=%s face=%s out=%s fmt=%s->PNG (%d bytes, %.1fms)",
        options.style,
        options.bg_mode,
        pipeline_metrics["original_dimensions"],
        pipeline_metrics["cropped_dimensions"],
        pipeline_metrics["detected_face_dimensions"],
        pipeline_metrics["processed_dimensions"],
        meta["source_format"],
        len(png_bytes),
        elapsed_ms,
    )

    return {
        "image_data_url": f"data:image/png;base64,{b64_png}",
        "png_bytes": png_bytes,
        "width": int(out_w),
        "height": int(out_h),
        "style": options.style,
        "bg_mode": options.bg_mode,
        "cutout_applied": cutout_applied,
        "intensity": round(options.intensity, 2),
        "edge_strength": round(options.edge_strength, 2),
        "saturation": round(options.saturation, 2),
        "face_detection": face_info,
        "source_meta": meta,
        "pipeline_metrics": pipeline_metrics,
        "processing_ms": elapsed_ms,
        "engine": "Local OpenCV Computer Vision Filters (Zero Paid API)",
    }


def detect_face_in_bytes(raw_bytes: bytes) -> dict[str, Any]:
    """Validate uploaded bytes and return optional Haar cascade face & head framing suggestion."""
    bgr_img, meta = decode_and_validate_image(raw_bytes)
    working = resize_preserving_aspect(bgr_img, max_dim=TARGET_MAX_DIM)
    face_info = detect_primary_face(working)
    return {
        "source_meta": meta,
        "face_detection": face_info,
        "analysis_dimensions": [int(working.shape[1]), int(working.shape[0])],
    }
