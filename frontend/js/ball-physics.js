/**
 * TOON TAMASHA - Cricket Stadium Renderer & Ball Physics Engine
 * Manages 3D-perspective pitch, stumps/bails, bowler run-up, fielders,
 * ball trajectory physics (position, velocity, gravity, boundary detection),
 * timing sweet-spot ring, and sixer fireworks.
 */

const INK = "#140928";

export class CricketArenaEngine {
  constructor() {
    this.phase = "idle"; // 'idle' | 'runup' | 'inbound' | 'hit_flight' | 'missed' | 'finished'
    this.paused = false;

    this.runupProgress = 0;
    this.ballProgress = 0; // 0 (bowler release) -> 1.0 (past stumps)
    this.ballSpeed = 0.78; // normalized pitch progress per second
    this.lineOffset = 0; // -0.24..+0.24 horizontal pitch line

    // 3D-projected hit trajectory
    this.hitPos = { x: 0, y: 0, z: 0 };
    this.hitVel = { vx: 0, vy: 0, vz: 0 };
    this.hitElapsed = 0;
    this.hasSwung = false;

    this.stumpsBroken = false;
    this.stumpScatter = [
      { dx: -14, dy: -22, rot: -0.6 },
      { dx: 6, dy: -34, rot: 0.35 },
      { dx: 22, dy: -16, rot: 0.85 },
    ];
    this.crowdExcitedTimer = 0;
    this.fireworks = [];
    this.bannerOverlay = "";
    this.bannerColor = "#facc15";

    this.fielders = [
      { x: 0.16, y: 0.45, color: "#f97316" },
      { x: 0.32, y: 0.38, color: "#f97316" },
      { x: 0.68, y: 0.38, color: "#f97316" },
      { x: 0.84, y: 0.45, color: "#f97316" },
    ];
  }

  getPuppetAnchor(w, h) {
    return {
      x: w * 0.42,
      hipY: h * 0.65,
      groundY: h * 0.87,
      scale: 0.88,
    };
  }

  startDelivery({ lineOffset = null, speed = null } = {}) {
    this.phase = "runup";
    this.paused = false;
    this.runupProgress = 0;
    this.ballProgress = 0;
    this.hasSwung = false;
    this.stumpsBroken = false;
    this.bannerOverlay = "";
    this.lineOffset = lineOffset ?? (Math.random() - 0.5) * 0.34;
    this.ballSpeed = speed ?? 0.72 + Math.random() * 0.18;
    return { lineOffset: this.lineOffset, speed: this.ballSpeed };
  }

  launchHitBall({ speed, loft, angleDeg, event }) {
    this.hasSwung = true;
    if (event === "BOWLED" || event === "MISS") {
      this.phase = "missed";
      if (event === "BOWLED") {
        this.stumpsBroken = true;
        this.bannerOverlay = "BOWLED!";
        this.bannerColor = "#ef4444";
      } else {
        this.bannerOverlay = "MISSED!";
        this.bannerColor = "#fb923c";
      }
      return;
    }

    this.phase = "hit_flight";
    this.hitElapsed = 0;
    this.hitPos = { x: 0.46, y: 0.72, z: 18 };
    const rad = (angleDeg * Math.PI) / 180;
    const horiz = 0.32 * speed;
    this.hitVel = {
      vx: Math.sin(rad) * horiz,
      vy: -Math.cos(rad) * horiz * 0.75,
      vz: 180 + loft * 360,
    };

    if (event === "SIX") {
      this.bannerOverlay = "SIX!!";
      this.bannerColor = "#facc15";
      this.crowdExcitedTimer = 2.6;
      this._spawnFireworks();
    } else if (event === "FOUR") {
      this.bannerOverlay = "FOUR!";
      this.bannerColor = "#22d3ee";
      this.crowdExcitedTimer = 1.8;
    } else if (event === "DROPPED") {
      this.bannerOverlay = "DROPPED CATCH!";
      this.bannerColor = "#ec4899";
    } else if (event === "OUT") {
      this.bannerOverlay = "OUT!";
      this.bannerColor = "#ef4444";
    } else if (event === "RUNS") {
      this.bannerOverlay = "GOOD SHOT!";
      this.bannerColor = "#4ade80";
    } else {
      this.bannerOverlay = "DOT BALL";
      this.bannerColor = "#cbd5e1";
    }
  }

  _spawnFireworks() {
    const colors = ["#facc15", "#22d3ee", "#ec4899", "#4ade80", "#f97316"];
    this.fireworks = [];
    for (let burst = 0; burst < 4; burst++) {
      const cx = 0.2 + burst * 0.2;
      const cy = 0.16 + (burst % 2) * 0.08;
      for (let i = 0; i < 16; i++) {
        const a = (i * Math.PI * 2) / 16;
        const spd = 0.08 + (i % 3) * 0.05;
        this.fireworks.push({
          x: cx,
          y: cy,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          life: 1.5,
          color: colors[(burst + i) % colors.length],
        });
      }
    }
  }

  step(dt, { onPassedCrease, onFlightDone }) {
    if (this.paused) return;

    if (this.crowdExcitedTimer > 0) {
      this.crowdExcitedTimer = Math.max(0, this.crowdExcitedTimer - dt);
    }

    this.fireworks = this.fireworks
      .map((f) => ({
        ...f,
        x: f.x + f.vx * dt,
        y: f.y + f.vy * dt + 0.06 * dt,
        life: f.life - dt,
      }))
      .filter((f) => f.life > 0);

    if (this.phase === "runup") {
      this.runupProgress += dt * 1.45;
      if (this.runupProgress >= 1.0) {
        this.runupProgress = 1.0;
        this.phase = "inbound";
      }
    } else if (this.phase === "inbound") {
      this.ballProgress += dt * this.ballSpeed;
      if (this.ballProgress >= 1.0 && !this.hasSwung) {
        this.phase = "missed";
        if (typeof onPassedCrease === "function") {
          onPassedCrease({ lineOffset: this.lineOffset });
        }
      }
    } else if (this.phase === "hit_flight") {
      this.hitElapsed += dt;
      this.hitPos.x += this.hitVel.vx * dt;
      this.hitPos.y += this.hitVel.vy * dt;
      this.hitPos.z += this.hitVel.vz * dt;
      this.hitVel.vz -= 520 * dt; // Gravity

      if (this.hitPos.z <= 0) {
        this.hitPos.z = 0;
        this.hitVel.vz = Math.abs(this.hitVel.vz) * 0.42;
        this.hitVel.vx *= 0.85;
        this.hitVel.vy *= 0.85;
      }

      if (
        this.hitElapsed > 1.35 ||
        this.hitPos.y < 0.06 ||
        this.hitPos.x < -0.05 ||
        this.hitPos.x > 1.05
      ) {
        this.phase = "finished";
        if (typeof onFlightDone === "function") {
          onFlightDone();
        }
      }
    }
  }

  drawBackground(ctx, w, h, timeSec) {
    // Night/twilight stadium sky + floodlights
    const sky = ctx.createLinearGradient(0, 0, 0, h * 0.44);
    sky.addColorStop(0, "#0f172a");
    sky.addColorStop(1, "#1e3a8a");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h * 0.44);

    // Floodlight towers
    for (const fx of [w * 0.12, w * 0.88]) {
      ctx.fillStyle = "#334155";
      ctx.fillRect(fx - 6, 36, 12, h * 0.25);
      ctx.fillStyle = "#fde047";
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(fx - 28, 16, 56, 26, 8);
      ctx.fill();
      ctx.stroke();

      // Floodlight glow cone
      ctx.fillStyle = "rgba(254, 240, 138, 0.10)";
      ctx.beginPath();
      ctx.moveTo(fx - 20, 42);
      ctx.lineTo(fx + 20, 42);
      ctx.lineTo(fx + (fx < w * 0.5 ? 240 : 120), h * 0.72);
      ctx.lineTo(fx - (fx < w * 0.5 ? 120 : 240), h * 0.72);
      ctx.closePath();
      ctx.fill();
    }

    // Stadium tiered stands & animated audience
    ctx.fillStyle = "#312e81";
    ctx.fillRect(0, h * 0.24, w, h * 0.16);
    const cheer = this.crowdExcitedTimer > 0;
    const crowdColors = ["#facc15", "#22d3ee", "#ec4899", "#fb923c", "#a855f7"];
    for (let i = 0; i < 42; i++) {
      const cx = (i + 0.5) * (w / 42);
      const bounce = cheer ? Math.abs(Math.sin(timeSec * 14 + i)) * 9 : Math.sin(timeSec * 2 + i) * 1.5;
      ctx.fillStyle = crowdColors[i % crowdColors.length];
      ctx.beginPath();
      ctx.arc(cx, h * 0.30 - bounce, 5.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Ad boards around stadium boundary
    ctx.fillStyle = "#7c3aed";
    ctx.fillRect(0, h * 0.36, w, 24);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.5;
    ctx.strokeRect(0, h * 0.36, w, 24);
    ctx.fillStyle = "#fde047";
    ctx.font = "800 12px Trebuchet MS, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("TOON TAMASHA CRICKET LEAGUE  •  TECH CONNECT STADIUM  •  HIT BIG SIXES!", w * 0.5, h * 0.36 + 16);

    // Lush green outfield
    const grass = ctx.createLinearGradient(0, h * 0.4, 0, h);
    grass.addColorStop(0, "#15803d");
    grass.addColorStop(0.55, "#16a34a");
    grass.addColorStop(1, "#14532d");
    ctx.fillStyle = grass;
    ctx.fillRect(0, h * 0.4, w, h * 0.6);

    // White oval boundary rope
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.ellipse(w * 0.5, h * 0.62, w * 0.46, h * 0.20, 0, Math.PI, Math.PI * 2);
    ctx.stroke();

    // Central cricket pitch trapezoid (perspective from bowler end -> batsman crease)
    ctx.fillStyle = "#eab308";
    ctx.strokeStyle = "#a16207";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(w * 0.46, h * 0.43);
    ctx.lineTo(w * 0.56, h * 0.43);
    ctx.lineTo(w * 0.66, h * 0.94);
    ctx.lineTo(w * 0.36, h * 0.94);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // White popping & bowling creases
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(w * 0.45, h * 0.46);
    ctx.lineTo(w * 0.57, h * 0.46);
    ctx.moveTo(w * 0.39, h * 0.82);
    ctx.lineTo(w * 0.63, h * 0.82);
    ctx.stroke();

    // Far-end stumps & fielders
    this._drawStumps(ctx, w * 0.51, h * 0.43, 0.52, false);
    this._drawFielders(ctx, w, h, timeSec);
    this._drawBowler(ctx, w, h, timeSec);

    // Batting-end wooden stumps behind the cartoon batsman
    this._drawStumps(ctx, w * 0.53, h * 0.84, 1.0, this.stumpsBroken);
  }

  _drawStumps(ctx, cx, baseY, scale, broken) {
    ctx.save();
    ctx.translate(cx, baseY);
    ctx.scale(scale, scale);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.5;

    for (let i = -1; i <= 1; i++) {
      ctx.save();
      const sx = i * 11;
      if (broken) {
        const sc = this.stumpScatter[i + 1];
        ctx.translate(sx + sc.dx, sc.dy);
        ctx.rotate(sc.rot);
      } else {
        ctx.translate(sx, 0);
      }
      ctx.fillStyle = "#fef08a";
      ctx.fillRect(-3, -52, 6, 52);
      ctx.strokeRect(-3, -52, 6, 52);
      ctx.restore();
    }
    if (!broken) {
      // Bails on top
      ctx.fillStyle = "#f97316";
      ctx.fillRect(-13, -56, 12, 4);
      ctx.fillRect(1, -56, 12, 4);
    }
    ctx.restore();
  }

  _drawFielders(ctx, w, h, timeSec) {
    for (let i = 0; i < this.fielders.length; i++) {
      const f = this.fielders[i];
      const fx = f.x * w + (this.phase === "hit_flight" ? Math.sin(timeSec * 8 + i) * 14 : 0);
      const fy = f.y * h;
      ctx.save();
      ctx.fillStyle = "rgba(0,0,0,0.3)";
      ctx.beginPath();
      ctx.ellipse(fx, fy + 16, 10, 4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = f.color;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(fx - 7, fy - 4, 14, 18, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#fde68a";
      ctx.beginPath();
      ctx.arc(fx, fy - 9, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  _drawBowler(ctx, w, h, timeSec) {
    const runOffset = this.phase === "runup" ? this.runupProgress * 22 : this.phase === "inbound" ? 22 : 0;
    const bx = w * 0.51;
    const by = h * 0.41 + runOffset;
    const armSwing = this.phase === "runup" ? Math.sin(timeSec * 16) * 0.9 : 0;

    ctx.save();
    ctx.translate(bx, by);
    ctx.fillStyle = "#ef4444";
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(-9, -6, 18, 22, 6);
    ctx.fill();
    ctx.stroke();
    ctx.save();
    ctx.rotate(armSwing);
    ctx.fillRect(-13, -4, 5, 14);
    ctx.restore();
    ctx.fillStyle = "#fde68a";
    ctx.beginPath();
    ctx.arc(0, -13, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  drawForeground(ctx, w, h) {
    // 1. Incoming cricket ball & visible timing sweet-spot ring
    if (this.phase === "inbound") {
      const p = this.ballProgress;
      // Sweet spot indicator ring right in the hitting zone!
      const zoneX = w * (0.51 + this.lineOffset * 0.25);
      const zoneY = h * 0.77;
      const inPerfect = Math.abs(p - 0.84) <= 0.055;
      const inGood = Math.abs(p - 0.84) <= 0.125;

      ctx.save();
      ctx.strokeStyle = inPerfect ? "#22c55e" : inGood ? "#22d3ee" : "#facc15";
      ctx.lineWidth = inPerfect ? 5 : 3;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.ellipse(zoneX, zoneY, 34, 15, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.font = "800 11px Trebuchet MS, sans-serif";
      ctx.fillStyle = inPerfect ? "#4ade80" : "#fde047";
      ctx.textAlign = "center";
      ctx.fillText(inPerfect ? "HIT NOW!" : "TIMING ZONE", zoneX, zoneY + 28);
      ctx.restore();

      // Ball path with realistic pitch bounce at p = 0.56
      const bx = w * (0.51 + this.lineOffset * p * 0.30);
      const groundY = h * (0.44 + p * 0.42);
      const bounceArc = p < 0.56 ? Math.sin((p / 0.56) * Math.PI) * 26 : Math.sin(((p - 0.56) / 0.44) * Math.PI) * 18;
      const radius = 5 + p * 8.5;

      // Shadow + red leather cricket ball
      ctx.save();
      ctx.fillStyle = "rgba(0,0,0,0.35)";
      ctx.beginPath();
      ctx.ellipse(bx, groundY + 4, radius * 0.9, radius * 0.4, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#dc2626";
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(bx, groundY - bounceArc, radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(bx - radius * 0.3, groundY - bounceArc - radius * 0.3, radius * 0.22, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 2. Outbound hit cricket ball flight trajectory
    if (this.phase === "hit_flight") {
      const bx = this.hitPos.x * w;
      const groundY = this.hitPos.y * h;
      const by = groundY - this.hitPos.z * 0.65;
      const radius = Math.max(4, 12 - this.hitElapsed * 4.5);

      ctx.save();
      ctx.fillStyle = "rgba(0,0,0,0.32)";
      ctx.beginPath();
      ctx.ellipse(bx, groundY, radius, radius * 0.4, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#dc2626";
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(bx, by, radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // 3. Fireworks for SIXES!
    for (const f of this.fireworks) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, f.life);
      ctx.fillStyle = f.color;
      ctx.beginPath();
      ctx.arc(f.x * w, f.y * h, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 4. Big Animated Outcome Callout (FOUR! / SIX!! / BOWLED!)
    if (this.bannerOverlay) {
      ctx.save();
      ctx.fillStyle = "rgba(18, 8, 38, 0.85)";
      ctx.strokeStyle = this.bannerColor;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.roundRect(w * 0.28, 18, w * 0.44, 48, 14);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = this.bannerColor;
      ctx.font = "900 24px Trebuchet MS, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(this.bannerOverlay, w * 0.5, 43);
      ctx.restore();
    }
  }
}
