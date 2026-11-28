/**
 * TOON TAMASHA - Modular Full-Body Costume & Gear Layer Renderer
 * Renders separated layers (cape, legs/boots/pads, arms/gloves/props, torso armour/emblem,
 * neck/collar, open-face head accessories, and comic energy effects) onto the shared puppet.
 */

const INK = "#140928";

export function drawCapeLayer(ctx, costume, pose, timeSec, snap) {
  if (!costume.hasCape) return;
  const swoosh =
    snap.currentState === "HERO_ACTION" && snap.heroAction === "cape_swoosh"
      ? Math.sin(timeSec * 14) * 42
      : Math.sin(timeSec * 3.8) * 14;
  const lift = Math.max(0, -pose.hipY * 0.6) + (snap.heroAction === "jump" ? 28 : 0);

  ctx.save();
  ctx.rotate(pose.torsoTilt * 0.7);
  ctx.fillStyle = costume.capeColor || "#dc2626";
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4;

  ctx.beginPath();
  ctx.moveTo(-40, -76);
  ctx.quadraticCurveTo(-78 - Math.abs(swoosh) * 0.5, 10 - lift * 0.4, -74 + swoosh, 104 - lift);
  if (costume.id === "dark_night") {
    // Scalloped bat-wing hem
    ctx.quadraticCurveTo(-36 + swoosh * 0.5, 86 - lift, 0 + swoosh * 0.3, 110 - lift);
    ctx.quadraticCurveTo(36 + swoosh * 0.5, 86 - lift, 74 + swoosh, 104 - lift);
  } else {
    ctx.quadraticCurveTo(0 + swoosh * 0.4, 118 - lift, 74 + swoosh, 104 - lift);
  }
  ctx.quadraticCurveTo(78 + Math.abs(swoosh) * 0.5, 10 - lift * 0.4, 40, -76);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

export function drawLegLayer(ctx, hipX, hipY, hipAngle, kneeAngle, costume, side) {
  ctx.save();
  ctx.translate(hipX, hipY);
  ctx.rotate(hipAngle);

  const ms = costume.muscleScale || 1;
  const legW = Math.round(26 * Math.min(1.16, ms));
  const pantsColor = costume.isCricket && !costume.isSuperhero ? "#f8fafc" : costume.pants;

  // Upper leg / trousers
  ctx.fillStyle = pantsColor;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(-legW / 2, 0, legW, 48, 12);
  ctx.fill();
  ctx.stroke();

  // Ripped hem on Green Giant shorts
  if (costume.id === "green_giant") {
    ctx.fillStyle = costume.skin;
    ctx.fillRect(-legW / 2 + 2, 34, legW - 4, 14);
  }

  // Knee pivot -> shin / cricket batting pad / superhero boot
  ctx.translate(0, 42);
  ctx.rotate(kneeAngle);

  if (costume.isCricket) {
    // Crisp white & team-accented batting pads!
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.roundRect(-15, -4, 30, 50, 10);
    ctx.fill();
    ctx.stroke();
    // Pad knee roll & vertical ridges
    ctx.fillStyle = costume.cricketJerseyColor || "#1d4ed8";
    ctx.fillRect(-13, 8, 26, 6);
    ctx.fillRect(-13, 28, 26, 5);
    ctx.strokeRect(-13, 8, 26, 6);
  } else {
    const isBoot = costume.bootStyle === "metal" || costume.bootStyle === "stealth";
    ctx.fillStyle = isBoot ? costume.shoes : pantsColor;
    ctx.beginPath();
    ctx.roundRect(-12, 0, 24, 46, 10);
    ctx.fill();
    ctx.stroke();

    if (isBoot) {
      ctx.fillStyle = costume.secondary || "#facc15";
      ctx.fillRect(-12, 2, 24, 7);
      ctx.strokeRect(-12, 2, 24, 7);
    }
  }

  // Shoe / Boot foot
  ctx.translate(side * 6, 44);
  if (costume.bootStyle === "giant") {
    ctx.fillStyle = costume.skin;
    ctx.beginPath();
    ctx.ellipse(0, 8, 24, 14, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.fillStyle = costume.isCricket ? "#ffffff" : costume.shoes;
    ctx.beginPath();
    ctx.ellipse(0, 8, 22, 13, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = costume.isCricket ? (costume.cricketJerseyColor || "#1d4ed8") : "#ffffff";
    ctx.beginPath();
    ctx.roundRect(-18, 13, 36, 6, 3);
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();
}

export function drawArmLayer(ctx, shX, shY, shoulderAngle, elbowAngle, costume, opts) {
  const { isBoxing, hasMic, hasBat, side } = opts;
  const ms = costume.muscleScale || 1;
  const sleeveW = Math.round(22 * Math.min(1.22, ms));

  ctx.save();
  ctx.translate(shX, shY);
  ctx.rotate(shoulderAngle);

  // Upper arm / shoulder pad / sleeve
  const sleeveColor = costume.isCricket && !costume.isSuperhero ? costume.cricketJerseyColor : costume.primary;
  ctx.fillStyle = sleeveColor;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(-sleeveW / 2, 0, sleeveW, 46, 11);
  ctx.fill();
  ctx.stroke();

  if (costume.armorStyle === "plate" || costume.armorStyle === "titan" || costume.armorStyle === "mech") {
    ctx.fillStyle = costume.secondary;
    ctx.beginPath();
    ctx.ellipse(0, 4, sleeveW * 0.72, 11, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Forearm
  ctx.translate(0, 40);
  ctx.rotate(elbowAngle);
  const forearmColor =
    costume.armorStyle === "mech" || costume.armorStyle === "web" || costume.armorStyle === "tactical"
      ? costume.secondary
      : costume.skin;
  ctx.fillStyle = forearmColor;
  ctx.beginPath();
  ctx.roundRect(-9 * Math.min(1.18, ms), 0, 18 * Math.min(1.18, ms), 42, 9);
  ctx.fill();
  ctx.stroke();

  // Hand / Glove / Gauntlet / Prop
  ctx.translate(0, 42);
  if (isBoxing) {
    ctx.fillStyle = side < 0 ? "#ef4444" : "#22d3ee";
    ctx.beginPath();
    ctx.ellipse(0, 6, 20, 17, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#facc15";
    ctx.fillRect(-10, -6, 20, 8);
    ctx.strokeRect(-10, -6, 20, 8);
  } else if (costume.isCricket) {
    // Padded white & team-accented batting glove
    ctx.fillStyle = "#f8fafc";
    ctx.beginPath();
    ctx.ellipse(0, 5, 15, 14, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = costume.cricketJerseyColor || "#1d4ed8";
    ctx.fillRect(-10, -4, 20, 7);
    ctx.strokeRect(-10, -4, 20, 7);
  } else if (costume.gloveStyle === "giant") {
    ctx.fillStyle = costume.skin;
    ctx.beginPath();
    ctx.ellipse(0, 8, 22, 19, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (costume.gloveStyle === "gauntlet" && side > 0) {
    // Gold Cosmic Gauntlet with colorful power gems
    ctx.fillStyle = "#facc15";
    ctx.beginPath();
    ctx.roundRect(-16, -8, 32, 30, 10);
    ctx.fill();
    ctx.stroke();
    const gems = ["#ef4444", "#3b82f6", "#22c55e", "#a855f7"];
    gems.forEach((gc, idx) => {
      ctx.fillStyle = gc;
      ctx.beginPath();
      ctx.arc(-9 + idx * 6, 6, 3.2, 0, Math.PI * 2);
      ctx.fill();
    });
  } else {
    const gloveColor =
      costume.gloveStyle === "armoured" || costume.gloveStyle === "tactical" || costume.gloveStyle === "web" || costume.gloveStyle === "stealth"
        ? costume.secondary
        : "#ffffff";
    ctx.fillStyle = gloveColor;
    ctx.beginPath();
    ctx.arc(0, 5, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Held Props (Mic, Bat, Hammer, Shield)
  if (hasMic) {
    ctx.save();
    ctx.rotate(-0.45);
    ctx.fillStyle = "#1e293b";
    ctx.fillRect(-4, -36, 8, 34);
    ctx.strokeRect(-4, -36, 8, 34);
    ctx.fillStyle = "#e2e8f0";
    ctx.beginPath();
    ctx.arc(0, -42, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  } else if (hasBat) {
    drawCricketBatProp(ctx);
  } else if (costume.prop === "hammer" && side > 0) {
    drawThunderHammerProp(ctx);
  } else if (costume.prop === "shield" && side < 0) {
    drawStarShieldProp(ctx);
  }

  ctx.restore();
}

function drawCricketBatProp(ctx) {
  ctx.save();
  ctx.rotate(0.28);
  // Bat grip handle
  ctx.fillStyle = "#22d3ee";
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.roundRect(-5, -8, 10, 34, 4);
  ctx.fill();
  ctx.stroke();
  // Willow blade
  ctx.fillStyle = "#fde68a";
  ctx.beginPath();
  ctx.roundRect(-13, 24, 26, 86, 6);
  ctx.fill();
  ctx.stroke();
  // Bat center spine & decal stripe
  ctx.fillStyle = "#ef4444";
  ctx.fillRect(-9, 44, 18, 12);
  ctx.strokeStyle = "#d97706";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, 28);
  ctx.lineTo(0, 102);
  ctx.stroke();
  ctx.restore();
}

function drawThunderHammerProp(ctx) {
  ctx.save();
  ctx.rotate(-0.2);
  ctx.fillStyle = "#92400e";
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3.5;
  ctx.fillRect(-4, -44, 8, 48);
  ctx.strokeRect(-4, -44, 8, 48);
  ctx.fillStyle = "#cbd5e1";
  ctx.beginPath();
  ctx.roundRect(-24, -70, 48, 28, 6);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#38bdf8";
  ctx.fillRect(-16, -60, 32, 8);
  ctx.restore();
}

function drawStarShieldProp(ctx) {
  ctx.save();
  ctx.fillStyle = "#ef4444";
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(0, 4, 34, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.arc(0, 4, 24, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#1d4ed8";
  ctx.beginPath();
  ctx.arc(0, 4, 15, 0, Math.PI * 2);
  ctx.fill();

  drawStarShape(ctx, 0, 4, 11, "#ffffff");
  ctx.restore();
}

export function drawTorsoLayer(ctx, costume) {
  ctx.save();
  const ms = costume.muscleScale || 1;
  const w = Math.round(96 * Math.min(1.16, ms));
  const halfW = w / 2;

  const torsoColor =
    costume.isCricket && !costume.isSuperhero ? costume.cricketJerseyColor : costume.primary;

  ctx.fillStyle = torsoColor;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.roundRect(-halfW, -82, w, 108, 28);
  ctx.fill();
  ctx.stroke();

  if (costume.isCricket) {
    // Cricket collar, jersey V-stripe & chest badge
    ctx.fillStyle = "#facc15";
    ctx.beginPath();
    ctx.moveTo(-20, -82);
    ctx.lineTo(0, -56);
    ctx.lineTo(20, -82);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "rgba(255,255,255,0.92)";
    ctx.font = "900 13px Trebuchet MS, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("TOON XI", 0, -26);
  } else if (costume.armorStyle === "muscle") {
    // Muscular chest contour lines
    ctx.strokeStyle = "#14532d";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-34, -44);
    ctx.quadraticCurveTo(-16, -34, -2, -46);
    ctx.moveTo(34, -44);
    ctx.quadraticCurveTo(16, -34, 2, -46);
    ctx.stroke();
  } else if (costume.armorStyle === "plate") {
    // Silver Nordic armor discs
    ctx.fillStyle = costume.secondary;
    for (const dx of [-22, 22]) {
      ctx.beginPath();
      ctx.arc(dx, -48, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.fillRect(-halfW, 0, w, 14);
    ctx.strokeRect(-halfW, 0, w, 14);
  } else if (costume.armorStyle === "mech") {
    // Gold mech plates + glowing cyan chest core
    ctx.fillStyle = costume.secondary;
    ctx.beginPath();
    ctx.roundRect(-34, -72, 68, 56, 16);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#22d3ee";
    ctx.beginPath();
    ctx.arc(0, -44, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (costume.armorStyle === "web") {
    // Blue side panels + subtle radial web lines
    ctx.fillStyle = costume.secondary;
    ctx.fillRect(-halfW + 2, -26, 18, 46);
    ctx.fillRect(halfW - 20, -26, 18, 46);
    ctx.strokeStyle = "rgba(20,9,40,0.45)";
    ctx.lineWidth = 2;
    for (const ang of [-0.6, 0, 0.6]) {
      ctx.beginPath();
      ctx.moveTo(0, -44);
      ctx.lineTo(Math.sin(ang) * 40, -44 + Math.cos(ang) * 42);
      ctx.stroke();
    }
  } else if (costume.armorStyle === "stealth") {
    // Gold utility belt & tactical wing emblem
    ctx.fillStyle = "#facc15";
    ctx.fillRect(-halfW, 2, w, 16);
    ctx.strokeRect(-halfW, 2, w, 16);
    drawWingEmblem(ctx, 0, -42, "#facc15");
  } else if (costume.armorStyle === "tactical" || costume.armorStyle === "titan") {
    // Tactical stripes or Titan chest plate + emblem
    ctx.fillStyle = costume.secondary;
    ctx.fillRect(-halfW, -10, w, 14);
    ctx.strokeRect(-halfW, -10, w, 14);
    drawEmblem(ctx, costume.emblem, 0, -44, costume.secondary, costume.accent);
  } else if (costume.armorStyle === "kurta") {
    ctx.fillStyle = costume.secondary;
    ctx.fillRect(-14, -76, 28, 92);
    ctx.strokeRect(-14, -76, 28, 92);
  } else if (costume.armorStyle === "disco") {
    ctx.fillStyle = costume.secondary;
    ctx.beginPath();
    ctx.moveTo(-26, -80);
    ctx.lineTo(0, -34);
    ctx.lineTo(26, -80);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (costume.armorStyle === "boxer") {
    ctx.fillStyle = costume.secondary;
    ctx.fillRect(-halfW, 4, w, 20);
    ctx.strokeRect(-halfW, 4, w, 20);
    ctx.fillStyle = "#ec4899";
    ctx.beginPath();
    ctx.arc(0, 14, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.fillStyle = costume.secondary;
    ctx.fillRect(-6, -80, 12, 102);
    ctx.fillStyle = costume.accent;
    ctx.beginPath();
    ctx.arc(0, -32, 17, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();
}

function drawEmblem(ctx, emblem, x, y, primary, accent) {
  if (!emblem || emblem === "none") return;
  if (emblem === "star") {
    drawStarShape(ctx, x, y, 16, primary);
  } else if (emblem === "bolt") {
    ctx.fillStyle = primary;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(x + 4, y - 18);
    ctx.lineTo(x - 10, y + 2);
    ctx.lineTo(x + 1, y + 2);
    ctx.lineTo(x - 5, y + 18);
    ctx.lineTo(x + 12, y - 4);
    ctx.lineTo(x + 1, y - 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (emblem === "core") {
    ctx.fillStyle = accent || "#22d3ee";
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(x, y, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (emblem === "wing") {
    drawWingEmblem(ctx, x, y, primary);
  } else {
    // Shield / Cosmic Crest
    ctx.fillStyle = primary;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x - 16, y - 12);
    ctx.lineTo(x + 16, y - 12);
    ctx.lineTo(x + 12, y + 6);
    ctx.lineTo(x, y + 16);
    ctx.lineTo(x - 12, y + 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
}

function drawWingEmblem(ctx, x, y, color) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.ellipse(x, y, 24, 12, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.moveTo(x - 18, y);
  ctx.lineTo(x - 6, y - 7);
  ctx.lineTo(x, y - 2);
  ctx.lineTo(x + 6, y - 7);
  ctx.lineTo(x + 18, y);
  ctx.lineTo(x, y + 7);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawStarShape(ctx, x, y, radius, color) {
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

export function drawOpenFaceAccessoryLayer(ctx, accessory, rx, ry, costume) {
  if (!accessory || accessory === "none") return;
  ctx.save();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3.5;

  if (accessory === "cricket_helmet") {
    // Open-face cricket helmet shell + sun peak brim (face remains 100% uncovered!)
    ctx.fillStyle = costume.cricketJerseyColor || "#1d4ed8";
    ctx.beginPath();
    ctx.ellipse(0, -ry + 18, rx + 5, 32, 0, Math.PI, 0);
    ctx.fill();
    ctx.stroke();
    // Visor peak above forehead
    ctx.fillStyle = "#facc15";
    ctx.beginPath();
    ctx.ellipse(0, -ry + 24, rx + 10, 8, 0, Math.PI, 0);
    ctx.fill();
    ctx.stroke();
  } else if (accessory === "cricket_cap") {
    ctx.fillStyle = costume.cricketJerseyColor || "#1d4ed8";
    ctx.beginPath();
    ctx.ellipse(0, -ry + 16, rx + 2, 24, 0, Math.PI, 0);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#ef4444";
    ctx.fillRect(-rx * 0.65, -ry + 14, rx * 1.45, 9);
    ctx.strokeRect(-rx * 0.65, -ry + 14, rx * 1.45, 9);
  } else if (accessory === "hero_cowl") {
    // Open-face Dark Night cowl brow + pointed bat ears
    ctx.fillStyle = "#0f172a";
    ctx.beginPath();
    ctx.moveTo(-rx + 4, -ry + 26);
    ctx.lineTo(-rx + 12, -ry - 24);
    ctx.lineTo(-22, -ry + 6);
    ctx.lineTo(22, -ry + 6);
    ctx.lineTo(rx - 12, -ry - 24);
    ctx.lineTo(rx - 4, -ry + 26);
    ctx.quadraticCurveTo(0, -ry + 12, -rx + 4, -ry + 26);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (accessory === "hero_visor" || accessory === "hero_helmet" || accessory === "hero_helmet_open") {
    // Open-face metallic tech helmet crest framing forehead & ears only
    ctx.fillStyle = costume.primary || "#dc2626";
    ctx.beginPath();
    ctx.ellipse(0, -ry + 16, rx + 4, 24, 0, Math.PI, 0);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = costume.secondary || "#facc15";
    ctx.beginPath();
    ctx.roundRect(-24, -ry - 4, 48, 16, 6);
    ctx.fill();
    ctx.stroke();
  } else if (accessory === "hero_crown") {
    ctx.fillStyle = costume.secondary || "#facc15";
    ctx.beginPath();
    ctx.moveTo(-36, -ry + 14);
    ctx.lineTo(-42, -ry - 22);
    ctx.lineTo(-14, -ry - 2);
    ctx.lineTo(0, -ry - 28);
    ctx.lineTo(14, -ry - 2);
    ctx.lineTo(42, -ry - 22);
    ctx.lineTo(36, -ry + 14);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (accessory === "hero_eye_frame") {
    // Sleek open-rim brow trim above forehead (preserves user's actual eyes!)
    ctx.strokeStyle = "#ef4444";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(0, -14, rx + 2, Math.PI * 1.08, Math.PI * 1.92);
    ctx.stroke();
  } else if (accessory === "hero_mask") {
    // Thin forehead hero band with star badge (keeps face 100% clear)
    ctx.fillStyle = costume.secondary || "#facc15";
    ctx.beginPath();
    ctx.roundRect(-rx + 4, -ry + 18, (rx - 4) * 2, 16, 6);
    ctx.fill();
    ctx.stroke();
    drawStarShape(ctx, 0, -ry + 26, 9, "#ef4444");
  } else if (accessory === "crown") {
    ctx.fillStyle = "#facc15";
    ctx.beginPath();
    ctx.moveTo(-28, -ry + 8);
    ctx.lineTo(-32, -ry - 24);
    ctx.lineTo(-12, -ry - 8);
    ctx.lineTo(0, -ry - 32);
    ctx.lineTo(12, -ry - 8);
    ctx.lineTo(32, -ry - 24);
    ctx.lineTo(28, -ry + 8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (accessory === "spiky") {
    ctx.fillStyle = costume.id === "green_giant" ? "#14532d" : "#ec4899";
    ctx.beginPath();
    ctx.moveTo(-42, -ry + 18);
    ctx.lineTo(-30, -ry - 20);
    ctx.lineTo(-10, -ry - 4);
    ctx.lineTo(6, -ry - 28);
    ctx.lineTo(24, -ry - 4);
    ctx.lineTo(42, -ry - 16);
    ctx.lineTo(42, -ry + 18);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (accessory === "headphones") {
    ctx.strokeStyle = "#22d3ee";
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(0, -4, rx + 5, Math.PI, 0);
    ctx.stroke();
    ctx.fillStyle = "#7c3aed";
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.5;
    for (const d of [-1, 1]) {
      ctx.beginPath();
      ctx.roundRect(d * (rx - 2) - 8, -16, 16, 36, 8);
      ctx.fill();
      ctx.stroke();
    }
  } else if (accessory === "turban") {
    ctx.fillStyle = "#f97316";
    ctx.beginPath();
    ctx.ellipse(0, -ry + 14, rx + 4, 28, 0, Math.PI, 0);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#facc15";
    ctx.beginPath();
    ctx.arc(0, -ry + 2, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (accessory === "headband") {
    ctx.fillStyle = "#ef4444";
    ctx.beginPath();
    ctx.roundRect(-rx + 2, -ry + 20, (rx - 2) * 2, 16, 6);
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();
}
