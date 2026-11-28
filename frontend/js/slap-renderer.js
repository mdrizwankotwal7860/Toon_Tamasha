/**
 * TOON TAMASHA — SLAP YOUR ENVY 2.5D/3D-Shaded Comic Canvas Renderer
 * Renders volumetric cel-shaded characters, preserved oval cartoon faces (player & target),
 * articulated arm + 5-finger palm whip + glowing trail, cheek deformation on contact,
 * comic PAAADAAAK!!! typography, orbiting stars, speech bubbles, and dynamic camera zoom/shake.
 */

import { resolveActiveCostume } from "./costume-manager.js";
import { drawCapeLayer, drawLegLayer, drawOpenFaceAccessoryLayer, drawTorsoLayer } from "./costume-layers.js";
import { ENVY_TARGETS } from "./slap-engine.js";

const INK = "#120826";

/**
 * Generates an expressive cartoon portrait offscreen canvas for built-in fictional Envy targets,
 * matching the 512x592 feathered face sprite pipeline so identity & hair bounce render crisply.
 */
function buildTargetPortraitSprite(targetDef) {
  const sw = 512;
  const sh = 592;
  const canvas = document.createElement("canvas");
  canvas.width = sw;
  canvas.height = sh;
  const ctx = canvas.getContext("2d");
  const s = 512 / 400;
  ctx.save();
  ctx.scale(s, s * (592 / 512));

  // Studio portrait gradient backdrop
  const bg = ctx.createRadialGradient(200, 175, 25, 200, 200, 230);
  bg.addColorStop(0, targetDef.accent || "#fde047");
  bg.addColorStop(1, targetDef.shirt || "#7c3aed");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 400, 400);

  // Neck
  ctx.fillStyle = targetDef.skin;
  ctx.fillRect(160, 286, 80, 90);

  // Shaded 3D Oval Head
  const headGrad = ctx.createRadialGradient(178, 165, 22, 200, 205, 138);
  headGrad.addColorStop(0, "#fff2e5");
  headGrad.addColorStop(0.55, targetDef.skin);
  headGrad.addColorStop(1, "#c7855b");
  ctx.fillStyle = headGrad;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.ellipse(200, 205, 106, 126, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Signature hair style
  ctx.fillStyle = targetDef.hairColor || "#1f1235";
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4;
  ctx.beginPath();
  if (targetDef.hairStyle === "pompadour") {
    ctx.moveTo(92, 178);
    ctx.quadraticCurveTo(106, 48, 228, 56);
    ctx.quadraticCurveTo(324, 66, 308, 172);
    ctx.quadraticCurveTo(222, 114, 92, 178);
  } else if (targetDef.hairStyle === "curly") {
    ctx.arc(140, 118, 44, 0, Math.PI * 2);
    ctx.arc(200, 94, 48, 0, Math.PI * 2);
    ctx.arc(262, 118, 44, 0, Math.PI * 2);
  } else {
    ctx.moveTo(94, 172);
    ctx.quadraticCurveTo(118, 66, 200, 74);
    ctx.quadraticCurveTo(286, 66, 306, 172);
    ctx.quadraticCurveTo(212, 118, 94, 172);
  }
  ctx.fill();
  ctx.stroke();

  // Smug raised eyebrow & lowered brow
  ctx.strokeStyle = INK;
  ctx.lineWidth = 7;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(132, 152);
  ctx.quadraticCurveTo(154, 136, 178, 150);
  ctx.moveTo(222, 158);
  ctx.quadraticCurveTo(246, 148, 268, 144);
  ctx.stroke();

  // Cartoon Eyes (clean base; reaction overlays add spin/shock on top cleanly)
  for (const ex of [156, 244]) {
    ctx.fillStyle = "#ffffff";
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(ex, 188, 20, 19, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(ex - 4, 188, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(ex - 1, 184, 3, 0, Math.PI * 2);
    ctx.fill();
  }

  // Sunglasses / Glasses / Mustache signature props
  if (targetDef.prop === "shades") {
    ctx.fillStyle = "#0f172a";
    ctx.strokeStyle = "#facc15";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(124, 168, 66, 36, 10);
    ctx.roundRect(210, 168, 66, 36, 10);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(190, 182);
    ctx.lineTo(210, 182);
    ctx.stroke();
  } else if (targetDef.prop === "glasses") {
    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(156, 188, 26, 0, Math.PI * 2);
    ctx.moveTo(182, 188);
    ctx.lineTo(218, 188);
    ctx.moveTo(270, 188);
    ctx.arc(244, 188, 26, 0, Math.PI * 2);
    ctx.stroke();
  } else if (targetDef.prop === "mustache") {
    ctx.fillStyle = "#475569";
    ctx.beginPath();
    ctx.ellipse(180, 244, 24, 9, -0.22, 0, Math.PI * 2);
    ctx.ellipse(220, 244, 24, 9, 0.22, 0, Math.PI * 2);
    ctx.fill();
  }

  // Nose
  ctx.strokeStyle = "#a86442";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(200, 192);
  ctx.quadraticCurveTo(186, 222, 206, 230);
  ctx.stroke();

  // Smug grin
  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(162, 258);
  ctx.quadraticCurveTo(210, 286, 248, 248);
  ctx.quadraticCurveTo(205, 262, 162, 258);
  ctx.fill();
  ctx.stroke();

  ctx.restore();
  return canvas;
}

/**
 * Builds high-res 512x592 oval-masked face sprite matching AvatarController's full-head contain fit.
 */
function buildFeatheredFaceSprite(img, faceTransform = { offsetX: 0, offsetY: 0, scale: 1, rotation: 0 }) {
  const sw = 512;
  const sh = 592;
  const spriteScale = 4;
  const canvas = document.createElement("canvas");
  canvas.width = sw;
  canvas.height = sh;
  const mctx = canvas.getContext("2d");
  mctx.imageSmoothingEnabled = true;
  mctx.imageSmoothingQuality = "high";

  const imgW = img.naturalWidth || img.width || sw;
  const imgH = img.naturalHeight || img.height || sh;
  const userScale = Number(faceTransform.scale || 1);
  const fitScale = Math.min(sw / imgW, sh / imgH);
  const drawW = imgW * fitScale * userScale;
  const drawH = imgH * fitScale * userScale;

  mctx.save();
  mctx.translate(
    sw / 2 + Number(faceTransform.offsetX || 0) * spriteScale,
    sh / 2 + Number(faceTransform.offsetY || 0) * spriteScale
  );
  mctx.rotate(((Number(faceTransform.rotation || 0)) * Math.PI) / 180);
  mctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
  mctx.restore();

  mctx.save();
  mctx.globalCompositeOperation = "destination-in";
  mctx.translate(sw / 2, sh / 2);
  mctx.scale(1, sh / sw);
  const r = sw / 2;
  const grad = mctx.createRadialGradient(0, 0, r * 0.94, 0, 0, r);
  grad.addColorStop(0, "rgba(0,0,0,1)");
  grad.addColorStop(0.68, "rgba(0,0,0,0.95)");
  grad.addColorStop(1, "rgba(0,0,0,0)");
  mctx.fillStyle = grad;
  mctx.beginPath();
  mctx.arc(0, 0, r, 0, Math.PI * 2);
  mctx.fill();
  mctx.restore();
  return canvas;
}

export class SlapRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.logicalWidth = canvas.width || 800;
    this.logicalHeight = canvas.height || 500;
    this.dpr = 1;
    this._configureHighDpiCanvas();

    this.playerProfile = null;
    this.playerSprite = null;
    this.playerSig = "";

    this.targetSprite = null;
    this.targetSig = "";
    this._targetBuiltInCache = new Map();
    for (const t of ENVY_TARGETS) {
      this._targetBuiltInCache.set(t.id, buildTargetPortraitSprite(t));
    }
  }

  _configureHighDpiCanvas() {
    const cssW = this.canvas.width || 800;
    const cssH = this.canvas.height || 500;
    this.logicalWidth = cssW;
    this.logicalHeight = cssH;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(cssW * this.dpr);
    this.canvas.height = Math.round(cssH * this.dpr);
  }

  setPlayerProfile(profile) {
    this.playerProfile = profile;
    const url = profile?.cartoonDataUrl || "";
    const ft = profile?.faceTransform || { offsetX: 0, offsetY: 0, scale: 1, rotation: 0 };
    const sig = `${url.slice(0, 80)}|${ft.offsetX}|${ft.offsetY}|${ft.scale}|${ft.rotation}`;
    if (!url) {
      this.playerSprite = null;
      this.playerSig = "";
      return;
    }
    if (sig === this.playerSig && this.playerSprite) return;
    const img = new Image();
    img.onload = () => {
      this.playerSprite = buildFeatheredFaceSprite(img, ft);
      this.playerSig = sig;
    };
    img.src = url;
  }

  setTargetSelection(targetId, customDataUrl = "") {
    if (targetId === "custom_consented" && customDataUrl) {
      const sig = `custom|${customDataUrl.slice(0, 80)}`;
      if (sig === this.targetSig && this.targetSprite) return;
      const img = new Image();
      img.onload = () => {
        this.targetSprite = buildFeatheredFaceSprite(img);
        this.targetSig = sig;
      };
      img.src = customDataUrl;
      return;
    }
    const def = ENVY_TARGETS.find((e) => e.id === targetId) || ENVY_TARGETS[0];
    this.targetSprite = this._targetBuiltInCache.get(def.id) || null;
    this.targetSig = def.id;
  }

  render(frame) {
    const ctx = this.ctx;
    const w = this.logicalWidth;
    const h = this.logicalHeight;

    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.clearRect(0, 0, w, h);

    // 1. Dynamic Comedy Arena Backdrop (with speedlines / slowmo ripples)
    this._drawArenaBackdrop(ctx, w, h, frame);

    // 2. Apply Camera Zoom, Focus Pan & Multi-Axis Screen Shake
    const cam = frame.camera;
    ctx.save();
    ctx.translate(w * 0.5 + cam.shakeX, h * 0.5 + cam.shakeY);
    ctx.rotate(cam.shakeRot);
    ctx.scale(cam.zoom, cam.zoom);
    ctx.translate(-cam.focusX, -cam.focusY);

    // 3. Perspective Floor & Shadows
    this._drawStageFloor(ctx, w, h, frame);

    // 4. Target (Right) — rendered first so slapping hand/player layers naturally across foreground
    const targetDef = ENVY_TARGETS.find((e) => e.id === frame.targetId) || ENVY_TARGETS[0];
    this._drawTargetCharacter(ctx, frame, targetDef);

    // 5. Player (Left) — reusing shared Avatar Studio profile + outfit/superhero gear!
    this._drawPlayerCharacter(ctx, frame);

    // 6. Luminous Motion Trail + Foreshortened 3D Shaded Open Palm Arm!
    this._drawMotionTrail(ctx, frame);
    this._drawArticulatedSlapArm(ctx, frame);

    // 7. World-Space Impact Starburst, Cheek Shockwave, Thunder Lightning, Particles & Speech Bubble
    this._drawWorldImpactFX(ctx, frame);
    if (frame.target.showSpeechBubble && frame.target.speechText) {
      this._drawSpeechBubble(
        ctx,
        frame.target.x + frame.target.headOffsetX - 30,
        frame.target.y - 265 + frame.target.headOffsetY,
        frame.target.speechText
      );
    }

    ctx.restore(); // camera transform

    // 8. Screen-Space Flash, Manga Speed Lines, Epic "PAAADAAAK!!!" & Victory Result Stamp
    this._drawScreenOverlays(ctx, w, h, frame);

    ctx.restore();
  }

  _drawArenaBackdrop(ctx, w, h, frame) {
    const style = frame.style;
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    if (style.id === "thunder") {
      grad.addColorStop(0, "#0c1439");
      grad.addColorStop(0.65, "#1e1b4b");
      grad.addColorStop(1, "#312e81");
    } else if (style.id === "slowmo") {
      grad.addColorStop(0, "#140c36");
      grad.addColorStop(0.65, "#2b1659");
      grad.addColorStop(1, "#164e63");
    } else if (style.id === "super") {
      grad.addColorStop(0, "#240a37");
      grad.addColorStop(0.65, "#4c1d95");
      grad.addColorStop(1, "#9d174d");
    } else {
      grad.addColorStop(0, "#1c0e3f");
      grad.addColorStop(0.65, "#2e1664");
      grad.addColorStop(1, "#431a75");
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Theater spotlights
    for (const sx of [215, 585]) {
      const spot = ctx.createRadialGradient(sx, 20, 15, sx, 260, 260);
      spot.addColorStop(0, "rgba(250, 204, 21, 0.22)");
      spot.addColorStop(1, "rgba(250, 204, 21, 0)");
      ctx.fillStyle = spot;
      ctx.fillRect(0, 0, w, h);
    }

    // Slow-motion sonic ripple rings behind center stage
    if (frame.fx.slowMoRipple > 0) {
      ctx.save();
      ctx.strokeStyle = `rgba(34, 211, 238, ${0.26 * frame.fx.slowMoRipple})`;
      ctx.lineWidth = 3;
      for (let r = 90; r <= 340; r += 65) {
        ctx.beginPath();
        ctx.arc(410, 230, r + frame.fx.slowMoRipple * 18, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  _drawStageFloor(ctx, w, h, frame) {
    const horizonY = 365;
    const floorGrad = ctx.createLinearGradient(0, horizonY, 0, h + 120);
    floorGrad.addColorStop(0, "#2e1a66");
    floorGrad.addColorStop(1, "#14082c");
    ctx.fillStyle = floorGrad;
    ctx.fillRect(-200, horizonY, w + 400, h);

    // 3D perspective radial floor planks
    ctx.strokeStyle = "rgba(250, 204, 21, 0.16)";
    ctx.lineWidth = 2;
    for (let x = -200; x <= w + 200; x += 90) {
      ctx.beginPath();
      ctx.moveTo(x, horizonY);
      ctx.lineTo(400 + (x - 400) * 1.9, h + 100);
      ctx.stroke();
    }
    ctx.strokeStyle = "rgba(255, 255, 255, 0.22)";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-200, horizonY);
    ctx.lineTo(w + 200, horizonY);
    ctx.stroke();

    // Dynamic 3D ground shadows under Player & Target
    for (const [cx, radius] of [
      [frame.player.x, 74],
      [frame.target.x + frame.target.headOffsetX * 0.4, 72],
    ]) {
      ctx.fillStyle = "rgba(8, 2, 20, 0.48)";
      ctx.beginPath();
      ctx.ellipse(cx, 442, radius, 17, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  _drawPlayerCharacter(ctx, frame) {
    const p = frame.player;
    const costume = resolveActiveCostume(this.playerProfile, "punch");

    ctx.save();
    ctx.translate(p.x, p.y - 38);
    ctx.rotate(p.torsoLean);
    ctx.scale(p.squashX, p.squashY);

    drawCapeLayer(ctx, costume, { hipY: 0, torsoTilt: p.torsoLean, headX: 0 }, frame.elapsed, { activity: "slap" });

    // Legs planted dynamically as player lunges forward
    drawLegLayer(ctx, -24, 18, 0.14 - p.torsoLean * 0.5, 0.08, costume, -1);
    drawLegLayer(ctx, 26, 18, -0.18 - p.torsoLean * 0.4, 0.15, costume, 1);

    // Torso Twist & 3D Cel Rim
    ctx.save();
    ctx.scale(1 - Math.abs(p.upperTwist) * 0.08, 1);
    ctx.rotate(p.upperTwist * 0.25);

    // Off-hand (left guard arm)
    ctx.save();
    ctx.translate(-44, -64);
    ctx.rotate(p.mood === "proud" ? -1.1 : -0.45 + p.torsoLean * 0.8);
    ctx.fillStyle = costume.primary;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(-10, 0, 20, 44, 10);
    ctx.fill();
    ctx.stroke();
    ctx.translate(0, 42);
    ctx.rotate(-0.6);
    ctx.fillStyle = costume.skin;
    ctx.beginPath();
    ctx.roundRect(-9, 0, 18, 36, 9);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(0, 38, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    drawTorsoLayer(ctx, costume);

    // Neck
    ctx.fillStyle = costume.skin || "#f7c49e";
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(-15, -104, 30, 30, 8);
    ctx.fill();
    ctx.stroke();

    // Player Head + Preserved Uploaded Cartoon Face + Angry/Confident Expression Accents
    this._drawCharacterHead(ctx, {
      rx: 56,
      ry: 65,
      y: -146,
      rot: p.headRot,
      skin: costume.skin,
      sprite: this.playerSprite,
      accessory: costume.accessory,
      costume,
      isPlayer: true,
      mood: p.mood,
      cheekDeform: 0,
      cheekRedness: 0,
      hairBounce: 0,
      eyeMode: p.mood,
      dizzyStarsAlpha: 0,
      t: frame.elapsed,
    });

    ctx.restore();
    ctx.restore();
  }

  _drawTargetCharacter(ctx, frame, targetDef) {
    const tgt = frame.target;
    const targetCostume = {
      primary: targetDef.shirt,
      secondary: targetDef.accent,
      accent: "#ffffff",
      pants: "#1e293b",
      shoes: targetDef.shirt,
      skin: targetDef.skin,
      hasCape: false,
      muscleScale: 1.0,
      gloveStyle: "standard",
      bootStyle: "sneaker",
      emblem: "lapel",
      armorStyle: "jacket",
    };

    ctx.save();
    ctx.translate(tgt.x, tgt.y - 38);
    ctx.rotate(tgt.leanRot + tgt.wobbleAngle * 0.45);
    ctx.scale(tgt.squashX, tgt.squashY);

    drawLegLayer(ctx, -24, 18, -0.1, 0.06, targetCostume, -1);
    drawLegLayer(ctx, 24, 18, 0.14, 0.08, targetCostume, 1);

    // Flailing reactive arms during impact / wobble
    const flail = tgt.eyeMode === "wide_shock" || tgt.eyeMode === "spiral" ? Math.sin(frame.elapsed * 22) * 0.55 - 1.35 : 0.28;
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(side * 44, -64);
      ctx.rotate(side * flail);
      ctx.fillStyle = targetDef.shirt;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(-10, 0, 20, 44, 10);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = targetDef.skin;
      ctx.beginPath();
      ctx.roundRect(-8, 42, 16, 36, 8);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    drawTorsoLayer(ctx, targetCostume);

    ctx.fillStyle = targetDef.skin;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(-15, -104, 30, 30, 8);
    ctx.fill();
    ctx.stroke();

    this._drawCharacterHead(ctx, {
      rx: 56,
      ry: 65,
      x: tgt.headOffsetX,
      y: -146 + tgt.headOffsetY,
      rot: tgt.headRot - tgt.headBack,
      skin: targetDef.skin,
      sprite: this.targetSprite,
      accessory: "none",
      costume: targetCostume,
      isPlayer: false,
      mood: "target",
      cheekDeform: tgt.cheekDeform,
      cheekRedness: tgt.cheekRedness,
      hairBounce: tgt.hairBounce,
      eyeMode: tgt.eyeMode,
      dizzyStarsAlpha: tgt.dizzyStarsAlpha,
      t: frame.elapsed,
    });

    ctx.restore();
  }

  _drawCharacterHead(ctx, cfg) {
    const { rx, ry, x = 0, y = -146, rot = 0, skin, sprite, accessory, costume } = cfg;

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);

    // Cheek squish transform on impact (strictly temporary via cheekDeform!)
    if (cfg.cheekDeform > 0.01) {
      ctx.scale(1 - cfg.cheekDeform * 0.16, 1 + cfg.cheekDeform * 0.14);
    }

    // Cartoon Ears
    for (const dir of [-1, 1]) {
      ctx.fillStyle = skin || "#f7c49e";
      ctx.strokeStyle = INK;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.ellipse(dir * (rx + 4), 4, 10, 15, dir * 0.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Oval Head Shell
    const hGrad = ctx.createRadialGradient(-10, -14, 10, 0, 0, ry);
    hGrad.addColorStop(0, "#fff5eb");
    hGrad.addColorStop(1, skin || "#f7c49e");
    ctx.fillStyle = hGrad;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();

    // Preserved Oval Face Sprite (hair, forehead, ears, chin intact!)
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(0, 0, rx - 1, ry - 1, 0, 0, Math.PI * 2);
    ctx.clip();
    if (sprite) {
      ctx.drawImage(sprite, -rx, -ry, rx * 2, ry * 2);
    } else {
      ctx.fillStyle = "#fde047";
      ctx.fillRect(-rx, -ry, rx * 2, ry * 2);
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.arc(-18, -10, 6, 0, Math.PI * 2);
      ctx.arc(18, -10, 6, 0, Math.PI * 2);
      ctx.fill();
    }

    // 3D Sphere Rim Specular Highlight & Side Shadow
    const shadeGrad = ctx.createLinearGradient(-rx, -ry, rx, ry);
    shadeGrad.addColorStop(0, "rgba(255, 255, 255, 0.16)");
    shadeGrad.addColorStop(0.55, "rgba(255, 255, 255, 0)");
    shadeGrad.addColorStop(1, "rgba(18, 8, 38, 0.24)");
    ctx.fillStyle = shadeGrad;
    ctx.fillRect(-rx, -ry, rx * 2, ry * 2);

    // Temporary Comic Cheek Blush / Handprint Accent on Target Contact Side
    if (cfg.cheekRedness > 0.02) {
      ctx.fillStyle = `rgba(244, 63, 94, ${Math.min(0.68, cfg.cheekRedness * 0.72)})`;
      ctx.beginPath();
      ctx.ellipse(-28, 18, 17, 13, -0.2, 0, Math.PI * 2);
      ctx.fill();
      // Stylized 4-finger comic handprint stripes (fade out cleanly!)
      ctx.strokeStyle = `rgba(255, 255, 255, ${cfg.cheekRedness * 0.6})`;
      ctx.lineWidth = 2.5;
      ctx.lineCap = "round";
      for (let f = -1; f <= 1; f++) {
        ctx.beginPath();
        ctx.moveTo(-36 + f * 5, 13);
        ctx.lineTo(-22 + f * 5, 24);
        ctx.stroke();
      }
    }
    ctx.restore();

    // Bouncing Hair Tuft Follow-Through (above head without hiding face!)
    if (!cfg.isPlayer && Math.abs(cfg.hairBounce) > 0.05) {
      ctx.save();
      ctx.translate(0, -ry - 2 - Math.abs(cfg.hairBounce) * 12);
      ctx.rotate(cfg.hairBounce * 0.35);
      ctx.fillStyle = "#1f1235";
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-16, 6);
      ctx.lineTo(-4, -14);
      ctx.lineTo(8, 2);
      ctx.lineTo(18, -10);
      ctx.lineTo(22, 8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Head Bold Comic Outline
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Temporary Comic Facial Expression Overlays (Angry Brows / Shock Eyes / Spiral Eyes)
    this._drawFaceMoodOverlay(ctx, cfg, rx, ry);

    // Optional Open-Face Studio Accessories on Player
    if (cfg.isPlayer) {
      drawOpenFaceAccessoryLayer(ctx, accessory, rx, ry, costume);
    }

    // Orbiting Cartoon Dizzy Stars around Target's Crown!
    if (cfg.dizzyStarsAlpha > 0.02) {
      ctx.save();
      ctx.globalAlpha = cfg.dizzyStarsAlpha;
      const orbitY = -ry - 14;
      for (let i = 0; i < 4; i++) {
        const ang = cfg.t * 5.2 + (i * Math.PI) / 2;
        const sx = Math.cos(ang) * 44;
        const sy = orbitY + Math.sin(ang) * 12;
        this._drawStar(ctx, sx, sy, 8 + Math.sin(ang) * 2.5, i % 2 === 0 ? "#fde047" : "#22d3ee");
      }
      ctx.restore();
    }

    ctx.restore();
  }

  _drawFaceMoodOverlay(ctx, cfg, rx, ry) {
    if (cfg.isPlayer && (cfg.mood === "angry" || cfg.mood === "fierce" || cfg.mood === "swing")) {
      // Exaggerated furrowed angry comedy brows & comic steam puff
      ctx.save();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 5;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(-30, -24);
      ctx.lineTo(-8, -14);
      ctx.moveTo(30, -24);
      ctx.lineTo(8, -14);
      ctx.stroke();

      if (cfg.mood === "fierce") {
        // Glowing anime determination sparkles near eyes
        ctx.fillStyle = "#fde047";
        ctx.beginPath();
        ctx.arc(-18, -8, 3.5, 0, Math.PI * 2);
        ctx.arc(18, -8, 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    } else if (cfg.isPlayer && cfg.mood === "proud") {
      // Confident raised brow + sparkling grin aura
      ctx.save();
      this._drawStar(ctx, -38, -32, 7, "#fde047");
      ctx.restore();
    } else if (!cfg.isPlayer) {
      if (cfg.eyeMode === "wide_shock") {
        // POP-OUT Comic Shocked Eyes & O-Mouth!
        ctx.save();
        for (const ex of [-20, 20]) {
          ctx.fillStyle = "#ffffff";
          ctx.strokeStyle = INK;
          ctx.lineWidth = 3.5;
          ctx.beginPath();
          ctx.ellipse(ex, -10, 14, 17, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = INK;
          ctx.beginPath();
          ctx.arc(ex, -10, 4, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = "#4c0519";
        ctx.strokeStyle = INK;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.ellipse(0, 32, 11, 14, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      } else if (cfg.eyeMode === "spiral" || cfg.eyeMode === "zap_spiral") {
        // Spinning Hypnotic @ @ Spiral Eyes
        ctx.save();
        for (const ex of [-20, 20]) {
          ctx.fillStyle = cfg.eyeMode === "zap_spiral" ? "#fef08a" : "#ffffff";
          ctx.strokeStyle = INK;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(ex, -10, 12, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          ctx.strokeStyle = cfg.eyeMode === "zap_spiral" ? "#0284c7" : INK;
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          for (let a = 0; a < 14; a += 0.35) {
            const rr = a * 0.72;
            const px = ex + Math.cos(a + cfg.t * 14) * rr;
            const py = -10 + Math.sin(a + cfg.t * 14) * rr;
            if (a === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.stroke();
        }
        // Wobbly shock mouth
        ctx.strokeStyle = INK;
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(-14, 30);
        ctx.quadraticCurveTo(-5, 22, 0, 31);
        ctx.quadraticCurveTo(6, 39, 14, 28);
        ctx.stroke();
        ctx.restore();
      } else if (cfg.eyeMode === "defeated") {
        // Funny > < wincing defeated eyes + sweatdrop
        ctx.save();
        ctx.strokeStyle = INK;
        ctx.lineWidth = 3.5;
        ctx.lineCap = "round";
        for (const dir of [-1, 1]) {
          const ex = dir * 20;
          ctx.beginPath();
          ctx.moveTo(ex - dir * 7, -15);
          ctx.lineTo(ex + dir * 6, -10);
          ctx.lineTo(ex - dir * 7, -5);
          ctx.stroke();
        }
        // Sweatdrop
        ctx.fillStyle = "#38bdf8";
        ctx.beginPath();
        ctx.ellipse(36, -24, 4, 7, 0.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
  }

  _drawMotionTrail(ctx, frame) {
    const pts = frame.fx.trailPoints;
    if (!pts || pts.length < 2) return;
    const style = frame.style;
    ctx.save();
    for (let i = 1; i < pts.length; i++) {
      const ratio = i / pts.length;
      const p0 = pts[i - 1];
      const p1 = pts[i];
      ctx.strokeStyle = style.trailColor;
      ctx.globalAlpha = ratio * 0.58;
      ctx.lineWidth = Math.max(4, ratio * 38 * (p1.scale || 1));
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.stroke();

      // Inner bright core ribbon
      ctx.strokeStyle = style.trailGlow;
      ctx.globalAlpha = ratio * 0.45;
      ctx.lineWidth = Math.max(2, ratio * 16 * (p1.scale || 1));
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.stroke();
    }

    // Thunder Style crackling lightning bolts along slap arc
    if (style.fxTheme === "thunder" && frame.handWorld.motionGlow > 0.3) {
      ctx.globalAlpha = 0.9;
      ctx.strokeStyle = "#fde047";
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      pts.forEach((pt, idx) => {
        const jit = ((idx % 2 === 0 ? 1 : -1) * 16) * Math.sin(frame.elapsed * 45 + idx);
        if (idx === 0) ctx.moveTo(pt.x, pt.y + jit);
        else ctx.lineTo(pt.x, pt.y + jit);
      });
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawArticulatedSlapArm(ctx, frame) {
    const hw = frame.handWorld;
    const costume = resolveActiveCostume(this.playerProfile, "punch");
    const sleeveColor = costume.primary || "#7c3aed";
    const skinColor = costume.skin || "#f7c49e";
    const style = frame.style;

    ctx.save();
    // 1. Upper Arm (Shoulder -> Elbow) with 3D cylindrical stroke & highlight
    ctx.lineCap = "round";
    ctx.strokeStyle = INK;
    ctx.lineWidth = 28;
    ctx.beginPath();
    ctx.moveTo(hw.shoulderX, hw.shoulderY);
    ctx.lineTo(hw.elbowX, hw.elbowY);
    ctx.stroke();
    ctx.strokeStyle = sleeveColor;
    ctx.lineWidth = 20;
    ctx.beginPath();
    ctx.moveTo(hw.shoulderX, hw.shoulderY);
    ctx.lineTo(hw.elbowX, hw.elbowY);
    ctx.stroke();

    // 2. Forearm (Elbow -> Wrist)
    ctx.strokeStyle = INK;
    ctx.lineWidth = 24;
    ctx.beginPath();
    ctx.moveTo(hw.elbowX, hw.elbowY);
    ctx.lineTo(hw.wristX, hw.wristY);
    ctx.stroke();
    ctx.strokeStyle = skinColor;
    ctx.lineWidth = 17;
    ctx.beginPath();
    ctx.moveTo(hw.elbowX, hw.elbowY);
    ctx.lineTo(hw.wristX, hw.wristY);
    ctx.stroke();

    // 3. Giant 3D-Shaded 5-Finger Open Slapping Palm!
    ctx.translate(hw.palmX, hw.palmY);
    ctx.rotate(hw.palmRot);
    ctx.scale(hw.palmScale, hw.palmScale);

    // Motion energy halo behind open palm during Wind-Up & Swing
    if (hw.motionGlow > 0.08) {
      const halo = ctx.createRadialGradient(0, 0, 8, 0, 0, 46);
      halo.addColorStop(0, style.trailGlow);
      halo.addColorStop(0.55, style.trailColor);
      halo.addColorStop(1, "rgba(255,255,255,0)");
      ctx.save();
      ctx.globalAlpha = hw.motionGlow * 0.72;
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(0, 0, 46, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Detailed cartoon open hand (4 fingers + thumb + 3D palm bevel)
    ctx.fillStyle = skinColor;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.5;

    // 4 splayed fingers pointing forward (+X during whip)
    const fingerSpecs = [
      { y: -15, len: 22, w: 7, a: -0.18 },
      { y: -6, len: 26, w: 7.5, a: -0.06 },
      { y: 4, len: 25, w: 7.5, a: 0.06 },
      { y: 13, len: 20, w: 6.8, a: 0.18 },
    ];
    for (const fg of fingerSpecs) {
      ctx.save();
      ctx.translate(6, fg.y);
      ctx.rotate(fg.a);
      ctx.beginPath();
      ctx.roundRect(0, -fg.w * 0.5, fg.len, fg.w, fg.w * 0.5);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    // Thumb
    ctx.save();
    ctx.translate(-2, -16);
    ctx.rotate(-0.78);
    ctx.beginPath();
    ctx.roundRect(0, -4, 18, 8, 4);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Central shaded palm base
    const pGrad = ctx.createRadialGradient(-4, -5, 3, 0, 0, 20);
    pGrad.addColorStop(0, "#fff5eb");
    pGrad.addColorStop(1, skinColor);
    ctx.fillStyle = pGrad;
    ctx.beginPath();
    ctx.ellipse(0, 0, 17, 19, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Subtle palm crease line for unmistakable slap visual
    ctx.strokeStyle = "rgba(120, 53, 15, 0.45)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(2, 1, 9, -0.8, 0.9);
    ctx.stroke();

    ctx.restore();
  }

  _drawWorldImpactFX(ctx, frame) {
    const { fx, targetCheek, style } = frame;

    // Multi-spike impact starburst right at the contact cheek!
    if (fx.impactBurstScale > 0.05) {
      ctx.save();
      ctx.translate(targetCheek.x, targetCheek.y);
      ctx.scale(fx.impactBurstScale, fx.impactBurstScale);

      // Expanding Comic Shockwave Rings
      ctx.strokeStyle = style.accentColor;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(0, 0, 54, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, 74, 0, Math.PI * 2);
      ctx.stroke();

      // Jagged starburst spikes
      const spikes = 14;
      ctx.fillStyle = style.accentColor;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      for (let i = 0; i < spikes * 2; i++) {
        const ang = (i * Math.PI) / spikes;
        const rad = i % 2 === 0 ? 64 : 26;
        const px = Math.cos(ang) * rad;
        const py = Math.sin(ang) * rad;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Thunder lightning bolts radiating from cheek!
      if (style.fxTheme === "thunder") {
        ctx.strokeStyle = "#38bdf8";
        ctx.lineWidth = 4;
        for (let b = 0; b < 5; b++) {
          const ang = (b * Math.PI * 2) / 5 + 0.3;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(Math.cos(ang) * 45 + 10, Math.sin(ang) * 45 - 8);
          ctx.lineTo(Math.cos(ang) * 92, Math.sin(ang) * 92);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    // Flying Stars & Sparks
    for (const p of fx.particles) {
      const alpha = Math.max(0, Math.min(1, p.life / 0.45));
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      if (p.kind === "star") {
        this._drawStar(ctx, 0, 0, p.size, p.color);
      } else {
        ctx.fillStyle = p.color;
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(0, 0, p.size * 1.4, p.size * 0.65, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  _drawSpeechBubble(ctx, x, y, text) {
    ctx.save();
    ctx.font = "800 18px Fredoka, Trebuchet MS, sans-serif";
    const textW = Math.min(280, Math.max(130, ctx.measureText(text).width + 34));
    const boxH = 48;
    const bx = x - textW / 2;
    const by = y - boxH;

    ctx.fillStyle = "#ffffff";
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(bx, by, textW, boxH, 16);
    ctx.fill();
    ctx.stroke();

    // Pointer tail toward target mouth
    ctx.beginPath();
    ctx.moveTo(x - 10, by + boxH - 2);
    ctx.lineTo(x + 6, by + boxH + 16);
    ctx.lineTo(x + 12, by + boxH - 2);
    ctx.closePath();
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = INK;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, x, by + boxH / 2 + 1, textW - 18);
    ctx.restore();
  }

  _drawScreenOverlays(ctx, w, h, frame) {
    const { fx, timing, style } = frame;

    // Speed lines radiating from center during dramatic windup/impact
    if (fx.speedLinesAlpha > 0.04) {
      ctx.save();
      ctx.globalAlpha = fx.speedLinesAlpha;
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 3;
      const cx = w * 0.56;
      const cy = h * 0.42;
      for (let i = 0; i < 24; i++) {
        const ang = (i * Math.PI * 2) / 24;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(ang) * 210, cy + Math.sin(ang) * 165);
        ctx.lineTo(cx + Math.cos(ang) * 520, cy + Math.sin(ang) * 420);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Crisp Impact White Flash
    if (fx.flashAlpha > 0.02) {
      ctx.fillStyle = `rgba(255, 255, 255, ${fx.flashAlpha})`;
      ctx.fillRect(0, 0, w, h);
    }

    // HUGE Comic Typography: "PAAADAAAK!!!"
    if (fx.impactWord) {
      ctx.save();
      ctx.translate(w * 0.52, 108);
      ctx.rotate(-0.08);
      const pop = frame.inHitStop ? 1.14 : 1.04;
      ctx.scale(pop, pop);

      ctx.font = "900 54px Fredoka, Impact, Trebuchet MS, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.lineJoin = "round";

      // 3D drop extrusion
      ctx.fillStyle = INK;
      ctx.fillText(fx.impactWord, 6, 7);

      ctx.strokeStyle = INK;
      ctx.lineWidth = 10;
      ctx.strokeText(fx.impactWord, 0, 0);

      const tg = ctx.createLinearGradient(0, -28, 0, 28);
      tg.addColorStop(0, "#ffffff");
      tg.addColorStop(0.45, style.accentColor);
      tg.addColorStop(1, style.trailColor);
      ctx.fillStyle = tg;
      ctx.fillText(fx.impactWord, 0, 0);
      ctx.restore();
    }

    // Top-left Funny Reason Ribbon while preparing / swinging
    if (frame.phaseName === "idle" || frame.phaseName === "prep" || frame.phaseName === "windup") {
      ctx.save();
      ctx.font = "700 13px Nunito, sans-serif";
      const label = `Envy Reason: ${frame.reasonText}`;
      const rw = Math.min(w - 36, ctx.measureText(label).width + 26);
      ctx.fillStyle = "rgba(18, 8, 38, 0.78)";
      ctx.strokeStyle = "#facc15";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(18, h - 46, rw, 30, 10);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#fde047";
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(label, 30, h - 31, rw - 24);
      ctx.restore();
    }

    // Victory Comic Result Stamp & Score Badge!
    if (fx.victoryStamp && fx.resultStampAlpha > 0.05) {
      ctx.save();
      ctx.translate(w * 0.5, 92);
      ctx.scale(fx.resultStampAlpha, fx.resultStampAlpha);
      ctx.rotate(-0.04);

      ctx.fillStyle = "#facc15";
      ctx.strokeStyle = INK;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.roundRect(-210, -34, 420, 68, 18);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = INK;
      ctx.font = "900 30px Fredoka, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(fx.victoryStamp, 0, -4);

      if (timing) {
        ctx.font = "800 14px Nunito, sans-serif";
        ctx.fillStyle = "#7c3aed";
        ctx.fillText(`${timing.tier} +${timing.points} PTS (${timing.accuracyPct}% TIMING)`, 0, 20);
      }
      ctx.restore();
    }
  }

  _drawStar(ctx, x, y, radius, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = color;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const ang = (i * Math.PI) / 5 - Math.PI / 2;
      const r = i % 2 === 0 ? radius : radius * 0.45;
      const px = Math.cos(ang) * r;
      const py = Math.sin(ang) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}
