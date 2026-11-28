/**
 * TOON TAMASHA - Superhero Costume Studio Controller
 * Manages all 8 full-body superhero transformations, custom hero builder,
 * cross-activity outfit persistence, and the 7 Superhero Action Stage animations.
 */

import { AudioController } from "./audio-controller.js";
import { AvatarController } from "./avatar-controller.js";
import { AVATAR_STATES, AvatarStateManager } from "./avatar-state.js";
import { escapeHtml, initSharedChrome, refreshSessionChip, showToast } from "./app.js";
import { apiUrl } from "./config.js";
import { SUPERHERO_COSTUMES } from "./costume-manager.js";
import { ExportController } from "./export-controller.js";
import {
  createDefaultAvatarProfile,
  generateSamplePortraitBlob,
  loadActiveAvatar,
  saveActiveAvatar,
} from "./storage.js";
import { HERO_ACTIONS } from "./superhero-animations.js";

const stateManager = new AvatarStateManager("superhero");
const audioController = new AudioController();
let avatarController = null;
let profile = loadActiveAvatar() || createDefaultAvatarProfile();
let selectedCostumeId = profile.outfit?.superheroId || "thunder_warrior";
let lastActionId = "entry";
let lastTs = performance.now();
let actionResetTimer = null;

function updateAvatarBanner() {
  const active = loadActiveAvatar();
  const banner = document.getElementById("noAvatarBanner");
  if (banner) {
    banner.classList.toggle("hidden", Boolean(active && active.cartoonDataUrl));
  }
  if (active) {
    profile = active;
  }
  avatarController?.setProfile(profile);
}

function renderCostumeCards() {
  const grid = document.getElementById("costumeCardsGrid");
  if (!grid) return;

  const list = Object.values(SUPERHERO_COSTUMES);
  grid.innerHTML = list
    .map((c) => {
      const isSelected = selectedCostumeId === c.id;
      const emoji = c.badge.split(" ")[0];
      return `
      <button type="button" class="costume-card ${isSelected ? "active" : ""}" data-costume-id="${escapeHtml(c.id)}">
        <div class="costume-swatch" style="background:linear-gradient(135deg, ${c.primary}, ${c.secondary});">${emoji}</div>
        <div>
          <div class="costume-card-title">${escapeHtml(c.name)}</div>
          <div class="costume-card-sub">${escapeHtml(c.tagline)}</div>
        </div>
      </button>`;
    })
    .join("");

  grid.querySelectorAll(".costume-card").forEach((btn) => {
    btn.addEventListener("click", () => {
      selectedCostumeId = btn.dataset.costumeId;
      applySelectedCostume({ toast: true });
    });
  });

  const customPanel = document.getElementById("customHeroPanel");
  if (customPanel) {
    customPanel.classList.toggle("hidden", selectedCostumeId !== "custom_hero");
  }
}

function renderHeroActions() {
  const grid = document.getElementById("heroActionsGrid");
  if (!grid) return;

  grid.innerHTML = HERO_ACTIONS.map(
    (act) => `
    <button type="button" class="btn btn-purple btn-sm hero-action-btn" data-hero-action="${escapeHtml(act.id)}">
      ${escapeHtml(act.label)}
    </button>`
  ).join("");

  grid.querySelectorAll(".hero-action-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      triggerHeroAction(btn.dataset.heroAction);
    });
  });
}

function syncBadges() {
  const heroId = profile.outfit?.superheroId;
  const costumeBadge = document.getElementById("activeCostumeBadge");
  if (costumeBadge) {
    const hero = heroId && SUPERHERO_COSTUMES[heroId];
    costumeBadge.textContent = hero ? `🦸 Active: ${hero.name}` : "👕 Standard Outfit";
  }
  const stateBadge = document.getElementById("stageStateBadge");
  if (stateBadge) {
    stateBadge.textContent = `STATE: ${stateManager.snapshot.currentState}`;
  }
}

function applySelectedCostume({ toast = true } = {}) {
  profile.outfit = {
    ...(profile.outfit || {}),
    superheroId: selectedCostumeId,
    accessory: "none", // Let superhero headgear shine cleanly unless overridden later
  };
  saveActiveAvatar(profile);
  avatarController?.setProfile(profile);
  renderCostumeCards();
  syncBadges();
  refreshSessionChip();

  if (toast) {
    const name = SUPERHERO_COSTUMES[selectedCostumeId]?.name || selectedCostumeId;
    showToast(`${name} applied! You can now Dance, Sing, Punch, or Play Cricket in this costume!`, "success");
    triggerHeroAction("pose");
  }
}

function removeCostume() {
  profile.outfit = {
    ...(profile.outfit || {}),
    superheroId: null,
    accessory: "none",
  };
  saveActiveAvatar(profile);
  avatarController?.setProfile(profile);
  renderCostumeCards();
  syncBadges();
  refreshSessionChip();
  showToast("Superhero costume removed — back to standard arcade outfit.", "info");
}

function resetCharacter() {
  profile.outfit = createDefaultAvatarProfile().outfit;
  selectedCostumeId = "thunder_warrior";
  saveActiveAvatar(profile);
  avatarController?.setProfile(profile);
  stateManager.stopAllAnimations();
  renderCostumeCards();
  syncCustomHeroInputs();
  syncBadges();
  showToast("Character costume & action reset (uploaded cartoon face preserved!).", "info");
}

function triggerHeroAction(actionId) {
  const act = HERO_ACTIONS.find((a) => a.id === actionId) || HERO_ACTIONS[0];
  lastActionId = act.id;
  audioController.playSfx(act.sfx);

  stateManager.transitionTo(AVATAR_STATES.HERO_ACTION, {
    heroAction: act.id,
    heroTimer: 0,
    heroDuration: act.duration,
    impactText: act.text,
  });
  syncBadges();

  window.clearTimeout(actionResetTimer);
  actionResetTimer = window.setTimeout(() => {
    stateManager.transitionTo(AVATAR_STATES.IDLE, { heroAction: "idle", impactText: "" });
    syncBadges();
  }, act.duration * 1000);
}

function syncCustomHeroInputs() {
  const c = profile.outfit?.customHero || createDefaultAvatarProfile().outfit.customHero;
  const setVal = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.value = val;
  };
  setVal("heroPrimaryColor", c.primaryColor);
  setVal("heroSecondaryColor", c.secondaryColor);
  setVal("heroCapeColor", c.capeColor);
  setVal("heroEmblemSelect", c.emblem);
  setVal("heroGlovesSelect", c.gloves);
  setVal("heroBootsSelect", c.boots);
  setVal("heroAccessorySelect", c.accessory);
  const capeChk = document.getElementById("heroCapeToggle");
  if (capeChk) capeChk.checked = c.hasCape !== false;
}

function bindCustomHeroControls() {
  const updateCustom = (patch) => {
    selectedCostumeId = "custom_hero";
    profile.outfit = {
      ...(profile.outfit || {}),
      superheroId: "custom_hero",
      accessory: "none",
      customHero: {
        ...(profile.outfit?.customHero || createDefaultAvatarProfile().outfit.customHero),
        ...patch,
      },
    };
    saveActiveAvatar(profile);
    avatarController?.setProfile(profile);
    renderCostumeCards();
    syncBadges();
  };

  document.getElementById("heroPrimaryColor")?.addEventListener("input", (e) => updateCustom({ primaryColor: e.target.value }));
  document.getElementById("heroSecondaryColor")?.addEventListener("input", (e) => updateCustom({ secondaryColor: e.target.value }));
  document.getElementById("heroCapeColor")?.addEventListener("input", (e) => updateCustom({ capeColor: e.target.value }));
  document.getElementById("heroCapeToggle")?.addEventListener("change", (e) => updateCustom({ hasCape: e.target.checked }));
  document.getElementById("heroEmblemSelect")?.addEventListener("change", (e) => updateCustom({ emblem: e.target.value }));
  document.getElementById("heroGlovesSelect")?.addEventListener("change", (e) => updateCustom({ gloves: e.target.value }));
  document.getElementById("heroBootsSelect")?.addEventListener("change", (e) => updateCustom({ boots: e.target.value }));
  document.getElementById("heroAccessorySelect")?.addEventListener("change", (e) => updateCustom({ accessory: e.target.value }));
}

function startHeroTicker() {
  const tick = (now) => {
    const dt = Math.min(0.05, (now - lastTs) / 1000);
    lastTs = now;
    const snap = stateManager.snapshot;
    if (snap.currentState === AVATAR_STATES.HERO_ACTION) {
      stateManager.updateTransient({ heroTimer: snap.heroTimer + dt });
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

async function initQuickDemoLoader() {
  const quickBtn = document.getElementById("quickLoadDemoBtn");
  if (!quickBtn) return;
  quickBtn.addEventListener("click", async () => {
    quickBtn.disabled = true;
    quickBtn.textContent = "Cartoonizing Demo...";
    try {
      const blob = await generateSamplePortraitBlob();
      const fd = new FormData();
      fd.append("image", blob, "demo.png");
      fd.append("style", "smooth");
      const res = await fetch(apiUrl("/api/cartoonize"), { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Demo conversion failed");
      profile = {
        ...createDefaultAvatarProfile(),
        ...profile,
        id: `demo_${Date.now()}`,
        name: "Chintu Arcade Star",
        cartoonDataUrl: data.image_data_url,
      };
      saveActiveAvatar(profile);
      updateAvatarBanner();
      refreshSessionChip();
      showToast("Demo star loaded into Superhero Studio!", "success");
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      quickBtn.disabled = false;
      quickBtn.textContent = "Load Demo Star";
    }
  });
}

async function bootstrap() {
  initSharedChrome("superhero");

  const canvas = document.getElementById("superheroStageCanvas");
  avatarController = new AvatarController({ canvas, stateManager, profile });
  avatarController.start();

  updateAvatarBanner();
  await initQuickDemoLoader();
  audioController.preloadSfx(["hero_entry", "hero_cape", "hero_blast", "boing", "punch", "victory"]);

  renderCostumeCards();
  renderHeroActions();
  syncCustomHeroInputs();
  bindCustomHeroControls();
  syncBadges();

  document.getElementById("applyCostumeBtn")?.addEventListener("click", () => applySelectedCostume({ toast: true }));
  document.getElementById("removeCostumeBtn")?.addEventListener("click", () => removeCostume());
  document.getElementById("resetCharacterBtn")?.addEventListener("click", () => resetCharacter());
  document.getElementById("heroReplayBtn")?.addEventListener("click", () => triggerHeroAction(lastActionId));
  document.getElementById("heroStopBtn")?.addEventListener("click", () => {
    window.clearTimeout(actionResetTimer);
    stateManager.stopAllAnimations();
    syncBadges();
  });
  document.getElementById("heroMuteBtn")?.addEventListener("click", (e) => {
    audioController.setMuted(!audioController.muted);
    e.currentTarget.textContent = audioController.muted ? "🔇 Unmute SFX" : "🔊 Mute SFX";
  });

  new ExportController({
    canvas,
    audioController,
    stateManager,
    filenamePrefix: "toon-tamasha-superhero",
  });

  startHeroTicker();
}

bootstrap();
