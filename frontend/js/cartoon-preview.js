/**
 * TOON TAMASHA - Cartoon Preview, Character Calibration & Recent Creations Gallery
 */

import { escapeHtml, refreshSessionChip, showToast } from "./app.js";
import { AVATAR_STATES } from "./avatar-state.js";
import {
  clearActiveAvatar,
  createDefaultAvatarProfile,
  loadActiveAvatar,
  loadRecentCreations,
  saveActiveAvatar,
  saveRecentCreation,
} from "./storage.js";

export class CartoonPreviewController {
  constructor({ avatarController, stateManager }) {
    this.avatarController = avatarController;
    this.stateManager = stateManager;
    this.profile = loadActiveAvatar() || createDefaultAvatarProfile();

    this._bindElements();
    this.syncUI();
    this.renderRecentCreations();
  }

  _bindElements() {
    this.origThumb = document.getElementById("origFaceThumb");
    this.toonThumb = document.getElementById("toonFaceThumb");
    this.previewMeta = document.getElementById("cartoonPreviewMeta");
    this.stateBadge = document.getElementById("homeAvatarStateBadge");

    // Face & mouth calibration sliders
    this.faceScale = document.getElementById("faceScaleSlider");
    this.faceX = document.getElementById("faceXSlider");
    this.faceY = document.getElementById("faceYSlider");
    this.faceRot = document.getElementById("faceRotSlider");
    this.mouthToggle = document.getElementById("mouthOverlayToggle");
    this.mouthY = document.getElementById("mouthYSlider");

    this.outfitButtons = document.querySelectorAll(".outfit-btn[data-outfit]");
    this.accessoryButtons = document.querySelectorAll(".accessory-btn[data-accessory]");
    this.stateButtons = document.querySelectorAll(".state-test-btn[data-state]");
    this.recentGrid = document.getElementById("recentCreationsGrid");
    this.clearCharacterBtn = document.getElementById("clearActiveCharacterBtn");
    this.resetPositionBtn = document.getElementById("resetFacePositionBtn");

    this.faceScaleVal = document.getElementById("faceScaleValue");
    this.faceXVal = document.getElementById("faceXValue");
    this.faceYVal = document.getElementById("faceYValue");
    this.faceRotVal = document.getElementById("faceRotValue");

    const bindRange = (el, updater) => {
      if (!el) return;
      el.addEventListener("input", () => {
        updater(Number(el.value));
        this._persistAndApply();
      });
    };

    bindRange(this.faceScale, (v) => (this.profile.faceTransform.scale = v));
    bindRange(this.faceX, (v) => (this.profile.faceTransform.offsetX = v));
    bindRange(this.faceY, (v) => (this.profile.faceTransform.offsetY = v));
    bindRange(this.faceRot, (v) => (this.profile.faceTransform.rotation = v));
    bindRange(this.mouthY, (v) => {
      this.profile.mouthTransform.yPct = v;
      this.stateManager.updateTransient({ mouthPreviewActive: true });
      window.clearTimeout(this._mouthPreviewTimer);
      this._mouthPreviewTimer = window.setTimeout(() => {
        this.stateManager.updateTransient({ mouthPreviewActive: false });
      }, 1500);
    });

    this.resetPositionBtn?.addEventListener("click", () => {
      this.profile.faceTransform = { offsetX: 0, offsetY: 0, scale: 1.0, rotation: 0 };
      this._persistAndApply();
      showToast("Face zoom & position reset to centered fit!", "info");
    });

    this.mouthToggle?.addEventListener("change", () => {
      this.profile.mouthTransform.enabled = this.mouthToggle.checked;
      this._persistAndApply();
    });

    this.outfitButtons.forEach((btn) => {
      btn.addEventListener("click", () => {
        this.profile.outfit.bodyStyle = btn.dataset.outfit;
        this.profile.outfit.superheroId = null;
        this._persistAndApply();
      });
    });

    this.accessoryButtons.forEach((btn) => {
      btn.addEventListener("click", () => {
        this.profile.outfit.accessory = btn.dataset.accessory;
        this._persistAndApply();
      });
    });

    this.stateButtons.forEach((btn) => {
      btn.addEventListener("click", () => {
        const next = btn.dataset.state;
        this.stateButtons.forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        this.stateManager.transitionTo(AVATAR_STATES[next] || AVATAR_STATES.IDLE, {
          mouthLevel: next === "SINGING" ? 0.65 : 0,
          mouthShape: next === "SINGING" ? "open" : "smile",
        });
        if (this.stateBadge) this.stateBadge.textContent = `STATE: ${next}`;
      });
    });

    this.clearCharacterBtn?.addEventListener("click", () => {
      clearActiveAvatar();
      this.profile = createDefaultAvatarProfile();
      this.avatarController.setProfile(this.profile);
      this.syncUI();
      refreshSessionChip();
      showToast("Session cartoon reset. Upload a new photo anytime!", "info");
    });

    window.addEventListener("toon:avatar-cleared", () => {
      this.profile = createDefaultAvatarProfile();
      this.avatarController.setProfile(this.profile);
      this.syncUI();
      this.renderRecentCreations();
    });
  }

  async applyCartoonResult(result) {
    this.profile = {
      ...createDefaultAvatarProfile(),
      ...this.profile,
      id: `toon_${Date.now()}`,
      name: result.name,
      cartoonDataUrl: result.cartoonDataUrl,
      originalThumbUrl: result.originalThumbUrl,
      width: result.width || 0,
      height: result.height || 0,
      style: result.style,
      bgMode: result.bgMode || "original",
      intensity: result.intensity,
      edgeStrength: result.edgeStrength,
      saturation: result.saturation,
      createdAt: new Date().toISOString(),
    };

    saveActiveAvatar(this.profile);
    await saveRecentCreation(this.profile);
    this.avatarController.setProfile(this.profile);
    this.stateManager.transitionTo(AVATAR_STATES.CELEBRATING);
    window.setTimeout(() => {
      if (this.stateManager.snapshot.currentState === AVATAR_STATES.CELEBRATING) {
        this.stateManager.transitionTo(AVATAR_STATES.IDLE);
      }
    }, 1800);

    this.syncUI();
    this.renderRecentCreations();
    refreshSessionChip();
  }

  _persistAndApply() {
    if (this.profile.cartoonDataUrl) {
      saveActiveAvatar(this.profile);
    }
    this.avatarController.setProfile(this.profile);
    this.syncUI();
  }

  syncUI() {
    const hasToon = Boolean(this.profile.cartoonDataUrl);
    if (this.origThumb) {
      this.origThumb.src = this.profile.originalThumbUrl || "/assets/icons/favicon.svg";
    }
    if (this.toonThumb) {
      this.toonThumb.src = this.profile.cartoonDataUrl || "/assets/icons/favicon.svg";
    }
    if (this.previewMeta) {
      const dims =
        this.profile.width && this.profile.height
          ? `${this.profile.width}×${this.profile.height}px PNG • `
          : "";
      this.previewMeta.textContent = hasToon
        ? `Active Star: ${this.profile.name} • ${dims}Style: ${this.profile.style.toUpperCase()} • Saved for all 5 activities`
        : "No photo converted yet — upload a selfie or try 'Load Demo Star'!";
    }

    if (this.faceScale) this.faceScale.value = String(this.profile.faceTransform.scale);
    if (this.faceX) this.faceX.value = String(this.profile.faceTransform.offsetX);
    if (this.faceY) this.faceY.value = String(this.profile.faceTransform.offsetY);
    if (this.faceRot) this.faceRot.value = String(this.profile.faceTransform.rotation);
    if (this.faceScaleVal) this.faceScaleVal.textContent = `${Number(this.profile.faceTransform.scale).toFixed(2)}x`;
    if (this.faceXVal) this.faceXVal.textContent = `${this.profile.faceTransform.offsetX}px`;
    if (this.faceYVal) this.faceYVal.textContent = `${this.profile.faceTransform.offsetY}px`;
    if (this.faceRotVal) this.faceRotVal.textContent = `${this.profile.faceTransform.rotation}°`;
    if (this.mouthToggle) this.mouthToggle.checked = this.profile.mouthTransform.enabled !== false;
    if (this.mouthY) this.mouthY.value = String(this.profile.mouthTransform.yPct ?? 74);

    this.outfitButtons.forEach((b) =>
      b.classList.toggle("active", b.dataset.outfit === this.profile.outfit.bodyStyle)
    );
    this.accessoryButtons.forEach((b) =>
      b.classList.toggle("active", b.dataset.accessory === this.profile.outfit.accessory)
    );
  }

  renderRecentCreations() {
    if (!this.recentGrid) return;
    const list = loadRecentCreations();
    if (list.length === 0) {
      this.recentGrid.innerHTML =
        '<p class="section-lead" style="margin:0;">Your locally processed cartoon stars will appear here for one-click switching.</p>';
      return;
    }

    this.recentGrid.innerHTML = list
      .map(
        (item, idx) => `
      <div class="recent-item">
        <img src="${item.thumbDataUrl || item.cartoonDataUrl}" alt="${escapeHtml(item.name)}" />
        <div style="font-weight:800;font-size:0.9rem;margin-bottom:4px;">${escapeHtml(item.name)}</div>
        <div class="badge badge-yellow" style="margin-bottom:8px;">${escapeHtml(item.style)}</div>
        <div>
          <button type="button" class="btn btn-sm btn-cyan recent-use-btn" data-idx="${idx}">Use Star</button>
        </div>
      </div>`
      )
      .join("");

    this.recentGrid.querySelectorAll(".recent-use-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const chosen = list[Number(btn.dataset.idx)];
        if (!chosen) return;
        this.profile = {
          ...createDefaultAvatarProfile(),
          ...chosen,
          faceTransform: { ...createDefaultAvatarProfile().faceTransform, ...(chosen.faceTransform || {}) },
          mouthTransform: { ...createDefaultAvatarProfile().mouthTransform, ...(chosen.mouthTransform || {}) },
          outfit: { ...createDefaultAvatarProfile().outfit, ...(chosen.outfit || {}) },
        };
        saveActiveAvatar(this.profile);
        this.avatarController.setProfile(this.profile);
        this.syncUI();
        refreshSessionChip();
        showToast(`Switched active character to ${this.profile.name}!`, "success");
      });
    });
  }
}
