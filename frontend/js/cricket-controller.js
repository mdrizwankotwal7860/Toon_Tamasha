/**
 * TOON TAMASHA - Activity Four: Cricket Champion Main Controller
 * Coordinates the reusable cartoon batsman, timing-based shot selection,
 * real ball physics, scoreboard, stadium SFX, and video export.
 */

import { AudioController } from "./audio-controller.js";
import { AvatarController } from "./avatar-controller.js";
import { AVATAR_STATES, AvatarStateManager } from "./avatar-state.js";
import { escapeHtml, initSharedChrome, refreshSessionChip, showToast } from "./app.js";
import { apiUrl } from "./config.js";
import { CricketArenaEngine } from "./ball-physics.js";
import { ExportController } from "./export-controller.js";
import { CricketScoreboard } from "./scoreboard.js";
import { CRICKET_REACTIONS, CRICKET_SHOTS, evaluateTimingAndOutcome } from "./shot-engine.js";
import {
  createDefaultAvatarProfile,
  generateSamplePortraitBlob,
  loadActiveAvatar,
  saveActiveAvatar,
} from "./storage.js";

const stateManager = new AvatarStateManager("cricket");
const audioController = new AudioController();
const arenaEngine = new CricketArenaEngine();
const scoreboard = new CricketScoreboard();

let avatarController = null;
let profile = loadActiveAvatar() || createDefaultAvatarProfile();
let selectedShotId = "cover_drive";
let lastDeliveryRecord = null;
let autoBowlTimer = null;
let lastTs = performance.now();
let animPhaseResetTimer = null;

function pickQuip(eventKey) {
  const key =
    eventKey === "SIX"
      ? "six"
      : eventKey === "FOUR"
      ? "four"
      : eventKey === "DROPPED"
      ? "dropped"
      : eventKey === "BOWLED" || eventKey === "OUT"
      ? "bowled"
      : eventKey === "RUNS"
      ? "runs"
      : "dot";
  const list = CRICKET_REACTIONS[key] || CRICKET_REACTIONS.dot;
  return list[Math.floor(Math.random() * list.length)];
}

function updateAvatarBanner() {
  const active = loadActiveAvatar();
  const banner = document.getElementById("noAvatarBanner");
  if (banner) {
    banner.classList.toggle("hidden", Boolean(active && active.cartoonDataUrl));
  }
  if (active) profile = active;
  avatarController?.setProfile(profile);
}

function renderShotButtons() {
  const grid = document.getElementById("cricketShotsGrid");
  if (!grid) return;

  grid.innerHTML = Object.values(CRICKET_SHOTS)
    .map(
      (s) => `
    <button type="button" class="shot-btn ${selectedShotId === s.id ? "active" : ""}" data-shot-id="${escapeHtml(s.id)}">
      <div style="display:flex; justify-content:space-between; align-items:center;">
        <strong>${escapeHtml(s.name)}</strong>
        <kbd>${escapeHtml(s.keyHint)}</kbd>
      </div>
      <small>${escapeHtml(s.desc)}</small>
    </button>`
    )
    .join("");

  grid.querySelectorAll(".shot-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      selectedShotId = btn.dataset.shotId;
      renderShotButtons();
    });
  });
}

function syncUIButtons() {
  const bowlBtn = document.getElementById("cricketBowlBtn");
  const hitBtn = document.getElementById("cricketHitBtn");
  const pauseBtn = document.getElementById("cricketPauseBtn");
  const resumeBtn = document.getElementById("cricketResumeBtn");
  const replayBtn = document.getElementById("cricketReplayBtn");
  const stateBadge = document.getElementById("stageStateBadge");

  const ballActive = arenaEngine.phase === "runup" || arenaEngine.phase === "inbound";
  if (bowlBtn) bowlBtn.disabled = ballActive || arenaEngine.phase === "hit_flight";
  if (hitBtn) hitBtn.disabled = arenaEngine.phase !== "inbound";
  if (pauseBtn) pauseBtn.disabled = arenaEngine.paused || arenaEngine.phase === "idle";
  if (resumeBtn) resumeBtn.disabled = !arenaEngine.paused;
  if (replayBtn) replayBtn.disabled = !lastDeliveryRecord;
  if (stateBadge) stateBadge.textContent = `STATE: ${stateManager.snapshot.currentState}`;
}

function bowlNextBall() {
  window.clearTimeout(autoBowlTimer);
  window.clearTimeout(animPhaseResetTimer);
  stateManager.transitionTo(AVATAR_STATES.BATTING, {
    cricketPhase: "backlift",
    cricketShot: selectedShotId,
    cricketTimer: 0,
    impactText: "",
  });

  const params = arenaEngine.startDelivery();
  lastDeliveryRecord = {
    ...params,
    shotId: selectedShotId,
    swingAtProgress: null,
  };
  scoreboard.setFeedback("BOWLER RUNNING IN...", "Watch the timing ring at the crease!", "TIMING: WATCH BALL");
  syncUIButtons();
}

function swingBat({ overrideProgress = null, overrideShot = null, isReplay = false } = {}) {
  if (arenaEngine.phase !== "inbound" || arenaEngine.paused) return;

  const shotId = overrideShot || selectedShotId;
  const ballProgress = overrideProgress ?? arenaEngine.ballProgress;
  if (lastDeliveryRecord && !isReplay) {
    lastDeliveryRecord.shotId = shotId;
    lastDeliveryRecord.swingAtProgress = ballProgress;
  }

  const outcome = evaluateTimingAndOutcome({
    shotId,
    ballProgress,
    ballLineOffset: arenaEngine.lineOffset,
    isSwingingEarly: ballProgress < (CRICKET_SHOTS[shotId]?.sweetSpot || 0.84),
  });

  arenaEngine.launchHitBall(outcome);
  if (!isReplay) {
    scoreboard.recordOutcome(outcome);
  }

  const shotName = CRICKET_SHOTS[shotId]?.name || "Shot";
  const quip = `"${pickQuip(outcome.event)}"`;

  // Trigger sound effects & character animations
  if (outcome.event === "SIX") {
    audioController.playSfx("bat_hit");
    window.setTimeout(() => audioController.playSfx("six_cheer"), 140);
    stateManager.transitionTo(AVATAR_STATES.BATTING, {
      cricketShot: shotId,
      cricketPhase: "swing",
      cricketTimer: 0,
      cricketDuration: 0.55,
      impactText: shotId === "helicopter" ? "HELI-SIX!" : "SIX!",
    });
    animPhaseResetTimer = window.setTimeout(() => {
      stateManager.transitionTo(AVATAR_STATES.CELEBRATING, {
        cricketPhase: "celebrate_six",
        impactText: "SIX!!",
      });
    }, 560);
    scoreboard.setFeedback(`🚀 ${shotName}: MASSIVE SIX!`, quip, `TIMING: ${outcome.zone.toUpperCase()}`);
    showToast("SIXER! Fireworks in Toon Stadium!", "success");
  } else if (outcome.event === "FOUR") {
    audioController.playSfx("bat_hit");
    window.setTimeout(() => audioController.playSfx("victory"), 180);
    stateManager.transitionTo(AVATAR_STATES.BATTING, {
      cricketShot: shotId,
      cricketPhase: "swing",
      cricketTimer: 0,
      cricketDuration: 0.55,
      impactText: "FOUR!",
    });
    animPhaseResetTimer = window.setTimeout(() => {
      stateManager.transitionTo(AVATAR_STATES.CELEBRATING, {
        cricketPhase: "celebrate_four",
        impactText: "FOUR!",
      });
    }, 560);
    scoreboard.setFeedback(`💥 ${shotName}: CRACKING FOUR!`, quip, `TIMING: ${outcome.zone.toUpperCase()}`);
  } else if (outcome.event === "BOWLED" || outcome.event === "OUT") {
    audioController.playSfx(outcome.event === "BOWLED" ? "bowled" : "bat_hit");
    window.setTimeout(() => audioController.playSfx("reaction"), 200);
    stateManager.transitionTo(AVATAR_STATES.DIZZY, {
      cricketPhase: "bowled",
      impactText: outcome.event,
    });
    scoreboard.setFeedback(`💔 ${outcome.event}!`, quip, `TIMING: ${outcome.zone.toUpperCase()}`);
  } else if (outcome.event === "RUNS" || outcome.event === "DROPPED") {
    audioController.playSfx("bat_hit");
    stateManager.transitionTo(AVATAR_STATES.BATTING, {
      cricketShot: shotId,
      cricketPhase: "swing",
      cricketTimer: 0,
      cricketDuration: 0.45,
      impactText: `${outcome.runs} RUN${outcome.runs > 1 ? "S" : ""}!`,
    });
    animPhaseResetTimer = window.setTimeout(() => {
      stateManager.transitionTo(AVATAR_STATES.RUNNING, {
        cricketPhase: "run",
        impactText: "",
      });
    }, 460);
    scoreboard.setFeedback(
      outcome.event === "DROPPED" ? `😅 DROPPED CATCH! +${outcome.runs} Run(s)` : `🏃 +${outcome.runs} Run(s)`,
      quip,
      `TIMING: ${outcome.zone.toUpperCase()}`
    );
  } else {
    audioController.playSfx("whoosh");
    stateManager.transitionTo(AVATAR_STATES.BATTING, {
      cricketShot: shotId,
      cricketPhase: "swing",
      cricketTimer: 0,
      cricketDuration: 0.5,
      impactText: outcome.event,
    });
    scoreboard.setFeedback(`⚪ ${outcome.event}`, quip, `TIMING: ${outcome.zone.toUpperCase()}`);
  }

  syncUIButtons();
}

function handleBallPassedCrease({ lineOffset }) {
  const isBowled = Math.abs(lineOffset) < 0.28;
  const event = isBowled ? "BOWLED" : "MISS";
  arenaEngine.launchHitBall({ speed: 0, loft: 0, angleDeg: 0, event });
  scoreboard.recordOutcome({ runs: 0, event, isOut: isBowled });

  if (isBowled) {
    audioController.playSfx("bowled");
    stateManager.transitionTo(AVATAR_STATES.DIZZY, { cricketPhase: "bowled", impactText: "BOWLED!" });
    scoreboard.setFeedback("🪵 CLEAN BOWLED!", `"${pickQuip("BOWLED")}"`, "TIMING: TOO LATE!");
  } else {
    audioController.playSfx("whoosh");
    stateManager.transitionTo(AVATAR_STATES.SURPRISED, { impactText: "WHOOSH!" });
    scoreboard.setFeedback("💨 DOT BALL (Left Alone)", `"${pickQuip("DOT")}"`, "TIMING: MISSED");
  }
  scheduleResetAndAutoBowl();
  syncUIButtons();
}

function scheduleResetAndAutoBowl() {
  window.clearTimeout(animPhaseResetTimer);
  animPhaseResetTimer = window.setTimeout(() => {
    stateManager.transitionTo(AVATAR_STATES.IDLE, { cricketPhase: "ready", impactText: "" });
    syncUIButtons();
    const autoChk = document.getElementById("cricketAutoBowlToggle");
    if (autoChk && autoChk.checked && !arenaEngine.paused) {
      autoBowlTimer = window.setTimeout(() => bowlNextBall(), 1100);
    }
  }, 1900);
}

function replayLastShot() {
  if (!lastDeliveryRecord) return;
  const rec = { ...lastDeliveryRecord };
  window.clearTimeout(autoBowlTimer);
  window.clearTimeout(animPhaseResetTimer);
  stateManager.transitionTo(AVATAR_STATES.BATTING, {
    cricketPhase: "backlift",
    cricketShot: rec.shotId,
    cricketTimer: 0,
  });
  arenaEngine.startDelivery({ lineOffset: rec.lineOffset, speed: rec.speed });

  // Wait until ball reaches recorded swing point (or sweetSpot if missed)
  const targetP = rec.swingAtProgress ?? 0.84;
  const checkTimer = window.setInterval(() => {
    if (arenaEngine.phase === "inbound" && arenaEngine.ballProgress >= targetP) {
      window.clearInterval(checkTimer);
      swingBat({ overrideProgress: targetP, overrideShot: rec.shotId, isReplay: true });
    } else if (arenaEngine.phase !== "runup" && arenaEngine.phase !== "inbound") {
      window.clearInterval(checkTimer);
    }
  }, 25);
  showToast("Replaying previous delivery & shot!", "info");
}

function startGameLoop() {
  const tick = (now) => {
    const dt = Math.min(0.05, (now - lastTs) / 1000);
    lastTs = now;

    const snap = stateManager.snapshot;
    if (snap.currentState === AVATAR_STATES.BATTING && !arenaEngine.paused) {
      stateManager.updateTransient({ cricketTimer: snap.cricketTimer + dt });
    }

    arenaEngine.step(dt, {
      onPassedCrease: handleBallPassedCrease,
      onFlightDone: () => {
        scheduleResetAndAutoBowl();
        syncUIButtons();
      },
    });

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
      showToast("Demo star padded up at the crease!", "success");
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      quickBtn.disabled = false;
      quickBtn.textContent = "Load Demo Star";
    }
  });
}

async function bootstrap() {
  initSharedChrome("cricket");

  const canvas = document.getElementById("cricketStageCanvas");
  avatarController = new AvatarController({
    canvas,
    stateManager,
    profile,
    stagePlugin: arenaEngine,
  });
  avatarController.start();

  updateAvatarBanner();
  await initQuickDemoLoader();
  audioController.preloadSfx(["bat_hit", "six_cheer", "bowled", "whoosh", "victory", "reaction"]);

  renderShotButtons();
  syncUIButtons();

  document.getElementById("cricketBowlBtn")?.addEventListener("click", () => bowlNextBall());
  document.getElementById("cricketHitBtn")?.addEventListener("click", () => swingBat());

  // Click / Tap anywhere on stadium canvas swings if ball is incoming, or bowls if idle!
  canvas?.addEventListener("click", () => {
    if (arenaEngine.phase === "inbound") {
      swingBat();
    } else if (arenaEngine.phase === "idle" || arenaEngine.phase === "finished" || arenaEngine.phase === "missed") {
      bowlNextBall();
    }
  });

  // Keyboard shortcuts: Space to bowl/swing, 1-6 or Arrows to pick shots
  window.addEventListener("keydown", (e) => {
    if (e.target.tagName === "INPUT" || e.target.tagName === "SELECT") return;
    if (e.key === " ") {
      e.preventDefault();
      if (arenaEngine.phase === "inbound") swingBat();
      else if (arenaEngine.phase === "idle" || arenaEngine.phase === "finished" || arenaEngine.phase === "missed") bowlNextBall();
    } else if (e.key >= "1" && e.key <= "6") {
      const keys = Object.keys(CRICKET_SHOTS);
      const chosen = keys[Number(e.key) - 1];
      if (chosen) {
        selectedShotId = chosen;
        renderShotButtons();
      }
    } else if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      const keys = Object.keys(CRICKET_SHOTS);
      const idx = keys.indexOf(selectedShotId);
      const next = (idx + (e.key === "ArrowRight" ? 1 : -1) + keys.length) % keys.length;
      selectedShotId = keys[next];
      renderShotButtons();
    }
  });

  document.getElementById("cricketPauseBtn")?.addEventListener("click", () => {
    arenaEngine.paused = true;
    syncUIButtons();
  });
  document.getElementById("cricketResumeBtn")?.addEventListener("click", () => {
    arenaEngine.paused = false;
    syncUIButtons();
  });
  document.getElementById("cricketReplayBtn")?.addEventListener("click", () => replayLastShot());
  document.getElementById("cricketRestartBtn")?.addEventListener("click", () => {
    window.clearTimeout(autoBowlTimer);
    window.clearTimeout(animPhaseResetTimer);
    arenaEngine.phase = "idle";
    arenaEngine.stumpsBroken = false;
    arenaEngine.bannerOverlay = "";
    scoreboard.resetMatch();
    stateManager.stopAllAnimations();
    syncUIButtons();
    showToast("New cricket match started!", "info");
  });

  document.getElementById("cricketJerseyColor")?.addEventListener("input", (e) => {
    profile.outfit = { ...(profile.outfit || {}), cricketJerseyColor: e.target.value };
    saveActiveAvatar(profile);
    avatarController?.setProfile(profile);
  });

  document.getElementById("cricketHeadgearSelect")?.addEventListener("change", (e) => {
    profile.outfit = { ...(profile.outfit || {}), accessory: e.target.value };
    saveActiveAvatar(profile);
    avatarController?.setProfile(profile);
  });

  document.getElementById("cricketMuteBtn")?.addEventListener("click", (e) => {
    audioController.setMuted(!audioController.muted);
    e.currentTarget.textContent = audioController.muted ? "🔇 Unmute SFX" : "🔊 Mute SFX";
  });

  new ExportController({
    canvas,
    audioController,
    stateManager,
    filenamePrefix: "toon-tamasha-cricket",
  });

  startGameLoop();
}

bootstrap();
