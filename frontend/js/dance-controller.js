/**
 * TOON TAMASHA - Activity One: Make Me Dance Studio Controller
 */

import { AudioController } from "./audio-controller.js";
import { AvatarController } from "./avatar-controller.js";
import { AVATAR_STATES, AvatarStateManager } from "./avatar-state.js";
import { escapeHtml, initSharedChrome, refreshSessionChip, showToast } from "./app.js";
import { apiUrl } from "./config.js";
import { ExportController } from "./export-controller.js";
import {
  createDefaultAvatarProfile,
  generateSamplePortraitBlob,
  loadActiveAvatar,
  saveActiveAvatar,
} from "./storage.js";

const stateManager = new AvatarStateManager("dance");
const audioController = new AudioController();
let avatarController = null;
let dances = [];
let activeDance = null;
let captionTimer = 0;
let captionIdx = 0;
let lastFrameTs = performance.now();

async function loadDancesManifest() {
  const res = await fetch("/assets/animations/dances.json");
  const data = await res.json();
  return data.dances || [];
}

function updateAvatarBanner() {
  const profile = loadActiveAvatar();
  const banner = document.getElementById("noAvatarBanner");
  if (banner) {
    banner.classList.toggle("hidden", Boolean(profile && profile.cartoonDataUrl));
  }
  if (avatarController) {
    avatarController.setProfile(profile || createDefaultAvatarProfile());
  }
}

function renderDanceCards() {
  const grid = document.getElementById("danceStylesGrid");
  if (!grid) return;

  grid.innerHTML = dances
    .map(
      (d) => `
    <button type="button" class="dance-style-card ${activeDance?.id === d.id ? "active" : ""}" data-dance-id="${escapeHtml(d.id)}">
      <h4>${escapeHtml(d.name)}</h4>
      <p>${escapeHtml(d.subtitle)} (${d.bpm} BPM)</p>
    </button>`
    )
    .join("");

  grid.querySelectorAll(".dance-style-card").forEach((btn) => {
    btn.addEventListener("click", () => {
      const selected = dances.find((x) => x.id === btn.dataset.danceId);
      if (selected) startDance(selected);
    });
  });
}

async function startDance(dance) {
  activeDance = dance;
  captionIdx = 0;
  captionTimer = 0;
  renderDanceCards();

  const firstCaption = dance.captions?.[0] || `${dance.name} in progress!`;
  updateCaptionUI(firstCaption);

  try {
    const duration = await audioController.playUrl(dance.audio, {
      loop: false,
      onEnded: () => {
        stateManager.transitionTo(AVATAR_STATES.CELEBRATING, {
          dancePlaying: false,
          dancePaused: false,
          danceTime: activeDance?.durationSec || 16,
        });
        updateCaptionUI("Encore! Click Replay or pick another dance move!");
        syncTransportButtons();
        window.setTimeout(() => {
          if (stateManager.snapshot.currentState === AVATAR_STATES.CELEBRATING) {
            stateManager.transitionTo(AVATAR_STATES.IDLE);
          }
        }, 2000);
      },
    });

    stateManager.transitionTo(AVATAR_STATES.DANCING, {
      danceStyle: dance.id,
      dancePlaying: true,
      dancePaused: false,
      danceTime: 0,
      danceDuration: duration || dance.durationSec,
      danceCaption: firstCaption,
    });
    syncTransportButtons();
    showToast(`Now dancing: ${dance.name}!`, "success");
  } catch (err) {
    showToast(`Could not play dance audio: ${err.message}`, "error");
  }
}

function updateCaptionUI(text) {
  const banner = document.getElementById("danceCaptionBanner");
  if (banner) banner.textContent = text;
  if (avatarController) avatarController.setCaption(text);
}

function syncTransportButtons() {
  const snap = stateManager.snapshot;
  const playBtn = document.getElementById("dancePlayBtn");
  const pauseBtn = document.getElementById("dancePauseBtn");
  const resumeBtn = document.getElementById("danceResumeBtn");
  const stopBtn = document.getElementById("danceStopBtn");
  const replayBtn = document.getElementById("danceReplayBtn");
  const stateBadge = document.getElementById("stageStateBadge");

  if (playBtn) playBtn.disabled = snap.dancePlaying;
  if (pauseBtn) pauseBtn.disabled = !snap.dancePlaying;
  if (resumeBtn) resumeBtn.disabled = !snap.dancePaused;
  if (stopBtn) stopBtn.disabled = !snap.dancePlaying && !snap.dancePaused;
  if (replayBtn) replayBtn.disabled = !activeDance;
  if (stateBadge) stateBadge.textContent = `STATE: ${snap.currentState}`;
}

function startDanceLoop() {
  const progressBar = document.getElementById("danceProgressBar");
  const timeText = document.getElementById("danceTimeText");
  const durText = document.getElementById("danceDurationText");

  const frame = (now) => {
    const dt = Math.min(0.05, (now - lastFrameTs) / 1000);
    lastFrameTs = now;
    const snap = stateManager.snapshot;

    if (snap.dancePlaying && activeDance) {
      const curTime = audioController.getCurrentTime();
      const total = audioController.durationSec || activeDance.durationSec || 16;
      stateManager.updateTransient({ danceTime: curTime, danceDuration: total });

      const pct = Math.min(100, (curTime / Math.max(0.1, total)) * 100);
      if (progressBar) progressBar.style.width = `${pct.toFixed(1)}%`;
      if (timeText) timeText.textContent = `${curTime.toFixed(1)}s`;
      if (durText) durText.textContent = `${total.toFixed(1)}s`;

      captionTimer += dt;
      if (captionTimer >= 4.0 && activeDance.captions?.length) {
        captionTimer = 0;
        captionIdx = (captionIdx + 1) % activeDance.captions.length;
        updateCaptionUI(activeDance.captions[captionIdx]);
      }
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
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
      fd.append("style", "comic");
      const res = await fetch(apiUrl("/api/cartoonize"), { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Demo conversion failed");
      const profile = createDefaultAvatarProfile();
      profile.id = `demo_${Date.now()}`;
      profile.name = "Chintu Arcade Star";
      profile.cartoonDataUrl = data.image_data_url;
      saveActiveAvatar(profile);
      updateAvatarBanner();
      refreshSessionChip();
      showToast("Demo star loaded and ready to dance!", "success");
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      quickBtn.disabled = false;
      quickBtn.textContent = "Load Demo Star";
    }
  });
}

async function bootstrap() {
  initSharedChrome("dance");

  const canvas = document.getElementById("danceStageCanvas");
  const profile = loadActiveAvatar() || createDefaultAvatarProfile();
  avatarController = new AvatarController({ canvas, stateManager, profile });
  avatarController.start();

  updateAvatarBanner();
  await initQuickDemoLoader();

  dances = await loadDancesManifest();
  activeDance = dances[0] || null;
  renderDanceCards();
  updateCaptionUI(activeDance ? `Ready for ${activeDance.name}! Hit Start Dance!` : "Choose a dance!");

  stateManager.subscribe(() => syncTransportButtons());

  document.getElementById("dancePlayBtn")?.addEventListener("click", () => {
    if (activeDance) startDance(activeDance);
  });
  document.getElementById("dancePauseBtn")?.addEventListener("click", () => {
    audioController.pause();
    stateManager.transitionTo(AVATAR_STATES.IDLE, { dancePlaying: false, dancePaused: true });
    updateCaptionUI("Dance paused — catch your breath!");
    syncTransportButtons();
  });
  document.getElementById("danceResumeBtn")?.addEventListener("click", () => {
    if (!activeDance) return;
    audioController.resume();
    stateManager.transitionTo(AVATAR_STATES.DANCING, {
      danceStyle: activeDance.id,
      dancePlaying: true,
      dancePaused: false,
    });
    updateCaptionUI(activeDance.captions?.[captionIdx] || "Back on the dance floor!");
    syncTransportButtons();
  });
  document.getElementById("danceStopBtn")?.addEventListener("click", () => {
    audioController.stop();
    stateManager.stopAllAnimations();
    const progressBar = document.getElementById("danceProgressBar");
    if (progressBar) progressBar.style.width = "0%";
    document.getElementById("danceTimeText").textContent = "0.0s";
    updateCaptionUI("Stopped! Pick any dance style to perform again.");
    syncTransportButtons();
  });
  document.getElementById("danceReplayBtn")?.addEventListener("click", () => {
    if (activeDance) startDance(activeDance);
  });

  document.getElementById("danceMuteBtn")?.addEventListener("click", (e) => {
    audioController.setMuted(!audioController.muted);
    e.currentTarget.textContent = audioController.muted ? "🔇 Unmute" : "🔊 Mute";
  });

  document.getElementById("danceVolumeSlider")?.addEventListener("input", (e) => {
    audioController.setVolume(Number(e.target.value) / 100);
  });

  new ExportController({
    canvas,
    audioController,
    stateManager,
    filenamePrefix: "toon-tamasha-dance",
  });

  startDanceLoop();
}

bootstrap();
