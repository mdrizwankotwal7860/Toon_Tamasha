/**
 * TOON TAMASHA - Reusable Modular 2D Puppet & Stage Renderer
 * Renders separated puppet layers (legs, back arm, torso, neck, head+face,
 * facial expressions, front arm, props, stage FX) on HTML5 Canvas so the exact
 * same personalized cartoon character performs across Home, Dance, Sing, and Punch
 * AND supports native Canvas.captureStream() + MediaRecorder video export.
 */

import { AVATAR_STATES, MOUTH_SHAPES } from "./avatar-state.js";
import {
  drawArmLayer,
  drawCapeLayer,
  drawLegLayer,
  drawOpenFaceAccessoryLayer,
  drawTorsoLayer,
} from "./costume-layers.js";
import { resolveActiveCostume } from "./costume-manager.js";
import { applyCricketPose } from "./shot-engine.js";
import { applyHeroPose, drawHeroEffects, drawHeroStageBackground } from "./superhero-animations.js";

const INK = "#140928";

export class AvatarController {
  constructor({ canvas, stateManager, profile = null, stagePlugin = null }) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.stateManager = stateManager;
    this.profile = profile;
    this.stagePlugin = stagePlugin;
    this.audioController = null;

    // Logical stage coordinate system remains consistent across all pages/DPRs
    this.logicalWidth = Number(canvas.getAttribute("width")) || 720;
    this.logicalHeight = Number(canvas.getAttribute("height")) || 540;
    this.renderScaleX = 1;
    this.renderScaleY = 1;

    this.faceImg = null;
    this.faceLoaded = false;
    this._maskedFaceCanvas = null;
    this._maskedSignature = "";

    this._rafId = null;
    this._lastTs = performance.now();
    this._timeSec = 0;
    this._confetti = this._createParticles(34);
    this._notes = [];
    this._stars = [];
    this._captionText = "";
    this._lyricText = "";
    this._punchGloveAnim = { active: false, progress: 0, side: 1 };

    this._configureHighDpiCanvas();
    window.addEventListener("resize", () => this._configureHighDpiCanvas());

    if (profile && profile.cartoonDataUrl) {
      this.loadCartoonFace(profile.cartoonDataUrl);
    }
  }

  _configureHighDpiCanvas() {
    // Avoid resizing canvas dimensions while MediaRecorder captureStream is active
    if (this.stateManager?.snapshot?.recording) return;
    const dpr = Math.min(2.5, Math.max(2.0, window.devicePixelRatio || 1));
    const targetW = Math.round(this.logicalWidth * dpr);
    const targetH = Math.round(this.logicalHeight * dpr);
    if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
      this.canvas.width = targetW;
      this.canvas.height = targetH;
    }
    this.renderScaleX = this.canvas.width / this.logicalWidth;
    this.renderScaleY = this.canvas.height / this.logicalHeight;

    console.info("[ToonTamasha Pipeline] Canvas Configuration:", {
      internalResolution: `${this.canvas.width}x${this.canvas.height}`,
      displayedResolution: `${this.canvas.clientWidth || this.logicalWidth}x${this.canvas.clientHeight || this.logicalHeight}`,
      logicalUnits: `${this.logicalWidth}x${this.logicalHeight}`,
      devicePixelRatio: window.devicePixelRatio || 1,
    });
  }

  _createParticles(count) {
    const colors = ["#facc15", "#22d3ee", "#f97316", "#ec4899", "#a855f7", "#4ade80"];
    return Array.from({ length: count }, (_, i) => ({
      x: ((i * 73) % 100) / 100,
      y: ((i * 41) % 100) / 100,
      speed: 0.08 + (i % 5) * 0.035,
      size: 5 + (i % 4) * 3,
      color: colors[i % colors.length],
      phase: i * 0.7,
    }));
  }

  setProfile(profile) {
    this.profile = profile;
    this._maskedSignature = "";
    if (profile && profile.cartoonDataUrl) {
      if (this.faceImg && this.faceImg.src === profile.cartoonDataUrl && this.faceLoaded) {
        this._rebuildMaskedFaceSprite();
      } else {
        this.loadCartoonFace(profile.cartoonDataUrl);
      }
    } else {
      this.faceImg = null;
      this.faceLoaded = false;
      this._maskedFaceCanvas = null;
    }
  }

  loadCartoonFace(dataUrl) {
    if (!dataUrl) {
      this.faceImg = null;
      this.faceLoaded = false;
      this._maskedFaceCanvas = null;
      return;
    }
    const img = new Image();
    img.onload = () => {
      this.faceImg = img;
      this.faceLoaded = true;
      this._maskedSignature = "";
      this._rebuildMaskedFaceSprite();
    };
    img.src = dataUrl;
  }

  /**
   * Pre-renders the cartoon face onto a high-resolution RGBA sprite with smooth,
   * feathered transparent oval edges so animation never suffers jagged clipping.
   */
  _rebuildMaskedFaceSprite() {
    if (!this.faceLoaded || !this.faceImg) return;
    const faceT = this.profile?.faceTransform || { offsetX: 0, offsetY: 0, scale: 1, rotation: 0 };
    const sig = `${this.faceImg.src.slice(0, 64)}|${faceT.offsetX}|${faceT.offsetY}|${faceT.scale}|${faceT.rotation}`;
    if (sig === this._maskedSignature && this._maskedFaceCanvas) return;
    this._maskedSignature = sig;

    const headRadiusX = 64;
    const headRadiusY = 74;
    const spriteScale = 4; // 512x592 high-res offscreen sprite matching Retina quality
    const sw = Math.round(headRadiusX * 2 * spriteScale);
    const sh = Math.round(headRadiusY * 2 * spriteScale);

    if (!this._maskedFaceCanvas) {
      this._maskedFaceCanvas = document.createElement("canvas");
    }
    this._maskedFaceCanvas.width = sw;
    this._maskedFaceCanvas.height = sh;
    const mctx = this._maskedFaceCanvas.getContext("2d");
    mctx.clearRect(0, 0, sw, sh);
    mctx.imageSmoothingEnabled = true;
    mctx.imageSmoothingQuality = "high";

    const imgW = this.faceImg.naturalWidth || this.faceImg.width;
    const imgH = this.faceImg.naturalHeight || this.faceImg.height;
    const userScale = Number(faceT.scale || 1);
    // Use proportional CONTAIN fitting so full hair, forehead, ears, cheeks, and chin stay inside the oval!
    const fitScale = Math.min(sw / imgW, sh / imgH);
    const drawW = imgW * fitScale * userScale;
    const drawH = imgH * fitScale * userScale;

    mctx.save();
    mctx.translate(
      sw / 2 + Number(faceT.offsetX || 0) * spriteScale,
      sh / 2 + Number(faceT.offsetY || 0) * spriteScale
    );
    mctx.rotate(((Number(faceT.rotation || 0)) * Math.PI) / 180);
    mctx.drawImage(this.faceImg, -drawW / 2, -drawH / 2, drawW, drawH);
    mctx.restore();

    // Smooth outer-rim radial-oval alpha blend (keeps 95% of head/hair/chin solid & sharp)
    mctx.save();
    mctx.globalCompositeOperation = "destination-in";
    mctx.translate(sw / 2, sh / 2);
    mctx.scale(1, sh / sw);
    const r = sw / 2;
    const alphaGrad = mctx.createRadialGradient(0, 0, r * 0.94, 0, 0, r * 1.0);
    alphaGrad.addColorStop(0, "rgba(0,0,0,1)");
    alphaGrad.addColorStop(0.65, "rgba(0,0,0,0.94)");
    alphaGrad.addColorStop(1, "rgba(0,0,0,0)");
    mctx.fillStyle = alphaGrad;
    mctx.beginPath();
    mctx.arc(0, 0, r, 0, Math.PI * 2);
    mctx.fill();
    mctx.restore();

    console.info("[ToonTamasha Pipeline] Final Avatar Sprite Dimensions:", {
      sourceCartoonDimensions: `${imgW}x${imgH}`,
      featheredSpriteDimensions: `${sw}x${sh}`,
    });
  }

  setCaption(text) {
    this._captionText = text || "";
  }

  setLyric(text) {
    this._lyricText = text || "";
  }

  setAudioController(audioController) {
    this.audioController = audioController;
  }

  triggerIncomingGlove(side = 1) {
    this._punchGloveAnim = { active: true, progress: 0, side };
  }

  start() {
    if (this._rafId) return;
    this._lastTs = performance.now();
    const tick = (now) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - this._lastTs) / 1000));
      this._lastTs = now;
      this._timeSec += dt;
      this._stepEffects(dt);
      this.render();
      this._rafId = requestAnimationFrame(tick);
    };
    this._rafId = requestAnimationFrame(tick);
  }

  stop() {
    if (this._rafId) {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
  }

  _stepEffects(dt) {
    const snap = this.stateManager.snapshot;
    if (snap.currentState === AVATAR_STATES.SINGING && snap.mouthLevel > 0.14 && Math.random() < dt * 4.5) {
      this._notes.push({
        x: 0.5 + (Math.random() - 0.5) * 0.18,
        y: 0.36,
        vx: (Math.random() - 0.5) * 0.08,
        vy: -0.14 - Math.random() * 0.06,
        life: 1.0,
        glyph: Math.random() > 0.5 ? "♪" : "♫",
        color: Math.random() > 0.5 ? "#facc15" : "#22d3ee",
      });
    }
    this._notes = this._notes
      .map((n) => ({
        ...n,
        x: n.x + n.vx * dt,
        y: n.y + n.vy * dt,
        life: n.life - dt * 0.65,
      }))
      .filter((n) => n.life > 0);

    if (this._punchGloveAnim.active) {
      this._punchGloveAnim.progress += dt * 4.2;
      if (this._punchGloveAnim.progress >= 1.0) {
        this._punchGloveAnim.active = false;
      }
    }

    if (snap.applauseTimer > 0) {
      this.stateManager.updateTransient({
        applauseTimer: Math.max(0, snap.applauseTimer - dt),
      });
    }
  }

  /**
   * Computes articulated joint pose for the current AvatarState and activity.
   */
  _computePose() {
    const snap = this.stateManager.snapshot;
    const t = this._timeSec;

    // Default neutral IDLE pose
    const pose = {
      hipX: 0,
      hipY: Math.sin(t * 2.6) * 4,
      torsoTilt: Math.sin(t * 1.3) * 0.03,
      scaleX: 1 + Math.sin(t * 2.6) * 0.015,
      scaleY: 1 - Math.sin(t * 2.6) * 0.015,
      headX: 0,
      headY: Math.sin(t * 2.6 - 0.4) * 3,
      headRot: Math.sin(t * 1.5) * 0.04,
      lShoulder: 0.32 + Math.sin(t * 2.1) * 0.06,
      lElbow: 0.42,
      rShoulder: -0.32 - Math.sin(t * 2.1) * 0.06,
      rElbow: -0.42,
      lHip: 0.12,
      lKnee: 0.05,
      rHip: -0.12,
      rKnee: -0.05,
      bodyRotate: 0,
    };

    if (snap.currentState === AVATAR_STATES.DANCING) {
      const style = snap.danceStyle || "bollywood";
      const dt = snap.danceTime || t;
      const beat = dt * 6.8;

      if (style === "bollywood") {
        const b = dt * (128 / 60) * Math.PI;
        pose.hipX = Math.sin(b) * 18;
        pose.hipY = Math.abs(Math.sin(b)) * -18;
        pose.torsoTilt = Math.sin(b) * 0.16;
        pose.headX = Math.sin(b + 0.6) * 10;
        pose.headRot = Math.sin(b * 2) * 0.14;
        pose.lShoulder = -2.2 + Math.sin(b) * 0.55;
        pose.lElbow = -0.9 + Math.cos(b * 2) * 0.35;
        pose.rShoulder = 0.8 + Math.cos(b) * 0.6;
        pose.rElbow = 1.1;
        pose.lHip = 0.25 + Math.max(0, Math.sin(b)) * 0.35;
        pose.lKnee = Math.max(0, Math.sin(b)) * 0.55;
        pose.rHip = -0.25 - Math.max(0, -Math.sin(b)) * 0.35;
        pose.rKnee = -Math.max(0, -Math.sin(b)) * 0.55;
      } else if (style === "bhangra") {
        const b = dt * (136 / 60) * Math.PI;
        pose.hipY = -Math.abs(Math.sin(b)) * 28;
        pose.torsoTilt = Math.sin(b * 0.5) * 0.12;
        pose.headY = Math.sin(b * 2) * 8;
        pose.headRot = Math.sin(b) * 0.12;
        pose.lShoulder = -2.45 + Math.sin(b * 2) * 0.35;
        pose.lElbow = -0.75;
        pose.rShoulder = 2.45 - Math.sin(b * 2) * 0.35;
        pose.rElbow = 0.75;
        const kickL = Math.max(0, Math.sin(b));
        const kickR = Math.max(0, -Math.sin(b));
        pose.lHip = 0.2 + kickL * 0.75;
        pose.lKnee = kickL * 1.1;
        pose.rHip = -0.2 - kickR * 0.75;
        pose.rKnee = -kickR * 1.1;
      } else if (style === "robot") {
        const step = Math.floor(dt * 4);
        const q = (val) => Math.round(val * 3) / 3;
        pose.hipX = q(Math.sin(step * 1.3)) * 12;
        pose.hipY = (step % 2 === 0 ? -6 : 2);
        pose.torsoTilt = q(Math.sin(step * 0.9)) * 0.14;
        pose.headRot = q(Math.cos(step * 1.7)) * 0.28;
        pose.lShoulder = q(Math.sin(step * 1.1)) * 1.5 - 0.8;
        pose.lElbow = step % 2 === 0 ? -1.45 : -0.35;
        pose.rShoulder = q(Math.cos(step * 1.1)) * 1.5 + 0.8;
        pose.rElbow = step % 2 === 1 ? 1.45 : 0.35;
        pose.lHip = step % 4 === 0 ? 0.38 : 0.12;
        pose.lKnee = step % 4 === 0 ? 0.45 : 0.05;
        pose.rHip = step % 4 === 2 ? -0.38 : -0.12;
        pose.rKnee = step % 4 === 2 ? -0.45 : -0.05;
      } else if (style === "disco") {
        const b = dt * (122 / 60) * Math.PI;
        const alt = Math.sin(b);
        pose.hipX = alt * 22;
        pose.hipY = -Math.abs(Math.cos(b)) * 14;
        pose.torsoTilt = -alt * 0.2;
        pose.headRot = alt * 0.14;
        pose.lShoulder = alt > 0 ? -2.65 : 0.65;
        pose.lElbow = alt > 0 ? -0.2 : 0.9;
        pose.rShoulder = alt <= 0 ? 2.65 : -0.65;
        pose.rElbow = alt <= 0 ? 0.2 : -0.9;
        pose.lHip = 0.25 + alt * 0.25;
        pose.rHip = -0.25 + alt * 0.25;
        pose.lKnee = Math.max(0, alt) * 0.4;
        pose.rKnee = -Math.max(0, -alt) * 0.4;
      } else if (style === "funny") {
        pose.hipX = Math.sin(beat * 0.9) * 26;
        pose.hipY = -Math.abs(Math.sin(beat * 1.6)) * 22;
        pose.scaleX = 1 + Math.sin(beat * 1.6) * 0.14;
        pose.scaleY = 1 - Math.sin(beat * 1.6) * 0.12;
        pose.torsoTilt = Math.sin(beat * 0.8) * 0.28;
        pose.headRot = Math.cos(beat * 1.7) * 0.32;
        pose.lShoulder = -1.3 + Math.sin(beat * 2.1) * 1.4;
        pose.lElbow = Math.cos(beat * 2.5) * 1.2;
        pose.rShoulder = 1.3 + Math.cos(beat * 2.1) * 1.4;
        pose.rElbow = Math.sin(beat * 2.5) * 1.2;
        pose.lHip = 0.35 + Math.sin(beat * 1.4) * 0.45;
        pose.lKnee = Math.abs(Math.cos(beat * 1.4)) * 0.8;
        pose.rHip = -0.35 + Math.cos(beat * 1.4) * 0.45;
        pose.rKnee = -Math.abs(Math.sin(beat * 1.4)) * 0.8;
      } else {
        // slowmotion dramatic wave
        const s = dt * 1.6;
        pose.hipX = Math.sin(s) * 16;
        pose.hipY = Math.sin(s * 2) * -10;
        pose.torsoTilt = Math.sin(s) * 0.22;
        pose.headRot = -Math.sin(s) * 0.18;
        pose.lShoulder = -1.1 + Math.sin(s * 1.5) * 0.9;
        pose.lElbow = -0.5 + Math.cos(s) * 0.4;
        pose.rShoulder = 1.1 - Math.sin(s * 1.5) * 0.9;
        pose.rElbow = 0.5 - Math.cos(s) * 0.4;
        pose.lHip = 0.22 + Math.sin(s) * 0.22;
        pose.rHip = -0.22 - Math.sin(s) * 0.22;
      }
    } else if (snap.currentState === AVATAR_STATES.SINGING) {
      const style = snap.singPerformanceStyle || "bollywood_comedy";
      const vocalLv = snap.mouthLevel || 0;
      const beatLv = this.audioController?.getAudioIntensity?.() ?? vocalLv;
      const boost = 0.85 + Math.max(beatLv, vocalLv) * 0.9;

      if (style === "funny_rap") {
        const beat = t * 7.8;
        pose.hipY = Math.abs(Math.sin(beat)) * -7 * boost;
        pose.torsoTilt = Math.sin(beat * 0.5) * 0.08;
        pose.headRot = Math.sin(beat) * 0.09;
        pose.headY = Math.sin(beat * 2) * 3;
        pose.rShoulder = -0.72;
        pose.rElbow = -1.58 + Math.sin(beat) * 0.1;
        pose.lShoulder = 0.85 + Math.sin(beat) * 0.55;
        pose.lElbow = 0.75 + Math.cos(beat * 2) * 0.35;
      } else if (style === "sad_comedy") {
        const sob = t * 3.2;
        pose.hipY = Math.sin(sob * 2) * 4;
        pose.torsoTilt = Math.sin(sob) * 0.07;
        pose.headRot = Math.sin(sob) * 0.11;
        pose.headY = 4 + Math.abs(Math.sin(sob * 2)) * 3;
        pose.rShoulder = -0.62;
        pose.rElbow = -1.62 + Math.sin(sob) * 0.05;
        pose.lShoulder = 0.38;
        pose.lElbow = 0.95 + Math.sin(sob * 2) * 0.15;
      } else if (style === "romantic_comedy") {
        const sway = t * 2.8;
        pose.hipY = Math.sin(sway * 2) * 5;
        pose.torsoTilt = Math.sin(sway) * 0.09;
        pose.headRot = Math.sin(sway + 0.5) * 0.12;
        pose.rShoulder = -0.65;
        pose.rElbow = -1.65 + Math.sin(sway) * 0.06;
        pose.lShoulder = 0.55 + Math.sin(sway) * 0.32;
        pose.lElbow = 0.55;
      } else {
        // bollywood_comedy | desi_celebration | kannada_hindi_mix
        const groove = t * (style === "desi_celebration" ? 5.6 : 4.2);
        pose.hipY = Math.sin(groove) * 6 * boost;
        pose.torsoTilt = Math.sin(groove * 0.5) * 0.08 * boost;
        pose.headRot = Math.sin(groove * 0.7) * 0.09 * boost;
        pose.rShoulder = -0.65;
        pose.rElbow = -1.65 + Math.sin(groove) * 0.08;
        pose.lShoulder = 0.6 + Math.sin(groove) * 0.42 * boost;
        pose.lElbow = 0.65 + Math.cos(groove) * 0.32;
      }
      pose.lHip = 0.14;
      pose.rHip = -0.14;
    } else if (snap.currentState === AVATAR_STATES.PUNCHING) {
      const p = Math.min(1, snap.punchTimer / Math.max(0.1, snap.punchDuration));
      const env = Math.sin(p * Math.PI);
      const dir = snap.punchDirection || 1;
      const move = snap.punchReaction || "jab";

      if (move === "knockdown") {
        if (p < 0.55) {
          // Fall backward onto soft mat
          const fall = Math.min(1, p / 0.35);
          pose.hipY = fall * 68;
          pose.hipX = dir * fall * 32;
          pose.bodyRotate = dir * fall * 1.38;
          pose.scaleX = 1 + (p > 0.3 && p < 0.5 ? 0.24 : 0);
          pose.scaleY = 1 - (p > 0.3 && p < 0.5 ? 0.22 : 0);
          pose.lShoulder = -1.8;
          pose.rShoulder = 1.9;
        } else {
          // Springy bounce getting back up!
          const rise = (p - 0.55) / 0.45;
          const ease = 1 - Math.pow(1 - rise, 2);
          pose.hipY = (1 - ease) * 68 - Math.sin(rise * Math.PI) * 26;
          pose.hipX = dir * (1 - ease) * 32;
          pose.bodyRotate = dir * (1 - ease) * 1.38;
        }
      } else if (move === "uppercut") {
        pose.hipY = -env * 52;
        pose.scaleX = 1 - env * 0.16;
        pose.scaleY = 1 + env * 0.2;
        pose.headY = -env * 16;
        pose.headRot = -dir * env * 0.42;
        pose.lShoulder = -2.2 * env;
        pose.rShoulder = 2.2 * env;
      } else {
        // Jab / Hook wobble with squash & stretch
        const wobble = Math.sin(p * Math.PI * 5) * (1 - p);
        pose.hipX = dir * env * 28 + wobble * 12;
        pose.hipY = env * 10;
        pose.torsoTilt = dir * env * 0.35;
        pose.scaleX = 1 + env * 0.18;
        pose.scaleY = 1 - env * 0.16;
        pose.headX = dir * env * 20;
        pose.headRot = dir * env * 0.45 + wobble * 0.25;
        pose.lShoulder = -1.1 * env;
        pose.rShoulder = 1.1 * env;
      }
    } else if (snap.currentState === AVATAR_STATES.DIZZY) {
      pose.hipX = Math.sin(t * 4.5) * 14;
      pose.torsoTilt = Math.sin(t * 4.5) * 0.18;
      pose.headRot = Math.sin(t * 7) * 0.24;
      pose.lShoulder = 0.8 + Math.sin(t * 5) * 0.3;
      pose.rShoulder = -0.8 + Math.cos(t * 5) * 0.3;
    } else if (snap.currentState === AVATAR_STATES.LAUGHING) {
      pose.hipY = -Math.abs(Math.sin(t * 14)) * 14;
      pose.headY = Math.sin(t * 14) * 6;
      pose.torsoTilt = Math.sin(t * 7) * 0.08;
      pose.lShoulder = -0.5 + Math.sin(t * 12) * 0.3;
      pose.rShoulder = 0.5 - Math.sin(t * 12) * 0.3;
    } else if (snap.currentState === AVATAR_STATES.SURPRISED) {
      pose.hipY = -18 + Math.sin(t * 20) * 3;
      pose.scaleX = 0.92;
      pose.scaleY = 1.09;
      pose.lShoulder = -2.1;
      pose.rShoulder = 2.1;
    } else if (snap.currentState === AVATAR_STATES.CELEBRATING) {
      pose.hipY = -Math.abs(Math.sin(t * 8.5)) * 28;
      pose.torsoTilt = Math.sin(t * 4.2) * 0.1;
      pose.lShoulder = -2.5 + Math.sin(t * 10) * 0.25;
      pose.rShoulder = 2.5 - Math.sin(t * 10) * 0.25;
      pose.lHip = 0.25;
      pose.rHip = -0.25;
    }

    if (snap.activity === "punch" && snap.currentState === AVATAR_STATES.IDLE) {
      // Ready boxing guard stance!
      pose.hipY = Math.sin(t * 6.5) * 5;
      pose.lShoulder = -0.85;
      pose.lElbow = -1.45;
      pose.rShoulder = 0.85;
      pose.rElbow = 1.45;
      pose.lHip = 0.22;
      pose.rHip = -0.22;
    }

    if (snap.currentState === AVATAR_STATES.BATTING || snap.currentState === AVATAR_STATES.RUNNING || (snap.activity === "cricket" && snap.currentState === AVATAR_STATES.IDLE)) {
      applyCricketPose(pose, snap, t);
    }

    if (snap.currentState === AVATAR_STATES.HERO_ACTION) {
      applyHeroPose(pose, snap, t);
    }

    return pose;
  }

  setStagePlugin(plugin) {
    this.stagePlugin = plugin;
  }

  render() {
    const ctx = this.ctx;
    const w = this.logicalWidth;
    const h = this.logicalHeight;
    const snap = this.stateManager.snapshot;

    ctx.save();
    ctx.setTransform(this.renderScaleX, 0, 0, this.renderScaleY, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.clearRect(0, 0, w, h);

    const costume = resolveActiveCostume(this.profile, snap.activity);

    // Layer 1: Distinct Activity Stage Background
    if (this.stagePlugin && typeof this.stagePlugin.drawBackground === "function") {
      this.stagePlugin.drawBackground(ctx, w, h, this._timeSec, snap, costume);
    } else {
      this._drawStageBackground(ctx, w, h, snap, costume);
    }

    const pose = this._computePose();
    const isBoxing = snap.activity === "punch";
    const isSinging = snap.activity === "sing";
    const isCricket = snap.activity === "cricket";

    const anchor = this.stagePlugin?.getPuppetAnchor?.(w, h, snap) || {
      x: w * 0.5,
      hipY: h * 0.59,
      groundY: h * 0.84,
      scale: 1.0,
    };

    const centerX = anchor.x + pose.hipX;
    const groundY = anchor.groundY;
    const hipBaseY = anchor.hipY + pose.hipY;

    // Layer 2: Ground Shadow
    const jumpFactor = Math.max(0.4, 1 - Math.abs(pose.hipY) / 110);
    ctx.save();
    ctx.fillStyle = "rgba(10, 4, 24, 0.45)";
    ctx.beginPath();
    ctx.ellipse(centerX, groundY, 72 * anchor.scale * jumpFactor, 16 * anchor.scale * jumpFactor, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Puppet Root Transform
    ctx.save();
    ctx.translate(centerX, hipBaseY);
    ctx.rotate(pose.bodyRotate);
    ctx.scale(pose.scaleX * anchor.scale, pose.scaleY * anchor.scale);

    // Layer 2B: Flowing Superhero Cape Layer (behind legs & torso!)
    drawCapeLayer(ctx, costume, pose, this._timeSec, snap);

    // Layer 3: Articulated Left & Right Legs / Boots / Cricket Pads
    drawLegLayer(ctx, -26, 20, pose.lHip, pose.lKnee, costume, -1);
    drawLegLayer(ctx, 26, 20, pose.rHip, pose.rKnee, costume, 1);

    // Torso Pivot
    ctx.save();
    ctx.rotate(pose.torsoTilt);

    // Layer 4: Back Arm (Left Arm)
    drawArmLayer(
      ctx,
      -46,
      -68,
      pose.lShoulder,
      pose.lElbow,
      costume,
      { isBoxing, hasMic: false, hasBat: false, side: -1 }
    );

    // Layer 5: Torso / Full-Body Costume Armour & Emblem
    drawTorsoLayer(ctx, costume);

    // Layer 6: Neck Layer (joins costume collar to head anchor)
    this._drawNeck(ctx, costume);

    // Layer 7 & 8: Head Anchor + Uploaded Cartoon Face + Expression Overlays + Open-Face Accessories
    this._drawHeadAndFace(ctx, pose, costume, costume.accessory, snap);

    // Layer 9: Front Arm (Right Arm — holds Mic in Sing mode, Glove in Punch mode, Bat in Cricket!)
    drawArmLayer(
      ctx,
      46,
      -68,
      pose.rShoulder,
      pose.rElbow,
      costume,
      { isBoxing, hasMic: isSinging, hasBat: isCricket, side: 1 }
    );

    ctx.restore(); // torsoTilt
    ctx.restore(); // puppet root

    // Layer 10: Foreground Stage Props, Hero Effects, Cricket Ball & Fireworks, Captions & Lyrics
    if (snap.activity === "superhero") {
      drawHeroEffects(ctx, w, h, snap, costume, centerX, hipBaseY, this._timeSec);
    }
    if (this.stagePlugin && typeof this.stagePlugin.drawForeground === "function") {
      this.stagePlugin.drawForeground(ctx, w, h, this._timeSec, snap, centerX, hipBaseY);
    }
    this._drawForegroundFX(ctx, w, h, snap, centerX, hipBaseY);

    ctx.restore(); // logical DPR transform
  }

  _drawStageBackground(ctx, w, h, snap, costume) {
    const t = this._timeSec;
    const act = snap.activity;

    if (act === "superhero") {
      drawHeroStageBackground(ctx, w, h, t, snap, costume);
      return;
    }

    if (act === "dance") {
      const themes = {
        bollywood: ["#3b0764", "#be185d", "#f97316"],
        bhangra: ["#7c2d12", "#d97706", "#eab308"],
        robot: ["#090d29", "#1d4ed8", "#06b6d4"],
        disco: ["#1e1b4b", "#7e22ce", "#0ea5e9"],
        funny: ["#31105c", "#db2777", "#facc15"],
        slowmotion: ["#0f172a", "#312e81", "#6366f1"],
      };
      const cols = themes[snap.danceStyle] || themes.bollywood;
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, cols[0]);
      bg.addColorStop(0.68, cols[1]);
      bg.addColorStop(1, "#140928");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // Sweeping stage spotlights
      for (let i = 0; i < 3; i++) {
        const angle = Math.sin(t * (1.4 + i * 0.4) + i * 2) * 0.35;
        ctx.save();
        ctx.translate(w * (0.2 + i * 0.3), -10);
        ctx.rotate(angle);
        const beam = ctx.createLinearGradient(0, 0, 0, h);
        beam.addColorStop(0, "rgba(255,255,255,0.28)");
        beam.addColorStop(1, "rgba(255,255,255,0)");
        ctx.fillStyle = beam;
        ctx.beginPath();
        ctx.moveTo(-18, 0);
        ctx.lineTo(18, 0);
        ctx.lineTo(130, h);
        ctx.lineTo(-130, h);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      // Disco floor grid
      ctx.fillStyle = "#190c33";
      ctx.fillRect(0, h * 0.78, w, h * 0.22);
      const colsCount = 8;
      const cellW = w / colsCount;
      for (let c = 0; c < colsCount; c++) {
        const pulse = snap.dancePlaying ? ((Math.floor(t * 4) + c) % 3 === 0 ? 0.55 : 0.18) : 0.16;
        ctx.fillStyle = c % 2 === 0 ? `rgba(34, 211, 238, ${pulse})` : `rgba(250, 204, 21, ${pulse})`;
        ctx.fillRect(c * cellW + 3, h * 0.79, cellW - 6, h * 0.19);
      }

      // Party confetti when dancing
      if (snap.dancePlaying) {
        for (const p of this._confetti) {
          const py = ((p.y + t * p.speed) % 1) * h;
          const px = p.x * w + Math.sin(t * 3 + p.phase) * 14;
          ctx.fillStyle = p.color;
          ctx.fillRect(px, py, p.size, p.size * 0.6);
        }
      }
    } else if (act === "sing") {
      const pStyle = snap.singPerformanceStyle || "bollywood_comedy";
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, "#19073c");
      bg.addColorStop(0.55, pStyle === "sad_comedy" ? "#1e293b" : "#3b0764");
      bg.addColorStop(1, "#0b1120");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // Bright purple, cyan, pink & yellow comedy stage spotlights
      const beamColors = ["rgba(34, 211, 238, 0.24)", "rgba(236, 72, 153, 0.22)", "rgba(250, 204, 21, 0.22)"];
      for (let i = 0; i < 3; i++) {
        const angle = Math.sin(t * (1.2 + i * 0.35) + i * 2) * 0.32;
        ctx.save();
        ctx.translate(w * (0.2 + i * 0.3), -10);
        ctx.rotate(angle);
        ctx.fillStyle = beamColors[i];
        ctx.beginPath();
        ctx.moveTo(-18, 0);
        ctx.lineTo(18, 0);
        ctx.lineTo(145, h);
        ctx.lineTo(-145, h);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      // Theater curtains left & right
      ctx.fillStyle = "#9d174d";
      for (const side of [0, w - 52]) {
        ctx.fillRect(side, 0, 52, h * 0.8);
        ctx.strokeStyle = INK;
        ctx.lineWidth = 3;
        ctx.strokeRect(side, 0, 52, h * 0.8);
      }

      // Neon BAKWAAS MUSIC STUDIO marquee sign
      ctx.save();
      ctx.fillStyle = "rgba(18, 8, 38, 0.88)";
      ctx.strokeStyle = "#22d3ee";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(w * 0.24, 16, w * 0.52, 40, 14);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#fde047";
      ctx.font = "800 16px Trebuchet MS, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("★ BAKWAAS MUSIC STUDIO ★", w * 0.5, 42);
      ctx.restore();

      // Colorful audio-reactive equalizer bars behind stage
      const bars = 20;
      const barW = (w - 140) / bars;
      const level = this.audioController?.getAudioIntensity?.() ?? (snap.mouthLevel || 0);
      for (let i = 0; i < bars; i++) {
        const wave = 0.25 + 0.75 * Math.abs(Math.sin(t * 7 + i * 0.65));
        const bh = 16 + wave * (snap.singPlaying ? 105 * (0.35 + level) : 14);
        const cols = ["rgba(34,211,238,0.42)", "rgba(236,72,153,0.42)", "rgba(250,204,21,0.42)"];
        ctx.fillStyle = cols[i % 3];
        ctx.fillRect(70 + i * barW, h * 0.78 - bh, barW - 5, bh);
      }

      // Live Web Audio Waveform Ribbon
      const wf = this.audioController?.getWaveformSamples?.();
      ctx.save();
      ctx.strokeStyle = snap.singPlaying ? "#22d3ee" : "rgba(34,211,238,0.35)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      const wfLeft = 66;
      const wfWidth = w - 132;
      const wfMidY = h * 0.22;
      if (wf && wf.length > 0) {
        for (let i = 0; i < wf.length; i += 2) {
          const x = wfLeft + (i / (wf.length - 1)) * wfWidth;
          const y = wfMidY + ((wf[i] - 128) / 128) * 34;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
      } else {
        ctx.moveTo(wfLeft, wfMidY);
        ctx.lineTo(wfLeft + wfWidth, wfMidY);
      }
      ctx.stroke();
      ctx.restore();

      // Stage floor
      ctx.fillStyle = "#311b52";
      ctx.fillRect(0, h * 0.78, w, h * 0.22);
      ctx.fillStyle = "#facc15";
      ctx.fillRect(0, h * 0.78, w, 5);

      // Animated Cartoon Audience Silhouettes along front bottom corners
      const cheering = snap.applauseTimer > 0 || snap.currentState === AVATAR_STATES.CELEBRATING;
      const crowdCols = ["#facc15", "#22d3ee", "#ec4899", "#a855f7", "#fb923c"];
      for (let i = 0; i < 16; i++) {
        const ax = (i < 8 ? 38 + i * 24 : w - 38 - (15 - i) * 24);
        const bounce = cheering ? Math.abs(Math.sin(t * 13 + i)) * 12 : Math.sin(t * 3 + i) * 2;
        ctx.fillStyle = crowdCols[i % crowdCols.length];
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(ax, h * 0.89 - bounce, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      // Confetti during singing applause / celebration
      if (cheering || (snap.singPlaying && pStyle === "desi_celebration")) {
        for (const p of this._confetti) {
          const py = ((p.y + t * p.speed) % 1) * h;
          const px = p.x * w + Math.sin(t * 3 + p.phase) * 14;
          ctx.fillStyle = p.color;
          ctx.fillRect(px, py, p.size, p.size * 0.6);
        }
      }
    } else if (act === "punch") {
      // Virtual Boxing Ring Arena
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, "#1e1038");
      bg.addColorStop(0.65, "#4c1d95");
      bg.addColorStop(1, "#0f172a");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // Arena spotlights
      ctx.fillStyle = "rgba(250, 204, 21, 0.14)";
      ctx.beginPath();
      ctx.moveTo(w * 0.5, -20);
      ctx.lineTo(w * 0.12, h * 0.85);
      ctx.lineTo(w * 0.88, h * 0.85);
      ctx.closePath();
      ctx.fill();

      // Ring ropes
      const ropeColors = ["#ef4444", "#ffffff", "#3b82f6"];
      for (let r = 0; r < 3; r++) {
        const ry = h * (0.45 + r * 0.1);
        ctx.strokeStyle = ropeColors[r];
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(0, ry);
        ctx.lineTo(w, ry);
        ctx.stroke();
      }

      // Soft padded cartoon mat
      ctx.fillStyle = "#2563eb";
      ctx.fillRect(0, h * 0.77, w, h * 0.23);
      ctx.fillStyle = "#60a5fa";
      ctx.fillRect(36, h * 0.79, w - 72, h * 0.15);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 4;
      ctx.strokeRect(36, h * 0.79, w - 72, h * 0.15);
    } else {
      // Home Studio Pedestal
      const bg = ctx.createRadialGradient(w * 0.5, h * 0.42, 40, w * 0.5, h * 0.5, w * 0.65);
      bg.addColorStop(0, "#4c1d95");
      bg.addColorStop(0.65, "#23124d");
      bg.addColorStop(1, "#120826");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // Pedestal platform
      ctx.fillStyle = "#311a68";
      ctx.strokeStyle = "#22d3ee";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(w * 0.5, h * 0.85, 130, 26, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  _drawNeck(ctx, palette) {
    ctx.save();
    ctx.fillStyle = palette.skin;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(-16, -104, 32, 30, 10);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  _drawHeadAndFace(ctx, pose, palette, accessory, snap) {
    const faceT = this.profile?.faceTransform || { offsetX: 0, offsetY: 0, scale: 1, rotation: 0 };
    const headRadiusX = 64;
    const headRadiusY = 74;

    ctx.save();
    ctx.translate(pose.headX, -158 + pose.headY);
    ctx.rotate(pose.headRot);

    // Cartoon Ears (behind head)
    for (const dir of [-1, 1]) {
      ctx.fillStyle = palette.skin;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.ellipse(dir * (headRadiusX + 4), 4, 12, 18, dir * 0.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Back-head base fill (shows clean warm studio backdrop if transparent cutout or margins exist)
    const headGrad = ctx.createRadialGradient(0, -10, 12, 0, 0, headRadiusY);
    headGrad.addColorStop(0, "#fdf4ff");
    headGrad.addColorStop(1, palette.skin || "#f7c49e");
    ctx.fillStyle = headGrad;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.ellipse(0, 0, headRadiusX, headRadiusY, 0, 0, Math.PI * 2);
    ctx.fill();

    // Clipped & Feathered Uploaded Cartoon Face Portrait
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(0, 0, headRadiusX - 1, headRadiusY - 1, 0, 0, Math.PI * 2);
    ctx.clip();

    if (this.faceLoaded && this.faceImg) {
      this._rebuildMaskedFaceSprite();
      if (this._maskedFaceCanvas) {
        ctx.drawImage(
          this._maskedFaceCanvas,
          -headRadiusX,
          -headRadiusY,
          headRadiusX * 2,
          headRadiusY * 2
        );
      }
    } else {
      // Friendly placeholder cartoon face until user uploads their photo
      ctx.fillStyle = "#fde047";
      ctx.fillRect(-headRadiusX, -headRadiusY, headRadiusX * 2, headRadiusY * 2);
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.arc(-20, -12, 8, 0, Math.PI * 2);
      ctx.arc(20, -12, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = "800 13px Trebuchet MS, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("UPLOAD FACE", 0, 50);
    }
    ctx.restore();

    // Head comic outline border
    ctx.strokeStyle = INK;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.ellipse(0, 0, headRadiusX, headRadiusY, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Animated Facial Expression & Mouth Overlays (always aligned to head!)
    this._drawExpressionOverlays(ctx, snap, headRadiusX, headRadiusY);

    // Optional Open-Face Head Accessories (Cricket Helmet, Hero Mask/Visor/Cowl, Crown, etc.)
    drawOpenFaceAccessoryLayer(ctx, accessory, headRadiusX, headRadiusY, palette);

    ctx.restore();
  }

  _drawExpressionOverlays(ctx, snap, headRadiusX = 64, headRadiusY = 74) {
    const faceW = headRadiusX * 2; // 128
    const faceH = headRadiusY * 2; // 148
    const rawM = this.profile?.mouthTransform || {};
    const mCfg = {
      enabled: rawM.enabled !== false,
      xPct: Number.isFinite(Number(rawM.xPct)) ? Number(rawM.xPct) : 50,
      yPct: Number.isFinite(Number(rawM.yPct)) ? Number(rawM.yPct) : 74,
      widthPct: Number.isFinite(Number(rawM.widthPct)) ? Number(rawM.widthPct) : 21,
      closedHeightPct: Number.isFinite(Number(rawM.closedHeightPct)) ? Number(rawM.closedHeightPct) : 2.5,
      openHeightPct: Number.isFinite(Number(rawM.openHeightPct)) ? Number(rawM.openHeightPct) : 12,
      rotation: Number.isFinite(Number(rawM.rotation)) ? Number(rawM.rotation) : 0,
      jawIntensity: Number.isFinite(Number(rawM.jawIntensity)) ? Number(rawM.jawIntensity) : 1.0,
    };
    const t = this._timeSec;

    // Subtle singing micro-expressions (teardrops in sad mode + periodic comic blink/brow lift without obscuring uploaded face)
    if (snap.currentState === AVATAR_STATES.SINGING) {
      const vocalLv = Math.max(0, Math.min(1, snap.mouthLevel || 0));
      const blinkCycle = t % 3.6;
      if (blinkCycle > 3.47) {
        ctx.save();
        ctx.strokeStyle = "rgba(18, 8, 38, 0.72)";
        ctx.lineWidth = 2.6;
        ctx.lineCap = "round";
        for (const side of [-1, 1]) {
          ctx.beginPath();
          ctx.moveTo(side * 24 - 8, -14);
          ctx.quadraticCurveTo(side * 24, -10, side * 24 + 8, -14);
          ctx.stroke();
        }
        ctx.restore();
      }
      // Expressive comic eyebrow accents lifting slightly when singing hits peak emphasis
      if (vocalLv > 0.25) {
        const lift = -34 - vocalLv * 5;
        ctx.save();
        ctx.strokeStyle = "rgba(250, 204, 21, 0.85)";
        ctx.lineWidth = 2.4;
        ctx.lineCap = "round";
        for (const side of [-1, 1]) {
          ctx.beginPath();
          ctx.moveTo(side * 22 - 7, lift + 2);
          ctx.quadraticCurveTo(side * 22, lift - 4, side * 22 + 7, lift + 2);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    if (snap.currentState === AVATAR_STATES.SINGING && snap.singPerformanceStyle === "sad_comedy") {
      ctx.save();
      ctx.fillStyle = "rgba(56, 189, 248, 0.85)";
      const dropY = ((t * 28) % 16);
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.ellipse(side * 24, -2 + dropY, 3, 5, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Constrained Normalized Mouth Overlay (strictly within mouth region — NEVER covers nose/eyes/cheeks!)
    const showDynamicMouth =
      mCfg.enabled &&
      (snap.currentState === AVATAR_STATES.SINGING ||
        snap.currentState === AVATAR_STATES.LAUGHING ||
        snap.currentState === AVATAR_STATES.SURPRISED ||
        snap.currentState === AVATAR_STATES.DIZZY ||
        snap.currentState === AVATAR_STATES.PUNCHING ||
        snap.mouthPreviewActive);

    if (showDynamicMouth) {
      // Map normalized percentages directly to face bounds
      const mx = ((mCfg.xPct - 50) / 100) * faceW;
      const my = ((mCfg.yPct - 50) / 100) * faceH;
      const rx = Math.max(8, Math.min(faceW * 0.14, (mCfg.widthPct / 100) * faceW * 0.5));
      const closedRy = Math.max(1.2, Math.min(faceH * 0.03, (mCfg.closedHeightPct / 100) * faceH * 0.5));
      // Strict upper bound: max open height <= 15% of face height (radius <= 7.5% of faceH = 11.1px)
      const maxOpenRy = Math.max(4, Math.min(faceH * 0.075, ((mCfg.openHeightPct / 100) * faceH * 0.5) * mCfg.jawIntensity));

      ctx.save();
      ctx.translate(mx, my);
      ctx.rotate((mCfg.rotation * Math.PI) / 180);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.4;
      ctx.lineCap = "round";

      if (snap.currentState === AVATAR_STATES.DIZZY || snap.currentState === AVATAR_STATES.PUNCHING) {
        const wobbleRy = Math.min(maxOpenRy, 4.5 + Math.abs(Math.sin(t * 22)) * 3.5);
        ctx.fillStyle = "#7f1d1d";
        ctx.beginPath();
        ctx.ellipse(0, 0, rx * 0.82, wobbleRy, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (snap.currentState === AVATAR_STATES.SURPRISED) {
        ctx.fillStyle = "#7f1d1d";
        ctx.beginPath();
        ctx.ellipse(0, 0, rx * 0.65, maxOpenRy * 0.9, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (snap.currentState === AVATAR_STATES.LAUGHING) {
        const laughRy = Math.min(maxOpenRy, 9.5);
        ctx.fillStyle = "#7f1d1d";
        ctx.beginPath();
        ctx.moveTo(-rx, -2);
        ctx.quadraticCurveTo(0, laughRy * 1.9, rx, -2);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(-rx * 0.62, -1.5, rx * 1.24, 3);
      } else {
        // 6 Singing Mouth States driven smoothly by audio RMS:
        // closed | slight | medium | wide | smile | comedy
        const shape = snap.mouthShape;
        const lv = Math.max(0, Math.min(1, snap.mouthLevel || 0));

        if (shape === MOUTH_SHAPES.CLOSED) {
          ctx.beginPath();
          ctx.moveTo(-rx * 0.82, 0);
          ctx.quadraticCurveTo(0, closedRy, rx * 0.82, 0);
          ctx.stroke();
        } else if (shape === MOUTH_SHAPES.SMILE) {
          ctx.beginPath();
          ctx.moveTo(-rx * 0.9, -1);
          ctx.quadraticCurveTo(0, 6.5, rx * 0.9, -1);
          ctx.stroke();
        } else if (shape === MOUTH_SHAPES.SLIGHT) {
          const ry = Math.min(maxOpenRy, Math.max(closedRy + 1.5, faceH * 0.032 + lv * 3.5));
          ctx.fillStyle = "#7f1d1d";
          ctx.beginPath();
          ctx.ellipse(0, 0, rx * 0.8, ry, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        } else if (shape === MOUTH_SHAPES.COMEDY) {
          const ry = Math.min(maxOpenRy, 4.5 + lv * 5.0);
          ctx.fillStyle = "#7f1d1d";
          ctx.beginPath();
          ctx.ellipse(1.5, 0, rx * 0.92, ry, 0.08, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(-rx * 0.45, -ry * 0.72, rx * 0.9, 2.5);
        } else if (shape === MOUTH_SHAPES.WIDE) {
          const ry = Math.min(maxOpenRy, Math.max(6.5, maxOpenRy * (0.78 + lv * 0.22)));
          ctx.fillStyle = "#7f1d1d";
          ctx.beginPath();
          ctx.ellipse(0, 0, rx * 0.92, ry, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = "#fb7185";
          ctx.beginPath();
          ctx.ellipse(0, ry * 0.42, rx * 0.48, ry * 0.36, 0, 0, Math.PI * 2);
          ctx.fill();
        } else {
          // MEDIUM normal singing mouth (5-9% faceH)
          const ry = Math.min(maxOpenRy, Math.max(4.5, faceH * 0.042 + lv * 4.5));
          ctx.fillStyle = "#7f1d1d";
          ctx.beginPath();
          ctx.ellipse(0, 0, rx * 0.88, ry, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = "#fb7185";
          ctx.beginPath();
          ctx.ellipse(0, ry * 0.38, rx * 0.44, ry * 0.32, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    // Dizzy orbiting cartoon stars & spiral eyes indicator
    if (snap.currentState === AVATAR_STATES.DIZZY || (snap.currentState === AVATAR_STATES.PUNCHING && snap.punchReaction === "knockdown")) {
      for (let i = 0; i < 4; i++) {
        const a = t * 5.2 + (i * Math.PI) / 2;
        const sx = Math.cos(a) * 56;
        const sy = -88 + Math.sin(a) * 14;
        this._drawStar(ctx, sx, sy, 9, "#facc15");
      }
      // Cheek spirals
      ctx.strokeStyle = "#ec4899";
      ctx.lineWidth = 2.5;
      for (const dir of [-1, 1]) {
        ctx.beginPath();
        ctx.arc(dir * 32, 14, 6, 0, Math.PI * 1.5);
        ctx.stroke();
      }
    }

    // Surprised comic spark lines & sweat drop
    if (snap.currentState === AVATAR_STATES.SURPRISED) {
      ctx.fillStyle = "#38bdf8";
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(44, -44);
      ctx.quadraticCurveTo(54, -26, 44, -22);
      ctx.quadraticCurveTo(34, -26, 44, -44);
      ctx.fill();
      ctx.stroke();
    }

    // Celebrating sparkle crown aura
    if (snap.currentState === AVATAR_STATES.CELEBRATING) {
      for (let i = 0; i < 3; i++) {
        const a = t * 3 + i * 2.1;
        this._drawStar(ctx, Math.cos(a) * 74, -64 + Math.sin(a * 2) * 10, 8, "#22d3ee");
      }
    }
  }

  _drawStar(ctx, x, y, radius, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = color;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? radius : radius * 0.45;
      const a = (i * Math.PI) / 5 - Math.PI / 2;
      if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  _drawForegroundFX(ctx, w, h, snap, centerX, hipBaseY) {
    // Floating musical notes during Singing
    for (const note of this._notes) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, note.life);
      ctx.fillStyle = note.color;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3;
      ctx.font = "bold 28px Trebuchet MS, sans-serif";
      ctx.strokeText(note.glyph, note.x * w, note.y * h);
      ctx.fillText(note.glyph, note.x * w, note.y * h);
      ctx.restore();
    }

    // Spring-mounted comic punching glove incoming animation
    if (this._punchGloveAnim.active) {
      const p = this._punchGloveAnim.progress;
      const reach = Math.sin(p * Math.PI);
      const side = this._punchGloveAnim.side;
      const startX = side < 0 ? -30 : w + 30;
      const targetX = centerX + side * 24;
      const gx = startX + (targetX - startX) * reach;
      const gy = hipBaseY - 125;

      // Zig-zag cartoon spring
      ctx.save();
      ctx.strokeStyle = "#e2e8f0";
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(startX, gy);
      for (let i = 1; i <= 6; i++) {
        const sx = startX + ((gx - startX) * i) / 6;
        const sy = gy + (i % 2 === 0 ? -12 : 12);
        ctx.lineTo(sx, sy);
      }
      ctx.stroke();

      // Big foamy comic boxing glove
      ctx.fillStyle = "#ef4444";
      ctx.strokeStyle = INK;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.ellipse(gx, gy, 32, 26, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Comic Impact Bubble ("POW!", "BOING!", "SIX!", "ZAP!")
    if (
      snap.impactText &&
      (snap.currentState === AVATAR_STATES.PUNCHING ||
        snap.currentState === AVATAR_STATES.DIZZY ||
        snap.currentState === AVATAR_STATES.HERO_ACTION ||
        snap.currentState === AVATAR_STATES.CELEBRATING)
    ) {
      ctx.save();
      ctx.translate(centerX + 85, hipBaseY - 195);
      ctx.rotate(-0.12);
      ctx.fillStyle = "#facc15";
      ctx.strokeStyle = INK;
      ctx.lineWidth = 4;
      ctx.beginPath();
      for (let i = 0; i < 16; i++) {
        const r = i % 2 === 0 ? 54 : 38;
        const a = (i * Math.PI) / 8;
        if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#dc2626";
      ctx.font = "900 20px Trebuchet MS, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(snap.impactText, 0, 2);
      ctx.restore();
    }

    // Baked Stage Caption / Lyric Overlay (great for exported WebM videos!)
    const bannerText = snap.activity === "sing" ? this._lyricText : snap.activity === "dance" ? this._captionText : "";
    if (bannerText) {
      ctx.save();
      ctx.fillStyle = "rgba(18, 8, 38, 0.82)";
      ctx.strokeStyle = "#facc15";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(24, h - 52, w - 48, 38, 12);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#fde047";
      ctx.font = "bold 16px Trebuchet MS, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(bannerText, w * 0.5, h - 32, w - 76);
      ctx.restore();
    }
  }
}
