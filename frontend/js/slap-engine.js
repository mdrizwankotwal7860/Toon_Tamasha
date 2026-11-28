/**
 * TOON TAMASHA — SLAP YOUR ENVY Kinematic State Engine & Timing Scorer
 * Pure ES6 simulation driving 5 slapstick phases (Prep -> Wind-up -> Impact+HitStop -> Reaction -> Victory),
 * 4 distinct slap styles, deterministic cheek-contact arm IK/FK, particles, camera zoom/shake, and timing score.
 */

export const SLAP_STYLES = {
  normal: {
    id: "normal",
    name: "Normal Slap",
    badge: "👋 Quick & Funny",
    desc: "Fast snapping backswing, clean cheek contact & instant comic bounce!",
    durationSec: 3.45,
    phases: {
      prepEnd: 0.55,
      windupEnd: 1.12,
      swingEnd: 1.26,
      impactEnd: 1.54,
      reactionEnd: 2.95,
    },
    hitStopSec: 0.09,
    zoomWindup: 1.16,
    zoomImpact: 1.44,
    shakePower: 14,
    windupScale: 1.22,
    impactScale: 1.38,
    scoreMultiplier: 1.0,
    approachCurvePower: 2.2,
    slowMoFactor: 1.0,
    impactWord: "PAAADAAAK!!!",
    victoryStamp: "SLAP OF THE DAY!",
    reactionLine: "AREY BHAI!!!",
    reactionSfx: "slap_react_arey",
    impactSfx: "slap_paadaak",
    accentColor: "#facc15",
    trailColor: "#fb923c",
    trailGlow: "#fde047",
    fxTheme: "classic",
  },
  super: {
    id: "super",
    name: "Super Slap",
    badge: "💥 Mega Impact",
    desc: "Massive full-torso coil, booming shockwave burst & ultra screen quake!",
    durationSec: 4.05,
    phases: {
      prepEnd: 0.62,
      windupEnd: 1.28,
      swingEnd: 1.44,
      impactEnd: 1.78,
      reactionEnd: 3.30,
    },
    hitStopSec: 0.115,
    zoomWindup: 1.24,
    zoomImpact: 1.58,
    shakePower: 27,
    windupScale: 1.38,
    impactScale: 1.62,
    scoreMultiplier: 1.5,
    approachCurvePower: 2.8,
    slowMoFactor: 1.0,
    impactWord: "MAHA-PAAADAAAK!!!",
    victoryStamp: "ENVY CONTROLLED!",
    reactionLine: "Meri izzat ka kya hua?!",
    reactionSfx: "slap_react_izzat",
    impactSfx: "slap_paadaak",
    accentColor: "#ec4899",
    trailColor: "#f43f5e",
    trailGlow: "#fde047",
    fxTheme: "mega",
  },
  slowmo: {
    id: "slowmo",
    name: "Slow-Motion Slap",
    badge: "🎬 Bullet-Time Drama",
    desc: "Dramatic slow-motion palm creep zoomed at the cheek before cracking loose!",
    durationSec: 4.45,
    phases: {
      prepEnd: 0.58,
      windupEnd: 1.18,
      swingEnd: 2.02, // Long cinematic slow-motion palm travel!
      impactEnd: 2.34,
      reactionEnd: 3.72,
    },
    hitStopSec: 0.12,
    zoomWindup: 1.22,
    zoomImpact: 1.64,
    shakePower: 20,
    windupScale: 1.28,
    impactScale: 1.48,
    scoreMultiplier: 1.35,
    approachCurvePower: 1.45,
    slowMoFactor: 0.3,
    impactWord: "SLOOOOW-PAAADAAAK!!!",
    victoryStamp: "FULL POWER COMEDY!",
    reactionLine: "Maine kya kiya tha?!",
    reactionSfx: "slap_react_maine",
    impactSfx: "slap_paadaak",
    accentColor: "#22d3ee",
    trailColor: "#38bdf8",
    trailGlow: "#c084fc",
    fxTheme: "slowmo",
  },
  thunder: {
    id: "thunder",
    name: "Thunder Slap",
    badge: "⚡ High-Voltage KO",
    desc: "Crackling lightning charge, neon palm streak & electric shock hair bounce!",
    durationSec: 4.00,
    phases: {
      prepEnd: 0.58,
      windupEnd: 1.22,
      swingEnd: 1.37,
      impactEnd: 1.70,
      reactionEnd: 3.25,
    },
    hitStopSec: 0.105,
    zoomWindup: 1.20,
    zoomImpact: 1.54,
    shakePower: 24,
    windupScale: 1.30,
    impactScale: 1.50,
    scoreMultiplier: 1.6,
    approachCurvePower: 3.1,
    slowMoFactor: 1.0,
    impactWord: "THUNDER PAAADAAAK!!!",
    victoryStamp: "10,000 VOLT COMEDY!",
    reactionLine: "Bas kar bhai!",
    reactionSfx: "slap_react_baskar",
    impactSfx: "slap_thunder",
    accentColor: "#38bdf8",
    trailColor: "#22d3ee",
    trailGlow: "#fde047",
    fxTheme: "thunder",
  },
};

export const ENVY_TARGETS = [
  {
    id: "sharma_bragger",
    name: "Show-Off Sharma",
    title: "EMI Flex Champion",
    smugLine: "Bro, you don't even have the latest titanium phone?",
    defeatedLine: "Okay okay, my EMI is due tomorrow anyway...",
    skin: "#f5c29b",
    shirt: "#ef4444",
    accent: "#fde047",
    hairColor: "#1f1235",
    hairStyle: "pompadour",
    prop: "shades",
  },
  {
    id: "gossip_padosi",
    name: "No-Filter Chacha",
    title: "Sunday Marks Auditor",
    smugLine: "Sharma ji's son scored 99.8%. What is your rank?",
    defeatedLine: "Marks are just numbers, beta! Sorry!",
    skin: "#e9b388",
    shirt: "#f97316",
    accent: "#22d3ee",
    hairColor: "#cbd5e1",
    hairStyle: "sidepart",
    prop: "mustache",
  },
  {
    id: "spoiler_raja",
    name: "Spoiler Raja",
    title: "Climax Destroyer",
    smugLine: "Hey! In the ending, the hero actually—",
    defeatedLine: "Zip! Mouth sealed! Enjoy your movie!",
    skin: "#f6c9a5",
    shirt: "#7c3aed",
    accent: "#facc15",
    hairColor: "#2b163b",
    hairStyle: "spiky",
    prop: "popcorn",
  },
  {
    id: "treat_ghost",
    name: "Treat-Dodger Pappu",
    title: "Wallet Amnesia Pro",
    smugLine: "Oh no, I left my UPI phone in my other jeans!",
    defeatedLine: "Waiter! Bring the bill, I'm paying double!",
    skin: "#eab087",
    shirt: "#16a34a",
    accent: "#fb7185",
    hairColor: "#311b1b",
    hairStyle: "curly",
    prop: "tie",
  },
  {
    id: "topper_vicky",
    name: "Crying Topper Vicky",
    title: "98% 'Failure' Drama",
    smugLine: "Bro I studied nothing, I'll fail... (gets 98/100)",
    defeatedLine: "Okay fine, I memorized the whole textbook!",
    skin: "#f9cfb0",
    shirt: "#0284c7",
    accent: "#facc15",
    hairColor: "#1e1b4b",
    hairStyle: "nerd",
    prop: "glasses",
  },
];

export const SLAP_REASONS = [
  "Ate my last piece of biryani!",
  "Said 'Sharma ji ka beta got 99%'!",
  "Spoiled the movie climax on purpose!",
  "Forgot his wallet again when the bill arrived!",
  "Hogged hostel Wi-Fi during exam night!",
  "Bragged 'I didn't study' and topped the class!",
];

export const PLAYER_X = 215;
export const TARGET_X = 585;
export const CHARACTER_BASE_Y = 398;

/**
 * Evaluate player's click accuracy on the oscillating timing bar [0..1] (0.50 = sweet spot).
 * Purely deterministic so scores reflect actual timing skill, never random numbers.
 */
export function evaluateSlapTiming(meterPos, styleId = "normal") {
  const clamped = Math.max(0, Math.min(1, Number(meterPos ?? 0.5)));
  const dist = Math.abs(clamped - 0.5);
  const style = SLAP_STYLES[styleId] || SLAP_STYLES.normal;
  const accuracyPct = Math.max(5, Math.round((1 - dist * 2) * 100));

  let tier;
  let baseScore;
  let bonusZoom = 0;
  let extraParticles = 0;

  if (dist <= 0.075) {
    tier = "PERFECT SLAP!";
    baseScore = 100;
    bonusZoom = 0.08;
    extraParticles = 18;
  } else if (dist <= 0.17) {
    tier = "GREAT SLAP!";
    baseScore = 75;
    bonusZoom = 0.04;
    extraParticles = 10;
  } else if (dist <= 0.30) {
    tier = "GOOD SLAP!";
    baseScore = 50;
    bonusZoom = 0.01;
    extraParticles = 5;
  } else {
    tier = dist < 0.5 ? (clamped < 0.5 ? "EARLY SLAP!" : "LATE SLAP!") : "WILD SLAP!";
    baseScore = 25;
    bonusZoom = 0;
    extraParticles = 2;
  }

  const points = Math.round(baseScore * style.scoreMultiplier);
  return {
    tier,
    isPerfect: tier === "PERFECT SLAP!",
    baseScore,
    multiplier: style.scoreMultiplier,
    points,
    accuracyPct,
    bonusZoom,
    extraParticles,
    distFromCenter: Number(dist.toFixed(4)),
  };
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function lerp(a, b, t) {
  return a + (b - a) * clamp(t, 0, 1);
}

function easeOutCubic(t) {
  const u = clamp(t, 0, 1);
  return 1 - (1 - u) ** 3;
}

function easeInOutQuad(t) {
  const u = clamp(t, 0, 1);
  return u < 0.5 ? 2 * u * u : 1 - ((-2 * u + 2) ** 2) / 2;
}

function easeOutBack(t) {
  const u = clamp(t, 0, 1);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * ((u - 1) ** 3) + c1 * ((u - 1) ** 2);
}

export class SlapArenaEngine {
  constructor() {
    this.stageW = 800;
    this.stageH = 500;
    this.mode = "idle"; // "idle" | "playing" | "finished"
    this.styleId = "normal";
    this.targetId = ENVY_TARGETS[0].id;
    this.reasonText = SLAP_REASONS[0];
    this.reducedMotion = false;

    this.elapsed = 0;
    this.idleClock = 0;
    this.meterPhase = 0;
    this.meterSpeed = 2.05; // sweeps cleanly back & forth every ~1.5s
    this.lastMeterPos = 0.5;
    this.lastTimingResult = null;

    this.totalScore = 0;
    this.slapCount = 0;
    this.perfectCount = 0;
    this.streak = 0;

    this.hitStopTimer = 0;
    this.trailPoints = [];
    this.particles = [];
    this.firedCues = new Set();
    this.lastReplayParams = null;
    this._cueHandler = null;
  }

  onCue(handler) {
    this._cueHandler = handler;
  }

  get currentStyle() {
    return SLAP_STYLES[this.styleId] || SLAP_STYLES.normal;
  }

  /** Smooth triangle/sine oscillation in [0, 1] for timing meter. */
  getMeterPos() {
    if (this.mode === "playing") return this.lastMeterPos;
    return 0.5 + 0.48 * Math.sin(this.meterPhase);
  }

  setStyle(styleId) {
    if (SLAP_STYLES[styleId]) {
      this.styleId = styleId;
    }
  }

  setTarget(targetId) {
    this.targetId = targetId || ENVY_TARGETS[0].id;
  }

  setReason(reason) {
    this.reasonText = String(reason || SLAP_REASONS[0]).trim() || SLAP_REASONS[0];
  }

  setReducedMotion(enabled) {
    this.reducedMotion = Boolean(enabled);
  }

  resetToIdle() {
    this.mode = "idle";
    this.elapsed = 0;
    this.hitStopTimer = 0;
    this.trailPoints = [];
    this.particles = [];
    this.firedCues.clear();
  }

  triggerSlap({
    styleId = this.styleId,
    meterPos = null,
    isReplay = false,
  } = {}) {
    if (SLAP_STYLES[styleId]) this.styleId = styleId;
    const capturedMeter = meterPos !== null ? clamp(meterPos, 0, 1) : this.getMeterPos();
    const timing = evaluateSlapTiming(capturedMeter, this.styleId);

    this.resetToIdle();
    this.mode = "playing";
    this.lastMeterPos = capturedMeter;
    this.lastTimingResult = timing;

    if (!isReplay) {
      this.slapCount += 1;
      this.totalScore += timing.points;
      if (timing.isPerfect) {
        this.perfectCount += 1;
        this.streak += 1;
      } else {
        this.streak = 0;
      }
      this.lastReplayParams = {
        styleId: this.styleId,
        meterPos: capturedMeter,
      };
    }

    this._emitCue("prep", timing);
    return timing;
  }

  replayLastSlap() {
    const params = this.lastReplayParams || {
      styleId: this.styleId,
      meterPos: this.lastMeterPos,
    };
    return this.triggerSlap({
      styleId: params.styleId,
      meterPos: params.meterPos,
      isReplay: true,
    });
  }

  _emitCue(name, payload = {}) {
    if (this.firedCues.has(name)) return;
    this.firedCues.add(name);
    if (typeof this._cueHandler === "function") {
      this._cueHandler(name, {
        style: this.currentStyle,
        timing: this.lastTimingResult,
        ...payload,
      });
    }
  }

  _spawnImpactParticles(cx, cy) {
    const style = this.currentStyle;
    const count = Math.min(60, 26 + (this.lastTimingResult?.extraParticles || 0));
    this.particles = [];
    const palette = [style.accentColor, style.trailColor, "#ffffff", "#fde047", "#ec4899"];
    for (let i = 0; i < count; i++) {
      // Deterministic evenly spread burst velocities (golden angle distribution)
      const angle = (i * 2.39996) % (Math.PI * 2);
      const speed = 170 + ((i * 53) % 260) * (this.styleId === "super" ? 1.25 : 1.0);
      const kind = i % 3 === 0 ? "star" : i % 3 === 1 ? "spark" : "ring_dot";
      this.particles.push({
        x: cx,
        y: cy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 45,
        size: kind === "star" ? 9 + (i % 6) : 4 + (i % 5),
        rot: angle,
        vRot: ((i % 2 === 0 ? 1 : -1) * (4 + (i % 5))),
        life: 0.55 + ((i % 7) * 0.08),
        maxLife: 0.95,
        color: palette[i % palette.length],
        kind,
      });
    }
  }

  step(dt) {
    const stepDt = Math.max(0, Math.min(0.05, Number(dt) || 0));
    this.idleClock += stepDt;

    if (this.mode !== "playing") {
      const meterRate = this.styleId === "super" ? 2.35 : this.styleId === "slowmo" ? 1.75 : 2.05;
      this.meterPhase += stepDt * meterRate;
      return this.getFrameState();
    }

    const style = this.currentStyle;
    const { phases } = style;
    const prevElapsed = this.elapsed;

    // Hit-stop freezes time progression smoothly right at cheek contact (80–120 ms)!
    if (this.hitStopTimer > 0) {
      this.hitStopTimer = Math.max(0, this.hitStopTimer - stepDt);
      return this.getFrameState();
    }

    // Advance simulation clock cleanly through the 5 phases
    this.elapsed += stepDt;

    // Trigger hit-stop cleanly the exact frame we cross swingEnd (contact instant)
    if (prevElapsed < phases.swingEnd && this.elapsed >= phases.swingEnd) {
      this.elapsed = phases.swingEnd;
      this.hitStopTimer = this.reducedMotion ? 0.04 : style.hitStopSec;
      const frameNow = this.getFrameState();
      this._spawnImpactParticles(frameNow.targetCheek.x, frameNow.targetCheek.y);
      this._emitCue("impact", { cheek: frameNow.targetCheek });
    }

    if (prevElapsed < phases.prepEnd && this.elapsed >= phases.prepEnd) {
      this._emitCue("windup");
    }
    if (prevElapsed < phases.windupEnd && this.elapsed >= phases.windupEnd) {
      this._emitCue("swing");
    }
    if (prevElapsed < phases.impactEnd && this.elapsed >= phases.impactEnd) {
      this._emitCue("boing");
      this._emitCue("stars");
    }
    if (prevElapsed < phases.impactEnd + 0.16 && this.elapsed >= phases.impactEnd + 0.16) {
      this._emitCue("reaction");
    }
    if (prevElapsed < phases.reactionEnd && this.elapsed >= phases.reactionEnd) {
      this._emitCue("victory");
    }

    // Record glowing hand trail during windup -> approach -> impact follow-through
    if (this.elapsed >= phases.prepEnd && this.elapsed <= phases.impactEnd + 0.08) {
      const fs = this.getFrameState();
      this.trailPoints.push({
        x: fs.handWorld.palmX,
        y: fs.handWorld.palmY,
        scale: fs.handWorld.palmScale,
        t: this.elapsed,
      });
      if (this.trailPoints.length > 18) {
        this.trailPoints.shift();
      }
    } else if (this.trailPoints.length > 0) {
      this.trailPoints.shift();
    }

    // Step particles smoothly after contact
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx * stepDt;
      p.y += p.vy * stepDt;
      p.vy += 420 * stepDt;
      p.vx *= 0.96;
      p.rot += p.vRot * stepDt;
      p.life -= stepDt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
      }
    }

    if (this.elapsed >= style.durationSec) {
      this.elapsed = style.durationSec;
      this.mode = "finished";
    }

    return this.getFrameState();
  }

  /**
   * Computes exact articulated character poses, Cheek Contact FK/IK alignment,
   * camera zoom/shake, and cheek deformation at current simulation timestamp.
   */
  getFrameState() {
    const style = this.currentStyle;
    const { phases } = style;
    const t = this.elapsed;

    let phaseName = "idle";
    if (this.mode === "playing" || this.mode === "finished") {
      if (t < phases.prepEnd) phaseName = "prep";
      else if (t < phases.windupEnd) phaseName = "windup";
      else if (t < phases.swingEnd) phaseName = "approach";
      else if (this.hitStopTimer > 0) phaseName = "hitstop";
      else if (t < phases.impactEnd) phaseName = "impact";
      else if (t < phases.reactionEnd) phaseName = "reaction";
      else phaseName = "victory";
    }

    // Idle gentle breathing
    const breath = Math.sin(this.idleClock * 2.7);
    const pBaseX = PLAYER_X;
    const tBaseX = TARGET_X;
    const baseY = CHARACTER_BASE_Y;

    // Player kinematic defaults
    let pOffsetX = 0;
    let pOffsetY = breath * 2.5;
    let pTorsoLean = 0.04;
    let pUpperTwist = 0;
    let pHeadRot = 0.03 * breath;
    let pSquashX = 1.0;
    let pSquashY = 1.0;
    let pMood = "neutral";

    // Target kinematic defaults
    let tOffsetX = 0;
    let tOffsetY = -breath * 2.2;
    let tLeanRot = -0.03;
    let tHeadOffX = 0;
    let tHeadOffY = 0;
    let tHeadRot = -0.02 * breath;
    let tHeadBack = 0;
    let tSquashX = 1.0;
    let tSquashY = 1.0;
    let cheekDeform = 0;
    let cheekRedness = 0;
    let hairBounce = 0;
    let eyeMode = "smug";
    let dizzyStarsAlpha = 0;
    let wobbleAngle = 0;
    let showSpeechBubble = false;

    // Camera defaults
    let camZoom = 1.0;
    let focusX = this.stageW * 0.5;
    let focusY = this.stageH * 0.48;
    let shakeX = 0;
    let shakeY = 0;
    let shakeRot = 0;

    // FX defaults
    let flashAlpha = 0;
    let impactBurstScale = 0;
    let speedLinesAlpha = 0;
    let slowMoRipple = 0;
    let resultStampAlpha = 0;

    // Reference cheek center on target in world coordinates (updated with target motion)
    const restingCheekWorld = { x: tBaseX - 38, y: baseY - 148 };

    // Hand trajectory anchor endpoints
    const pShoulderBaseX = pBaseX + 34;
    const pShoulderBaseY = baseY - 68;
    const pElbowBend = { x: pBaseX - 8, y: baseY - 110 };

    let handX = pBaseX + 54;
    let handY = baseY - 36;
    let handRot = 0.25;
    let handScale = 1.0;
    let handOpen = false;
    let motionGlow = 0;

    if (phaseName === "prep") {
      const k = easeInOutQuad(t / phases.prepEnd);
      pMood = "angry";
      pTorsoLean = lerp(0.04, -0.14, k);
      pUpperTwist = lerp(0, -0.35, k);
      pHeadRot = lerp(0, 0.08, k);
      pSquashX = 1 - 0.04 * k;
      pSquashY = 1 + 0.04 * k;
      handX = lerp(pBaseX + 52, pBaseX - 42, k);
      handY = lerp(baseY - 40, baseY - 118, k);
      handRot = lerp(0.2, -1.05, k);
      handScale = lerp(1.0, 1.12, k);
      handOpen = true;
      eyeMode = "smug";
    } else if (phaseName === "windup") {
      const k = easeOutCubic((t - phases.prepEnd) / Math.max(0.05, phases.windupEnd - phases.prepEnd));
      pMood = "fierce";
      pOffsetX = lerp(0, -18, k);
      pTorsoLean = lerp(-0.14, -0.34, k);
      pUpperTwist = lerp(-0.35, -0.78, k);
      pHeadRot = lerp(0.08, 0.14, k);
      pSquashX = 1 + 0.09 * k;
      pSquashY = 1 - 0.08 * k;

      const coilX = style.id === "super" ? pBaseX - 112 : pBaseX - 86;
      const coilY = style.id === "super" ? baseY - 156 : baseY - 142;
      handX = lerp(pBaseX - 42, coilX, k);
      handY = lerp(baseY - 118, coilY, k);
      handRot = lerp(-1.05, -1.78, k);
      handScale = lerp(1.12, style.windupScale, k);
      handOpen = true;
      motionGlow = 0.55 + 0.45 * k;

      camZoom = lerp(1.0, style.zoomWindup, k);
      focusX = lerp(this.stageW * 0.5, this.stageW * 0.47, k);
      focusY = lerp(this.stageH * 0.48, baseY - 125, k);
      speedLinesAlpha = k * 0.35;
      eyeMode = k > 0.65 ? "nervous" : "smug";
    } else if (phaseName === "approach") {
      const rawK = (t - phases.windupEnd) / Math.max(0.04, phases.swingEnd - phases.windupEnd);
      const k = clamp(rawK, 0, 1) ** style.approachCurvePower;
      pMood = "swing";
      pOffsetX = lerp(-18, 126, easeOutCubic(rawK));
      pTorsoLean = lerp(-0.34, 0.36, k);
      pUpperTwist = lerp(-0.78, 0.72, k);
      pHeadRot = lerp(0.14, -0.1, k);
      pSquashX = 1 - 0.12 * Math.sin(k * Math.PI);
      pSquashY = 1 + 0.14 * Math.sin(k * Math.PI);

      const coilX = style.id === "super" ? pBaseX - 112 : pBaseX - 86;
      const coilY = style.id === "super" ? baseY - 156 : baseY - 142;
      // Whip arc across the foreground into exact cheek center!
      const arcLift = Math.sin(k * Math.PI) * (style.id === "super" ? -42 : style.id === "slowmo" ? 22 : -18);
      handX = lerp(coilX, restingCheekWorld.x, k);
      handY = lerp(coilY, restingCheekWorld.y, k) + arcLift;
      handRot = lerp(-1.78, 0.08, k);
      // 3D foreground depth pop mid-swing!
      handScale = lerp(style.windupScale, style.impactScale, k) + Math.sin(k * Math.PI) * 0.25;
      handOpen = true;
      motionGlow = 1.0;

      camZoom = lerp(style.zoomWindup, style.zoomImpact + (this.lastTimingResult?.bonusZoom || 0), k);
      focusX = lerp(this.stageW * 0.47, restingCheekWorld.x - 16, k);
      focusY = lerp(baseY - 125, restingCheekWorld.y + 8, k);
      speedLinesAlpha = 0.65;
      slowMoRipple = style.fxTheme === "slowmo" ? Math.sin(rawK * Math.PI * 5) * 0.5 + 0.5 : 0;
      eyeMode = rawK > 0.6 ? "wide_shock" : "nervous";
    } else if (phaseName === "hitstop" || phaseName === "impact") {
      const k = phaseName === "hitstop"
        ? 0
        : clamp((t - phases.swingEnd) / Math.max(0.05, phases.impactEnd - phases.swingEnd), 0, 1);

      pMood = "swing";
      pOffsetX = lerp(126, 98, k);
      pTorsoLean = lerp(0.36, 0.24, k);
      pUpperTwist = lerp(0.72, 0.52, k);
      pSquashX = 1.08;
      pSquashY = 0.94;

      // Temporary cheek deformation & sideways head slam
      const impactEnv = phaseName === "hitstop" ? 1.0 : Math.sin((1 - k * 0.45) * Math.PI * 0.5);
      cheekDeform = impactEnv * (style.id === "super" ? 1.0 : 0.85);
      cheekRedness = lerp(0.95, 0.65, k);

      tHeadOffX = lerp(6, 38, easeOutCubic(k));
      tHeadOffY = lerp(0, -14, easeOutCubic(k));
      tHeadRot = lerp(0.18, 0.68, easeOutCubic(k));
      tLeanRot = lerp(0.04, 0.34, easeOutCubic(k));
      tSquashX = 1 + 0.16 * impactEnv;
      tSquashY = 1 - 0.14 * impactEnv;
      hairBounce = lerp(0.4, 1.0, k);
      eyeMode = "wide_shock";

      // Lock hand right onto the displaced cheek during hitstop, then follow through smoothly
      const currentCheekX = tBaseX + tOffsetX + tHeadOffX - 36;
      const currentCheekY = baseY + tOffsetY - 148 + tHeadOffY;
      if (phaseName === "hitstop" || k < 0.35) {
        handX = currentCheekX;
        handY = currentCheekY;
      } else {
        const followK = (k - 0.35) / 0.65;
        handX = lerp(currentCheekX, currentCheekX + 74, easeOutCubic(followK));
        handY = lerp(currentCheekY, currentCheekY - 62, easeOutCubic(followK));
      }
      handRot = lerp(0.08, 0.95, k);
      handScale = style.impactScale;
      handOpen = true;
      motionGlow = 1 - k * 0.5;

      camZoom = (style.zoomImpact + (this.lastTimingResult?.bonusZoom || 0)) * lerp(1.0, 0.92, k);
      focusX = currentCheekX - 18;
      focusY = currentCheekY + 8;

      if (phaseName === "hitstop") {
        flashAlpha = 0.72;
        impactBurstScale = 1.18;
      } else {
        flashAlpha = Math.max(0, 0.55 * (1 - k * 2.2));
        impactBurstScale = lerp(1.25, 0.95, k);
        if (!this.reducedMotion) {
          const decay = 1 - k * 0.6;
          const pwr = style.shakePower * decay;
          shakeX = Math.sin(k * 52) * pwr;
          shakeY = Math.cos(k * 64) * pwr * 0.78;
          shakeRot = Math.sin(k * 45) * 0.025 * decay;
        }
      }
      speedLinesAlpha = 0.85 * (1 - k * 0.5);
    } else if (phaseName === "reaction") {
      const k = clamp((t - phases.impactEnd) / Math.max(0.1, phases.reactionEnd - phases.impactEnd), 0, 1);

      // Player smoothly retracts into confident pose
      pMood = k > 0.55 ? "proud" : "swing";
      pOffsetX = lerp(98, 22, easeOutCubic(k));
      pTorsoLean = lerp(0.24, -0.05, easeOutCubic(k));
      pUpperTwist = lerp(0.52, 0, easeOutCubic(k));
      handX = lerp(tBaseX - 10, pBaseX + 70, easeOutCubic(k));
      handY = lerp(baseY - 195, baseY - 52, easeOutCubic(k));
      handRot = lerp(0.95, 0.15, k);
      handScale = lerp(style.impactScale, 1.0, k);
      handOpen = false;

      // Target recoils backwards -> wobbles -> stabilizes; cheek bulge fades smoothly to ZERO!
      const backSpike = Math.sin(Math.min(1, k * 2.1) * Math.PI);
      const wobble = Math.sin(k * Math.PI * 5.2) * (1 - k) * 0.28;
      tLeanRot = lerp(0.34, 0.04, easeOutCubic(k)) + wobble * 0.8;
      tHeadBack = backSpike * 0.55;
      tHeadOffX = lerp(38, 0, easeOutCubic(k)) + wobble * 26;
      tHeadOffY = lerp(-14, 0, easeOutCubic(k)) + Math.abs(wobble) * 8;
      tHeadRot = lerp(0.68, wobble * 0.9, easeOutCubic(k));
      cheekDeform = Math.max(0, (1 - k * 2.4) * 0.35);
      cheekRedness = Math.max(0, 0.58 * (1 - k * 1.15));
      hairBounce = Math.sin(k * Math.PI * 6) * (1 - k * 0.65);
      wobbleAngle = wobble;
      eyeMode = style.id === "thunder" && k < 0.35 ? "zap_spiral" : "spiral";
      dizzyStarsAlpha = clamp(Math.sin(k * Math.PI) * 1.3, 0, 1);
      showSpeechBubble = k >= 0.08;

      camZoom = lerp(style.zoomImpact * 0.92, 1.05, easeOutCubic(k));
      focusX = lerp(tBaseX - 60, this.stageW * 0.5, easeOutCubic(k));
      focusY = lerp(baseY - 130, this.stageH * 0.48, easeOutCubic(k));
    } else if (phaseName === "victory") {
      const k = clamp((t - phases.reactionEnd) / Math.max(0.1, style.durationSec - phases.reactionEnd), 0, 1);
      pMood = "proud";
      pOffsetX = lerp(22, 26, k);
      pTorsoLean = -0.06;
      pHeadRot = -0.04;
      handX = pBaseX + 78;
      handY = baseY - 122 - Math.sin(this.idleClock * 6) * 4;
      handRot = -0.25;
      handOpen = true;

      // Target stays permanently intact (cheekDeform === 0), comical defeated droop
      cheekDeform = 0;
      cheekRedness = 0.14;
      tLeanRot = 0.06;
      tHeadRot = -0.14;
      hairBounce = 0.25;
      eyeMode = "defeated";
      dizzyStarsAlpha = 0.45;
      showSpeechBubble = true;
      resultStampAlpha = easeOutBack(Math.min(1, k * 2.5));
      camZoom = lerp(1.05, 1.0, k);
    }

    // Articulate shoulder -> elbow -> wrist -> palm cleanly from hand target
    const shoulderWorldX = pBaseX + pOffsetX + Math.sin(pTorsoLean) * 65 + 26 * Math.cos(pUpperTwist);
    const shoulderWorldY = baseY + pOffsetY - 68 * pSquashY;
    const midX = (shoulderWorldX + handX) * 0.5;
    const midY = (shoulderWorldY + handY) * 0.5;
    const elbowDrop = phaseName === "windup" ? 42 : phaseName === "approach" ? 28 : 26;
    const elbowWorldX = midX - (handY - shoulderWorldY) * 0.16;
    const elbowWorldY = midY + elbowDrop;

    const wristWorldX = handX - Math.cos(handRot) * 14 * handScale;
    const wristWorldY = handY - Math.sin(handRot) * 14 * handScale;

    const targetCheek = {
      x: tBaseX + tOffsetX + tHeadOffX - 36,
      y: baseY + tOffsetY - 148 + tHeadOffY,
    };

    return {
      mode: this.mode,
      phaseName,
      targetId: this.targetId,
      elapsed: t,
      durationSec: style.durationSec,
      progress: clamp(t / style.durationSec, 0, 1),
      inHitStop: this.hitStopTimer > 0,
      style,
      reasonText: this.reasonText,
      timing: this.lastTimingResult,
      score: {
        totalScore: this.totalScore,
        slapCount: this.slapCount,
        perfectCount: this.perfectCount,
        streak: this.streak,
      },
      camera: {
        zoom: this.reducedMotion ? 1.0 : camZoom,
        focusX,
        focusY,
        shakeX: this.reducedMotion ? 0 : shakeX,
        shakeY: this.reducedMotion ? 0 : shakeY,
        shakeRot: this.reducedMotion ? 0 : shakeRot,
      },
      player: {
        x: pBaseX + pOffsetX,
        y: baseY + pOffsetY,
        torsoLean: pTorsoLean,
        upperTwist: pUpperTwist,
        headRot: pHeadRot,
        squashX: pSquashX,
        squashY: pSquashY,
        mood: pMood,
      },
      handWorld: {
        shoulderX: shoulderWorldX,
        shoulderY: shoulderWorldY,
        elbowX: elbowWorldX,
        elbowY: elbowWorldY,
        wristX: wristWorldX,
        wristY: wristWorldY,
        palmX: handX,
        palmY: handY,
        palmRot: handRot,
        palmScale: handScale,
        palmOpen: handOpen,
        motionGlow,
        elbowHint: pElbowBend,
      },
      targetCheek,
      target: {
        x: tBaseX + tOffsetX,
        y: baseY + tOffsetY,
        leanRot: tLeanRot,
        headOffsetX: tHeadOffX,
        headOffsetY: tHeadOffY,
        headRot: tHeadRot,
        headBack: tHeadBack,
        squashX: tSquashX,
        squashY: tSquashY,
        cheekDeform,
        cheekRedness,
        hairBounce,
        eyeMode,
        dizzyStarsAlpha,
        wobbleAngle,
        showSpeechBubble,
        speechText: phaseName === "prep" || phaseName === "windup" ? null : style.reactionLine,
      },
      fx: {
        flashAlpha: this.reducedMotion ? flashAlpha * 0.25 : flashAlpha,
        impactBurstScale,
        impactWord: phaseName === "hitstop" || phaseName === "impact" ? style.impactWord : "",
        victoryStamp: phaseName === "victory" ? style.victoryStamp : "",
        resultStampAlpha,
        speedLinesAlpha: this.reducedMotion ? 0 : speedLinesAlpha,
        slowMoRipple,
        trailPoints: this.trailPoints,
        particles: this.particles,
      },
    };
  }
}
