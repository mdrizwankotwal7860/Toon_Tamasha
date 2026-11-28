/**
 * TOON TAMASHA - Local Session Storage & Privacy Manager
 * Preserves full-resolution cartoonized avatar PNGs in the session without
 * downgrading resolution across activities or Recent Creations switching.
 */

const SESSION_AVATAR_KEY = "toon_tamasha_active_avatar_v1";
const RECENT_CREATIONS_KEY = "toon_tamasha_recent_creations_v1";
const PUNCH_HIGHSCORE_KEY = "toon_tamasha_punch_highscore_v1";
const MAX_RECENT_ITEMS = 4;

export function createDefaultAvatarProfile() {
  return {
    id: "",
    name: "My Toon Star",
    cartoonDataUrl: "",
    originalThumbUrl: "",
    width: 0,
    height: 0,
    style: "smooth",
    bgMode: "original",
    intensity: 65,
    edgeStrength: 55,
    saturation: 60,
    faceTransform: {
      offsetX: 0,
      offsetY: 0,
      scale: 1.0,
      rotation: 0,
    },
    mouthTransform: {
      enabled: true,
      xPct: 50,
      yPct: 74,
      widthPct: 21,
      closedHeightPct: 2.5,
      openHeightPct: 12,
      rotation: 0,
      jawIntensity: 1.0,
    },
    outfit: {
      bodyStyle: "arcade",
      accessory: "none",
      superheroId: null,
      cricketJerseyColor: "#1d4ed8",
      customHero: {
        primaryColor: "#dc2626",
        secondaryColor: "#facc15",
        capeColor: "#2563eb",
        hasCape: true,
        emblem: "star",
        gloves: "armoured",
        boots: "metal",
        accessory: "none",
      },
    },
    createdAt: null,
  };
}

export function loadActiveAvatar() {
  try {
    const raw = sessionStorage.getItem(SESSION_AVATAR_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.cartoonDataUrl) return null;
    const defaults = createDefaultAvatarProfile();
    const rawMouth = parsed.mouthTransform || {};
    return {
      ...defaults,
      ...parsed,
      faceTransform: { ...defaults.faceTransform, ...(parsed.faceTransform || {}) },
      mouthTransform: {
        ...defaults.mouthTransform,
        ...rawMouth,
        // Guard against legacy oversized or out-of-range mouth offsets
        xPct: Number.isFinite(rawMouth.xPct) ? rawMouth.xPct : defaults.mouthTransform.xPct,
        yPct: Number.isFinite(rawMouth.yPct) ? rawMouth.yPct : defaults.mouthTransform.yPct,
        widthPct: Number.isFinite(rawMouth.widthPct) ? rawMouth.widthPct : defaults.mouthTransform.widthPct,
        closedHeightPct: Number.isFinite(rawMouth.closedHeightPct) ? rawMouth.closedHeightPct : defaults.mouthTransform.closedHeightPct,
        openHeightPct: Number.isFinite(rawMouth.openHeightPct) ? rawMouth.openHeightPct : defaults.mouthTransform.openHeightPct,
      },
      outfit: {
        ...defaults.outfit,
        ...(parsed.outfit || {}),
        customHero: {
          ...defaults.outfit.customHero,
          ...(parsed.outfit?.customHero || {}),
        },
      },
    };
  } catch {
    return null;
  }
}

export function saveActiveAvatar(profile) {
  try {
    sessionStorage.setItem(SESSION_AVATAR_KEY, JSON.stringify(profile));
    return true;
  } catch {
    // If originalThumbUrl pushes over session quota, store without originalThumbUrl while keeping full-res cartoonDataUrl
    try {
      const compact = { ...profile, originalThumbUrl: "" };
      sessionStorage.setItem(SESSION_AVATAR_KEY, JSON.stringify(compact));
      return true;
    } catch {
      return false;
    }
  }
}

export function clearActiveAvatar() {
  try {
    sessionStorage.removeItem(SESSION_AVATAR_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function loadRecentCreations() {
  try {
    const raw = localStorage.getItem(RECENT_CREATIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function createCompactThumbnail(dataUrl, size = 180) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext("2d");
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      const minSide = Math.min(img.width, img.height);
      const sx = (img.width - minSide) / 2;
      const sy = (img.height - minSide) / 2;
      ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
      resolve(canvas.toDataURL("image/png"));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

export async function createAspectPreservingResize(dataUrl, maxDim = 592) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const longest = Math.max(img.width, img.height);
      if (longest <= maxDim) {
        resolve({ url: dataUrl, width: img.width, height: img.height });
        return;
      }
      const scale = maxDim / longest;
      const w = Math.max(2, Math.round(img.width * scale));
      const h = Math.max(2, Math.round(img.height * scale));
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(img, 0, 0, w, h);
      resolve({ url: canvas.toDataURL("image/png"), width: w, height: h });
    };
    img.onerror = () => resolve({ url: dataUrl, width: 0, height: 0 });
    img.src = dataUrl;
  });
}

export async function saveRecentCreation(profile) {
  if (!profile || !profile.cartoonDataUrl) return loadRecentCreations();
  try {
    const thumb = await createCompactThumbnail(profile.cartoonDataUrl, 180);
    // Preserve full 64:74 portrait aspect ratio (no square crop!) when storing restorable avatar
    const restored = await createAspectPreservingResize(profile.cartoonDataUrl, 592);
    const existing = loadRecentCreations().filter((item) => item.id !== profile.id);
    const entry = {
      id: profile.id || `toon_${Date.now()}`,
      name: profile.name || "My Toon Star",
      style: profile.style || "smooth",
      bgMode: profile.bgMode || "original",
      thumbDataUrl: thumb,
      cartoonDataUrl: restored.url,
      width: restored.width || profile.width || 512,
      height: restored.height || profile.height || 592,
      faceTransform: profile.faceTransform,
      mouthTransform: profile.mouthTransform,
      outfit: profile.outfit,
      createdAt: profile.createdAt || new Date().toISOString(),
    };
    const next = [entry, ...existing].slice(0, MAX_RECENT_ITEMS);
    localStorage.setItem(RECENT_CREATIONS_KEY, JSON.stringify(next));
    return next;
  } catch {
    // Fallback to smaller recent list if localStorage quota is tight
    try {
      const thumb = await createCompactThumbnail(profile.cartoonDataUrl, 180);
      const fallbackEntry = {
        id: profile.id || `toon_${Date.now()}`,
        name: profile.name || "My Toon Star",
        style: profile.style || "smooth",
        thumbDataUrl: thumb,
        cartoonDataUrl: thumb,
        faceTransform: profile.faceTransform,
        mouthTransform: profile.mouthTransform,
        outfit: profile.outfit,
        createdAt: profile.createdAt || new Date().toISOString(),
      };
      localStorage.setItem(RECENT_CREATIONS_KEY, JSON.stringify([fallbackEntry]));
      return [fallbackEntry];
    } catch {
      return loadRecentCreations();
    }
  }
}

export function clearAllStoredData() {
  try {
    sessionStorage.removeItem(SESSION_AVATAR_KEY);
    localStorage.removeItem(RECENT_CREATIONS_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function loadPunchHighScore() {
  try {
    const val = Number(localStorage.getItem(PUNCH_HIGHSCORE_KEY) || "0");
    return Number.isFinite(val) ? val : 0;
  } catch {
    return 0;
  }
}

export function savePunchHighScore(score) {
  try {
    const best = Math.max(loadPunchHighScore(), Number(score) || 0);
    localStorage.setItem(PUNCH_HIGHSCORE_KEY, String(best));
    return best;
  } catch {
    return score;
  }
}

export function saveCricketHighScore(score) {
  try {
    const best = Math.max(loadCricketHighScore(), Number(score) || 0);
    localStorage.setItem("toon_tamasha_cricket_highscore_v1", String(best));
    return best;
  } catch {
    return score;
  }
}

export function loadCricketHighScore() {
  try {
    const val = Number(localStorage.getItem("toon_tamasha_cricket_highscore_v1") || "0");
    return Number.isFinite(val) ? val : 0;
  } catch {
    return 0;
  }
}

export function loadSlapHighScore() {
  try {
    const val = Number(localStorage.getItem("toon_tamasha_slap_highscore_v1") || "0");
    return Number.isFinite(val) ? val : 0;
  } catch {
    return 0;
  }
}

export function saveSlapHighScore(score) {
  try {
    const best = Math.max(loadSlapHighScore(), Number(score) || 0);
    localStorage.setItem("toon_tamasha_slap_highscore_v1", String(best));
    return best;
  } catch {
    return score;
  }
}

/**
 * Generates an original high-resolution (768x768) cartoon sample face PNG Blob locally
 * for quick live Tech Connect testing without uploading a private photo.
 */
export function generateSamplePortraitBlob() {
  return new Promise((resolve) => {
    const size = 768;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    const s = size / 400;
    ctx.scale(s, s);

    // Studio backdrop
    const grad = ctx.createRadialGradient(200, 170, 30, 200, 200, 230);
    grad.addColorStop(0, "#fde047");
    grad.addColorStop(1, "#7c3aed");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 400, 400);

    // Hair back & neck
    ctx.fillStyle = "#f2b88f";
    ctx.fillRect(162, 285, 76, 85);

    // Face
    ctx.fillStyle = "#f7c7a3";
    ctx.strokeStyle = "#2b163b";
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.ellipse(200, 205, 108, 128, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Rosy cheeks
    ctx.fillStyle = "rgba(244, 114, 182, 0.35)";
    ctx.beginPath();
    ctx.ellipse(138, 224, 20, 13, 0, 0, Math.PI * 2);
    ctx.ellipse(262, 224, 20, 13, 0, 0, Math.PI * 2);
    ctx.fill();

    // Stylish spiky cartoon hair
    ctx.fillStyle = "#2b163b";
    ctx.beginPath();
    ctx.moveTo(92, 175);
    ctx.quadraticCurveTo(100, 72, 168, 66);
    ctx.lineTo(192, 42);
    ctx.lineTo(220, 68);
    ctx.lineTo(260, 48);
    ctx.quadraticCurveTo(306, 95, 308, 175);
    ctx.quadraticCurveTo(252, 122, 200, 132);
    ctx.quadraticCurveTo(148, 122, 92, 175);
    ctx.closePath();
    ctx.fill();

    // Expressive eyebrows
    ctx.strokeStyle = "#2b163b";
    ctx.lineWidth = 7;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(132, 158);
    ctx.quadraticCurveTo(155, 144, 178, 156);
    ctx.moveTo(222, 156);
    ctx.quadraticCurveTo(245, 144, 268, 158);
    ctx.stroke();

    // Eyes
    for (const ex of [156, 244]) {
      ctx.fillStyle = "#ffffff";
      ctx.strokeStyle = "#2b163b";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.ellipse(ex, 188, 21, 22, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#1b1038";
      ctx.beginPath();
      ctx.arc(ex + 3, 189, 10, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(ex + 6, 184, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Nose
    ctx.strokeStyle = "#b9724e";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(200, 192);
    ctx.quadraticCurveTo(214, 222, 194, 232);
    ctx.stroke();

    // Big cheerful smile
    ctx.fillStyle = "#fff";
    ctx.strokeStyle = "#2b163b";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(156, 256);
    ctx.quadraticCurveTo(200, 294, 244, 256);
    ctx.quadraticCurveTo(200, 265, 156, 256);
    ctx.fill();
    ctx.stroke();

    canvas.toBlob((blob) => resolve(blob), "image/png");
  });
}
