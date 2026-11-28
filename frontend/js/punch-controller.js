/**
 * TOON TAMASHA - Activity Three: Punch My Cartoon Slapstick Boxing Arena
 * Interactive fictional cartoon arcade game with squash & stretch, dizzy stars,
 * soft mat knockdowns, combo counter, local high score, and cartoon SFX.
 */

import { AudioController } from "./audio-controller.js";
import { AvatarController } from "./avatar-controller.js";
import { AVATAR_STATES, AvatarStateManager } from "./avatar-state.js";
import { initSharedChrome, refreshSessionChip, showToast } from "./app.js";
import { apiUrl } from "./config.js";
import { ExportController } from "./export-controller.js";
import {
  createDefaultAvatarProfile,
  generateSamplePortraitBlob,
  loadActiveAvatar,
  loadPunchHighScore,
  saveActiveAvatar,
  savePunchHighScore,
} from "./storage.js";

const stateManager = new AvatarStateManager("punch");
const audioController = new AudioController();
let avatarController = null;

let hitCount = 0;
let comboCount = 0;
let highScore = loadPunchHighScore();
let comboResetTimer = null;
let reactionResetTimer = null;
let lastTs = performance.now();

const PUNCH_MOVES = {
  jab: {
    duration: 0.48,
    sfx: "punch",
    words: ["BONK!", "BOOP!", "POW!"],
    quips: [
      "Boop! Right on the cartoon nose!",
      "Wobbly bobblehead defense failed!",
      "100% foam-glove comedy impact!",
    ],
  },
  hook: {
    duration: 0.62,
    sfx: "punch",
    words: ["WHACK!", "SMACK!", "KABOOM!"],
    quips: [
      "Spin cycle activated! Look at that head tilt!",
      "Comic shockwaves across the arena!",
      "That face just entered cartoon orbit!",
    ],
  },
  uppercut: {
    duration: 0.72,
    sfx: "boing",
    words: ["BOING!", "ZOOM!", "SPROING!"],
    quips: [
      "BOING! Gravity took a coffee break!",
      "Spring-loaded cartoon launch!",
      "Uppercut to the comedy stratosphere!",
    ],
  },
  knockdown: {
    duration: 1.45,
    sfx: "bounce",
    words: ["SPLAT!", "WHOOPS!", "THWACK!"],
    quips: [
      "Landed on the soft cartoon mat — bouncing right back up!",
      "Seeing yellow stars... still looking fabulous!",
      "Cartoon physics: zero injury, maximum drama!",
    ],
  },
};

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

function updateScoreboard(quipText) {
  const hitsEl = document.getElementById("punchHitCount");
  const comboEl = document.getElementById("punchComboCount");
  const highEl = document.getElementById("punchHighScore");
  const bannerEl = document.getElementById("punchReactionBanner");
  const badgeEl = document.getElementById("stageStateBadge");

  if (hitsEl) hitsEl.textContent = String(hitCount);
  if (comboEl) comboEl.textContent = `${comboCount}x`;
  if (highEl) highEl.textContent = String(highScore);
  if (bannerEl && quipText) bannerEl.textContent = quipText;
  if (badgeEl) badgeEl.textContent = `STATE: ${stateManager.snapshot.currentState}`;
}

function triggerPunch(moveKey = "jab", side = null) {
  const move = PUNCH_MOVES[moveKey] || PUNCH_MOVES.jab;
  hitCount += 1;
  comboCount += 1;
  highScore = savePunchHighScore(Math.max(highScore, hitCount));

  const dir = side ?? (Math.random() > 0.5 ? 1 : -1);
  const word = move.words[Math.floor(Math.random() * move.words.length)];
  const quip = move.quips[Math.floor(Math.random() * move.quips.length)];

  avatarController.triggerIncomingGlove(dir);
  audioController.playSfx(move.sfx);

  if (moveKey === "knockdown") {
    window.setTimeout(() => audioController.playSfx("reaction"), 260);
  }

  stateManager.transitionTo(AVATAR_STATES.PUNCHING, {
    punchReaction: moveKey,
    punchTimer: 0,
    punchDuration: move.duration,
    punchDirection: dir,
    hitCount,
    comboCount,
    impactText: word,
  });

  // Celebrate combo milestones!
  if (comboCount > 0 && comboCount % 10 === 0) {
    window.setTimeout(() => {
      audioController.playSfx("victory");
      stateManager.transitionTo(AVATAR_STATES.CELEBRATING, { impactText: "" });
      updateScoreboard(`🏆 ${comboCount}x COMBO CHAMPION! Crowd goes wild!`);
      showToast(`${comboCount}x Slapstick Combo Streak!`, "success");
    }, move.duration * 1000);
  } else {
    updateScoreboard(`${word} ${quip}`);
  }

  window.clearTimeout(comboResetTimer);
  comboResetTimer = window.setTimeout(() => {
    comboCount = 0;
    updateScoreboard();
  }, 2400);

  window.clearTimeout(reactionResetTimer);
  reactionResetTimer = window.setTimeout(() => {
    if (hitCount % 6 === 0) {
      stateManager.transitionTo(AVATAR_STATES.DIZZY, { impactText: "DIZZY!" });
      audioController.playSfx("reaction");
      updateScoreboard("😵 Too many boops! Spinning stars mode!");
      reactionResetTimer = window.setTimeout(() => {
        stateManager.transitionTo(AVATAR_STATES.LAUGHING, { impactText: "" });
        updateScoreboard("😂 Shook it off and laughing!");
        reactionResetTimer = window.setTimeout(() => {
          stateManager.transitionTo(AVATAR_STATES.IDLE, { impactText: "" });
          updateScoreboard();
        }, 1200);
      }, 1500);
    } else {
      stateManager.transitionTo(AVATAR_STATES.IDLE, { impactText: "" });
      updateScoreboard();
    }
  }, move.duration * 1000);
}

function startPunchTicker() {
  const tick = (now) => {
    const dt = Math.min(0.05, (now - lastTs) / 1000);
    lastTs = now;
    const snap = stateManager.snapshot;
    if (snap.currentState === AVATAR_STATES.PUNCHING) {
      stateManager.updateTransient({ punchTimer: snap.punchTimer + dt });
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
      showToast("Demo star stepped into the ring!", "success");
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      quickBtn.disabled = false;
      quickBtn.textContent = "Load Demo Star";
    }
  });
}

async function bootstrap() {
  initSharedChrome("punch");

  const canvas = document.getElementById("punchStageCanvas");
  const profile = loadActiveAvatar() || createDefaultAvatarProfile();
  avatarController = new AvatarController({ canvas, stateManager, profile });
  avatarController.start();

  updateAvatarBanner();
  await initQuickDemoLoader();
  audioController.preloadSfx();

  updateScoreboard("Tap the cartoon character, click a move, or press J / K / L / Space!");

  // Direct canvas tap/click punch!
  canvas?.addEventListener("click", (e) => {
    const rect = canvas.getBoundingClientRect();
    const relX = (e.clientX - rect.left) / rect.width;
    const side = relX < 0.5 ? -1 : 1;
    const moves = ["jab", "hook", "uppercut", "knockdown"];
    const randomMove = moves[hitCount % moves.length];
    triggerPunch(randomMove, side);
  });

  document.querySelectorAll(".punch-move-btn[data-move]").forEach((btn) => {
    btn.addEventListener("click", () => {
      triggerPunch(btn.dataset.move);
    });
  });

  // Keyboard arcade controls
  window.addEventListener("keydown", (e) => {
    if (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA") return;
    const key = e.key.toLowerCase();
    if (key === "j") triggerPunch("jab");
    else if (key === "k") triggerPunch("hook");
    else if (key === "l") triggerPunch("uppercut");
    else if (key === " " || key === "b") {
      e.preventDefault();
      triggerPunch("knockdown");
    }
  });

  document.getElementById("punchResetBtn")?.addEventListener("click", () => {
    hitCount = 0;
    comboCount = 0;
    stateManager.stopAllAnimations();
    updateScoreboard("Round reset! Gloves up — ready for slapstick round 2!");
    showToast("Hit & combo counters reset!", "info");
  });

  document.getElementById("punchReplayBtn")?.addEventListener("click", () => {
    triggerPunch("uppercut");
    window.setTimeout(() => triggerPunch("knockdown"), 520);
  });

  document.getElementById("punchMuteBtn")?.addEventListener("click", (e) => {
    audioController.setMuted(!audioController.muted);
    e.currentTarget.textContent = audioController.muted ? "🔇 Unmute SFX" : "🔊 Mute SFX";
  });

  new ExportController({
    canvas,
    audioController,
    stateManager,
    filenamePrefix: "toon-tamasha-punch",
  });

  startPunchTicker();
}

bootstrap();
