/**
 * TOON TAMASHA — SLAP YOUR ENVY Main Controller
 * Coordinates 5-phase kinematic slap engine, 3D-shaded Canvas renderer, timing challenge,
 * synchronized original SFX + Hindi comedy voice clips, consented target portrait upload, and WebM export.
 */

import { AudioController } from "./audio-controller.js";
import { AvatarStateManager } from "./avatar-state.js";
import { escapeHtml, initSharedChrome, refreshSessionChip, showToast } from "./app.js";
import { apiUrl } from "./config.js";
import { ExportController } from "./export-controller.js";
import { ENVY_TARGETS, SLAP_REASONS, SLAP_STYLES, SlapArenaEngine } from "./slap-engine.js";
import { SlapRenderer } from "./slap-renderer.js";
import {
  createDefaultAvatarProfile,
  generateSamplePortraitBlob,
  loadActiveAvatar,
  loadRecentCreations,
  loadSlapHighScore,
  saveActiveAvatar,
  saveSlapHighScore,
} from "./storage.js";

const stateManager = new AvatarStateManager("slap");
const audioController = new AudioController();
const engine = new SlapArenaEngine();

let renderer = null;
let playerOptions = [];
let selectedPlayerIndex = 0;
let highScore = loadSlapHighScore();
let customTargetDataUrl = "";
let lastTs = performance.now();

function buildPlayerChoices() {
  const active = loadActiveAvatar();
  const recent = loadRecentCreations();
  const list = [];

  if (active && active.cartoonDataUrl) {
    list.push({ label: `⭐ Active Star: ${active.name || "My Toon Star"}`, profile: active });
  } else {
    list.push({ label: "🌟 Default Toon Star (Upload/Demo Ready)", profile: createDefaultAvatarProfile() });
  }

  for (const item of recent) {
    if (!item?.cartoonDataUrl) continue;
    if (active && item.id === active.id) continue;
    list.push({ label: `🕒 Recent: ${item.name || "Saved Star"} (${item.style})`, profile: item });
  }
  return list;
}

function populatePlayerSelect() {
  const select = document.getElementById("slapPlayerSelect");
  playerOptions = buildPlayerChoices();
  if (selectedPlayerIndex >= playerOptions.length) selectedPlayerIndex = 0;
  if (select) {
    select.innerHTML = playerOptions
      .map((opt, idx) => `<option value="${idx}">${escapeHtml(opt.label)}</option>`)
      .join("");
    select.value = String(selectedPlayerIndex);
  }
  const chosen = playerOptions[selectedPlayerIndex]?.profile || createDefaultAvatarProfile();
  renderer?.setPlayerProfile(chosen);

  const banner = document.getElementById("noAvatarBanner");
  const active = loadActiveAvatar();
  if (banner) banner.classList.toggle("hidden", Boolean(active && active.cartoonDataUrl));
}

function populateTargetSelect() {
  const select = document.getElementById("slapTargetSelect");
  if (!select) return;
  select.innerHTML = [
    ...ENVY_TARGETS.map((t) => `<option value="${escapeHtml(t.id)}">😈 ${escapeHtml(t.name)} — ${escapeHtml(t.title)}</option>`),
    `<option value="custom_consented">📸 Consented Custom Photo Upload...</option>`,
  ].join("");
  select.value = engine.targetId;
  syncTargetSelection();
}

function syncTargetSelection() {
  const select = document.getElementById("slapTargetSelect");
  const customBox = document.getElementById("slapCustomTargetBox");
  const val = select ? select.value : ENVY_TARGETS[0].id;
  engine.setTarget(val);
  if (customBox) customBox.classList.toggle("hidden", val !== "custom_consented");
  renderer?.setTargetSelection(val, customTargetDataUrl);

  const def = ENVY_TARGETS.find((e) => e.id === val);
  if (def && engine.mode === "idle") {
    updateFeedback(`${def.name}: "${def.smugLine}"`, "Line up the golden timing bar and click SLAP NOW!");
  }
}

function renderSlapStyleButtons() {
  const grid = document.getElementById("slapStylesGrid");
  if (!grid) return;
  grid.innerHTML = Object.values(SLAP_STYLES)
    .map(
      (s) => `
    <button type="button" class="slap-style-btn ${engine.styleId === s.id ? "active" : ""}" data-style="${escapeHtml(s.id)}">
      <strong>${escapeHtml(s.badge.split(" ")[0])} ${escapeHtml(s.name)}</strong>
      <small>${escapeHtml(s.desc)}</small>
    </button>`
    )
    .join("");

  grid.querySelectorAll(".slap-style-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (engine.mode === "playing") return;
      engine.setStyle(btn.dataset.style);
      renderSlapStyleButtons();
      syncStyleBadge();
    });
  });
  syncStyleBadge();
}

function syncStyleBadge() {
  const badge = document.getElementById("slapStyleBadge");
  if (badge) badge.textContent = engine.currentStyle.badge;
}

function renderReasonControls() {
  const chipsEl = document.getElementById("slapReasonChips");
  const inputEl = document.getElementById("slapReasonInput");
  if (inputEl && !inputEl.value) {
    inputEl.value = engine.reasonText;
  }
  if (!chipsEl) return;

  chipsEl.innerHTML = SLAP_REASONS.map(
    (r) => `<button type="button" class="slap-reason-chip ${engine.reasonText === r ? "active" : ""}" data-reason="${escapeHtml(r)}">${escapeHtml(r)}</button>`
  ).join("");

  chipsEl.querySelectorAll(".slap-reason-chip").forEach((btn) => {
    btn.addEventListener("click", () => {
      engine.setReason(btn.dataset.reason);
      if (inputEl) inputEl.value = engine.reasonText;
      renderReasonControls();
    });
  });
}

function updateFeedback(title, sub) {
  const titleEl = document.getElementById("slapFeedbackTitle");
  const subEl = document.getElementById("slapFeedbackSub");
  if (titleEl && title) titleEl.textContent = title;
  if (subEl && sub) subEl.textContent = sub;
}

function updateScoreboardUI() {
  highScore = saveSlapHighScore(Math.max(highScore, engine.totalScore));
  const totalEl = document.getElementById("slapTotalScore");
  const highEl = document.getElementById("slapHighScore");
  const perfEl = document.getElementById("slapPerfectCount");
  if (totalEl) totalEl.textContent = String(engine.totalScore);
  if (highEl) highEl.textContent = String(highScore);
  if (perfEl) perfEl.textContent = String(engine.perfectCount);
}

function launchSlap({ isReplay = false } = {}) {
  audioController.ensureContext();
  const timing = isReplay ? engine.replayLastSlap() : engine.triggerSlap();
  updateScoreboardUI();

  const replayBtn = document.getElementById("slapReplayBtn");
  const slapBtn = document.getElementById("slapNowBtn");
  if (replayBtn) replayBtn.disabled = true;
  if (slapBtn) slapBtn.disabled = true;

  updateFeedback(
    `${timing.tier} (+${timing.points} pts • ${timing.accuracyPct}% Timing)`,
    `${engine.currentStyle.name} incoming for: "${engine.reasonText}"`
  );
  if (timing.isPerfect && !isReplay) {
    showToast(`🌟 PERFECT TIMING! +${timing.points} points!`, "success");
  }
}

function wireAudioCues() {
  engine.onCue((cue, meta) => {
    if (cue === "windup") {
      audioController.playSfx("slap_windup");
    } else if (cue === "swing") {
      audioController.playSfx("slap_swing");
    } else if (cue === "impact") {
      audioController.playSfx(meta.style.impactSfx);
    } else if (cue === "boing") {
      audioController.playSfx("boing");
    } else if (cue === "stars") {
      audioController.playSfx("slap_stars");
    } else if (cue === "reaction") {
      audioController.playSfx(meta.style.reactionSfx);
      updateFeedback(
        `${meta.style.impactWord} ${meta.style.reactionLine}`,
        `${meta.timing?.tier || ""} — Target got spun dizzy!`
      );
    } else if (cue === "victory") {
      audioController.playSfx("victory");
      const def = ENVY_TARGETS.find((e) => e.id === engine.targetId);
      const quip = def ? `${def.name}: "${def.defeatedLine}"` : "Full comedy slapstick knocked out cleanly!";
      updateFeedback(`🏆 ${meta.style.victoryStamp}`, quip);
      const replayBtn = document.getElementById("slapReplayBtn");
      const slapBtn = document.getElementById("slapNowBtn");
      if (replayBtn) replayBtn.disabled = false;
      if (slapBtn) slapBtn.disabled = false;
    }
  });
}

function initConsentedCustomUpload() {
  const consentBox = document.getElementById("slapConsentCheckbox");
  const fileInput = document.getElementById("slapCustomTargetFile");
  const statusEl = document.getElementById("slapCustomStatus");

  consentBox?.addEventListener("change", () => {
    const allowed = Boolean(consentBox.checked);
    if (fileInput) fileInput.disabled = !allowed;
    if (statusEl) {
      statusEl.textContent = allowed
        ? "Consent confirmed! Pick a clear front-facing photo (processed locally in OpenCV)."
        : "Check consent box above to unlock local OpenCV target portrait upload.";
    }
  });

  fileInput?.addEventListener("change", async () => {
    const file = fileInput.files?.[0];
    if (!file || !consentBox?.checked) return;
    if (statusEl) statusEl.textContent = "Cartoonizing target locally via OpenCV...";
    try {
      const fd = new FormData();
      fd.append("image", file, file.name);
      fd.append("style", "comic");
      fd.append("bg_mode", "original");
      const res = await fetch(apiUrl("/api/cartoonize"), { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to cartoonize uploaded photo.");
      customTargetDataUrl = data.image_data_url;
      syncTargetSelection();
      if (statusEl) statusEl.textContent = "✅ Consented custom target ready in stage! Click SLAP NOW!";
      showToast("Consented custom target added to arena!", "success");
    } catch (err) {
      if (statusEl) statusEl.textContent = `❌ ${err.message}`;
      showToast(err.message, "error");
    }
  });
}

async function initQuickDemoLoader() {
  const btn = document.getElementById("quickLoadDemoBtn");
  if (!btn) return;
  btn.addEventListener("click", async () => {
    btn.disabled = true;
    btn.textContent = "Loading Demo...";
    try {
      const blob = await generateSamplePortraitBlob();
      const fd = new FormData();
      fd.append("image", blob, "demo.png");
      fd.append("style", "comic");
      const res = await fetch(apiUrl("/api/cartoonize"), { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Demo generation failed");
      const profile = createDefaultAvatarProfile();
      profile.id = `demo_${Date.now()}`;
      profile.name = "Chintu Comedy Star";
      profile.cartoonDataUrl = data.image_data_url;
      saveActiveAvatar(profile);
      populatePlayerSelect();
      refreshSessionChip();
      showToast("Demo star loaded into Slap Arena!", "success");
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      btn.disabled = false;
      btn.textContent = "Load Demo Star";
    }
  });
}

function tickLoop(now) {
  const dt = Math.min(0.05, (now - lastTs) / 1000);
  lastTs = now;

  const frame = engine.step(dt);
  renderer?.render(frame);

  // Sync live timing bar cursor & zone readout
  const cursorEl = document.getElementById("slapTimingCursor");
  const meterPos = engine.getMeterPos();
  if (cursorEl) cursorEl.style.left = `${(meterPos * 100).toFixed(1)}%`;

  const zoneEl = document.getElementById("slapTimingZoneLabel");
  if (zoneEl) {
    if (engine.mode === "playing" && engine.lastTimingResult) {
      zoneEl.textContent = engine.lastTimingResult.tier;
    } else {
      const dist = Math.abs(meterPos - 0.5);
      zoneEl.textContent = dist <= 0.075 ? "GOLD ZONE!" : dist <= 0.17 ? "GREAT ZONE" : "TIMING...";
    }
  }

  const phaseEl = document.getElementById("slapPhaseBadge");
  if (phaseEl) {
    const labelMap = {
      idle: "PHASE: READY",
      prep: "PHASE 1: ANGRY PREP",
      windup: "PHASE 2: DRAMATIC WIND-UP",
      approach: engine.styleId === "slowmo" ? "PHASE 3: SLOW-MO APPROACH!" : "PHASE 3: WHIP STRIKE!",
      hitstop: "💥 PAAADAAAK IMPACT FREEZE!",
      impact: "PHASE 3: CHEEK IMPACT!",
      reaction: "PHASE 4: DIZZY REACTION!",
      victory: "PHASE 5: VICTORY POSE!",
    };
    phaseEl.textContent = labelMap[frame.phaseName] || "PHASE: READY";
  }

  // Keep Replay button re-enabled automatically once finished
  const slapBtn = document.getElementById("slapNowBtn");
  const replayBtn = document.getElementById("slapReplayBtn");
  if (engine.mode !== "playing") {
    if (slapBtn?.disabled) slapBtn.disabled = false;
    if (replayBtn && engine.lastReplayParams && replayBtn.disabled) replayBtn.disabled = false;
  }

  requestAnimationFrame(tickLoop);
}

async function bootstrap() {
  initSharedChrome("slap");

  const canvas = document.getElementById("slapStageCanvas");
  renderer = new SlapRenderer(canvas);

  // Respect OS prefers-reduced-motion preference initially
  const reducedPref = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches || false;
  const rmToggle = document.getElementById("slapReducedMotionToggle");
  if (rmToggle) {
    rmToggle.checked = reducedPref;
    engine.setReducedMotion(reducedPref);
    rmToggle.addEventListener("change", () => engine.setReducedMotion(rmToggle.checked));
  }

  populatePlayerSelect();
  populateTargetSelect();
  renderSlapStyleButtons();
  renderReasonControls();
  updateScoreboardUI();
  wireAudioCues();
  initConsentedCustomUpload();
  await initQuickDemoLoader();

  audioController.preloadSfx([
    "slap_windup",
    "slap_swing",
    "slap_paadaak",
    "slap_thunder",
    "slap_stars",
    "slap_react_arey",
    "slap_react_izzat",
    "slap_react_maine",
    "slap_react_baskar",
    "boing",
    "victory",
  ]);
  audioController.setVolume(0.85);

  document.getElementById("slapPlayerSelect")?.addEventListener("change", (e) => {
    selectedPlayerIndex = Number(e.target.value) || 0;
    const chosen = playerOptions[selectedPlayerIndex]?.profile || createDefaultAvatarProfile();
    renderer?.setPlayerProfile(chosen);
  });

  document.getElementById("slapTargetSelect")?.addEventListener("change", syncTargetSelection);

  const reasonInput = document.getElementById("slapReasonInput");
  reasonInput?.addEventListener("input", () => {
    engine.setReason(reasonInput.value);
    renderReasonControls();
  });

  document.getElementById("slapNowBtn")?.addEventListener("click", () => launchSlap({ isReplay: false }));
  document.getElementById("slapReplayBtn")?.addEventListener("click", () => launchSlap({ isReplay: true }));
  canvas?.addEventListener("click", () => {
    if (engine.mode !== "playing") launchSlap({ isReplay: false });
  });

  document.getElementById("slapResetBtn")?.addEventListener("click", () => {
    engine.resetToIdle();
    engine.totalScore = 0;
    engine.perfectCount = 0;
    engine.slapCount = 0;
    engine.streak = 0;
    engine.lastReplayParams = null;
    const replayBtn = document.getElementById("slapReplayBtn");
    const slapBtn = document.getElementById("slapNowBtn");
    if (replayBtn) replayBtn.disabled = true;
    if (slapBtn) slapBtn.disabled = false;
    updateScoreboardUI();
    updateFeedback("ARENA RESET CLEANLY!", "Line up the gold zone and click SLAP NOW!");
    showToast("Scoreboard & stage animations reset cleanly!", "info");
  });

  const muteBtn = document.getElementById("slapMuteBtn");
  muteBtn?.addEventListener("click", () => {
    audioController.setMuted(!audioController.muted);
    muteBtn.textContent = audioController.muted ? "🔇 Unmute SFX" : "🔊 Mute SFX";
  });

  const volSlider = document.getElementById("slapVolumeSlider");
  const volValue = document.getElementById("slapVolumeValue");
  volSlider?.addEventListener("input", () => {
    const pct = Number(volSlider.value);
    if (volValue) volValue.textContent = `${pct}%`;
    audioController.setVolume(pct / 100);
  });

  window.addEventListener("keydown", (e) => {
    if (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA" || e.target.tagName === "SELECT") return;
    if (e.code === "Space" || e.key === " ") {
      e.preventDefault();
      if (engine.mode !== "playing") launchSlap({ isReplay: false });
    } else if (e.key.toLowerCase() === "r" && engine.lastReplayParams && engine.mode !== "playing") {
      launchSlap({ isReplay: true });
    }
  });

  window.addEventListener("toon:avatar-cleared", () => {
    populatePlayerSelect();
  });

  new ExportController({
    canvas,
    audioController,
    stateManager,
    filenamePrefix: "toon-tamasha-slap-envy",
  });

  lastTs = performance.now();
  requestAnimationFrame(tickLoop);
}

bootstrap();
