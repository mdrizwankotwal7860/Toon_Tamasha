/**
 * TOON TAMASHA - Superhero Action Pose & FX Engine
 * Computes articulated puppet poses and comic burst effects for all 7 superhero stage actions.
 */

export const HERO_ACTIONS = [
  { id: "entry", label: "⚡ Hero Entry", duration: 1.5, sfx: "hero_entry", text: "HERE COMES THE HERO!" },
  { id: "pose", label: "💪 Hero Pose", duration: 1.6, sfx: "victory", text: "UNLIMITED SUPERPOWER!" },
  { id: "cape_swoosh", label: "🦸 Cape Swoosh", duration: 1.4, sfx: "hero_cape", text: "SWOOSH!" },
  { id: "power_blast", label: "💥 Power Blast", duration: 1.3, sfx: "hero_blast", text: "ZAP! KA-BOOM!" },
  { id: "jump", label: "🚀 Hero Jump", duration: 1.2, sfx: "boing", text: "UP, UP & AWAY!" },
  { id: "landing", label: "🌋 Hero Landing", duration: 1.4, sfx: "punch", text: "THREE-POINT LANDING!" },
  { id: "victory_dance", label: "🕺 Victory Dance", duration: 2.0, sfx: "victory", text: "SAVED THE ARCADE!" },
];

export function applyHeroPose(pose, snap, t) {
  const action = snap.heroAction || "idle";
  const p = Math.min(1, (snap.heroTimer || 0) / Math.max(0.2, snap.heroDuration || 1.4));
  const env = Math.sin(p * Math.PI);

  if (action === "entry") {
    // Dramatic sky drop onto the stage
    const drop = Math.max(0, 1 - Math.min(1, p * 1.8));
    pose.hipY = -drop * 220 + (p > 0.55 ? Math.sin((p - 0.55) * 12) * -8 : 0);
    pose.lShoulder = -0.8 - drop * 1.4;
    pose.rShoulder = 0.8 + drop * 1.4;
    pose.lHip = 0.28;
    pose.rHip = -0.28;
  } else if (action === "pose") {
    // Muscular chest-out flexing hero stance
    pose.hipY = -8;
    pose.scaleX = 1.06;
    pose.scaleY = 1.04;
    pose.lShoulder = -1.75;
    pose.lElbow = -1.45;
    pose.rShoulder = 1.75;
    pose.rElbow = 1.45;
    pose.lHip = 0.24;
    pose.rHip = -0.24;
  } else if (action === "cape_swoosh") {
    pose.torsoTilt = Math.sin(p * Math.PI * 3) * 0.22;
    pose.hipY = -env * 16;
    pose.lShoulder = -2.1 + Math.sin(p * Math.PI * 2) * 0.4;
    pose.rShoulder = 1.1;
  } else if (action === "power_blast") {
    // Both arms thrust forward with recoil shake
    const recoil = Math.sin(t * 36) * 4 * env;
    pose.hipX = -env * 14 + recoil;
    pose.torsoTilt = -0.14 * env;
    pose.lShoulder = -1.55;
    pose.lElbow = -0.1;
    pose.rShoulder = 1.55;
    pose.rElbow = 0.1;
    pose.lHip = 0.32;
    pose.rHip = -0.24;
  } else if (action === "jump") {
    pose.hipY = -env * 135;
    pose.scaleX = 1 - env * 0.08;
    pose.scaleY = 1 + env * 0.12;
    pose.lShoulder = -2.45;
    pose.rShoulder = 2.45;
    pose.lHip = 0.35;
    pose.lKnee = 0.9 * env;
    pose.rHip = -0.2;
  } else if (action === "landing") {
    // Low three-point superhero impact landing!
    const impact = p < 0.6 ? Math.min(1, p / 0.25) : Math.max(0, 1 - (p - 0.6) / 0.4);
    pose.hipY = impact * 42;
    pose.torsoTilt = impact * 0.32;
    pose.scaleX = 1 + impact * 0.14;
    pose.scaleY = 1 - impact * 0.12;
    pose.lShoulder = -0.9;
    pose.lElbow = 0.35;
    pose.rShoulder = 1.4;
    pose.rElbow = -1.1;
    pose.lHip = 0.55 * impact + 0.14;
    pose.lKnee = 0.85 * impact;
    pose.rHip = -0.45 * impact - 0.14;
    pose.rKnee = -0.75 * impact;
  } else if (action === "victory_dance") {
    const b = t * 9;
    pose.hipY = -Math.abs(Math.sin(b)) * 28;
    pose.torsoTilt = Math.sin(b * 0.5) * 0.15;
    pose.headRot = Math.sin(b) * 0.14;
    pose.lShoulder = -2.4 + Math.sin(b) * 0.35;
    pose.rShoulder = 2.4 - Math.sin(b) * 0.35;
    pose.lHip = 0.2 + Math.max(0, Math.sin(b)) * 0.45;
    pose.lKnee = Math.max(0, Math.sin(b)) * 0.7;
    pose.rHip = -0.2 - Math.max(0, -Math.sin(b)) * 0.45;
    pose.rKnee = -Math.max(0, -Math.sin(b)) * 0.7;
  }
}

export function drawHeroStageBackground(ctx, w, h, timeSec, snap, costume) {
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, "#0b0724");
  bg.addColorStop(0.58, "#2e1065");
  bg.addColorStop(1, "#1e1b4b");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Comic city skyline silhouettes
  ctx.fillStyle = "#110a2e";
  const buildings = [
    [0, 320, 72, 220], [68, 270, 64, 270], [128, 340, 58, 200],
    [540, 290, 66, 250], [600, 240, 62, 300], [656, 315, 70, 225],
  ];
  for (const [bx, by, bw, bh] of buildings) {
    ctx.fillRect(bx, by, bw, bh);
    ctx.fillStyle = "rgba(250, 204, 21, 0.38)";
    for (let wy = by + 16; wy < h - 120; wy += 24) {
      for (let wx = bx + 12; wx < bx + bw - 14; wx += 18) {
        if ((wx + wy) % 3 !== 0) ctx.fillRect(wx, wy, 8, 12);
      }
    }
    ctx.fillStyle = "#110a2e";
  }

  // Dramatic sky hero spotlights
  const beamCol = costume?.accent || "#22d3ee";
  for (const side of [0.22, 0.78]) {
    ctx.save();
    ctx.translate(w * side, h * 0.78);
    ctx.rotate(Math.sin(timeSec * 1.3 + side * 5) * 0.25);
    const beam = ctx.createLinearGradient(0, 0, 0, -h);
    beam.addColorStop(0, `${beamCol}44`);
    beam.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(-24, 0);
    ctx.lineTo(24, 0);
    ctx.lineTo(130, -h);
    ctx.lineTo(-130, -h);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Rooftop ledge floor
  ctx.fillStyle = "#1e293b";
  ctx.fillRect(0, h * 0.78, w, h * 0.22);
  ctx.fillStyle = "#facc15";
  ctx.fillRect(0, h * 0.78, w, 6);
}

export function drawHeroEffects(ctx, w, h, snap, costume, centerX, hipBaseY, timeSec) {
  if (snap.currentState !== "HERO_ACTION") return;
  const action = snap.heroAction;
  const p = Math.min(1, (snap.heroTimer || 0) / Math.max(0.2, snap.heroDuration || 1.4));

  if (action === "power_blast") {
    const beamCol = costume?.accent || "#22d3ee";
    const radius = 34 + Math.sin(p * Math.PI) * 140;
    ctx.save();
    ctx.globalAlpha = Math.sin(p * Math.PI);
    const grad = ctx.createRadialGradient(centerX, hipBaseY - 40, 10, centerX, hipBaseY - 40, radius);
    grad.addColorStop(0, "#ffffff");
    grad.addColorStop(0.4, beamCol);
    grad.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(centerX, hipBaseY - 40, radius, 0, Math.PI * 2);
    ctx.fill();

    // Comic lightning bolts radiating outward
    ctx.strokeStyle = "#fde047";
    ctx.lineWidth = 4;
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3 + timeSec * 4;
      ctx.beginPath();
      ctx.moveTo(centerX + Math.cos(a) * 35, hipBaseY - 40 + Math.sin(a) * 35);
      ctx.lineTo(centerX + Math.cos(a + 0.15) * (radius * 0.65), hipBaseY - 40 + Math.sin(a + 0.15) * (radius * 0.65));
      ctx.lineTo(centerX + Math.cos(a) * radius, hipBaseY - 40 + Math.sin(a) * radius);
      ctx.stroke();
    }
    ctx.restore();
  }

  if (action === "landing" && p > 0.2) {
    // Ground shockwave ring
    const ringR = (p - 0.2) * 260;
    ctx.save();
    ctx.globalAlpha = Math.max(0, 1 - (p - 0.2) * 1.3);
    ctx.strokeStyle = "#facc15";
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.ellipse(centerX, h * 0.84, ringR, ringR * 0.24, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}
