/**
 * TOON TAMASHA - Cricket Shot Catalog, Timing Zones & Batting Pose Choreography
 */

export const CRICKET_SHOTS = {
  cover_drive: {
    id: "cover_drive",
    name: "Cover Drive",
    keyHint: "1",
    power: 1.05,
    loft: 0.28,
    sweetSpot: 0.84,
    azimuthDeg: -38,
    desc: "Classic sweeping boundary drive through the covers",
  },
  pull_shot: {
    id: "pull_shot",
    name: "Pull Shot",
    keyHint: "2",
    power: 1.15,
    loft: 0.48,
    sweetSpot: 0.80,
    azimuthDeg: 48,
    desc: "Cross-bat power whip across the leg side",
  },
  straight_drive: {
    id: "straight_drive",
    name: "Straight Drive",
    keyHint: "3",
    power: 1.08,
    loft: 0.25,
    sweetSpot: 0.85,
    azimuthDeg: 0,
    desc: "Laser-straight punch back past the bowler",
  },
  lofted_shot: {
    id: "lofted_shot",
    name: "Lofted Shot",
    keyHint: "4",
    power: 1.25,
    loft: 0.85,
    sweetSpot: 0.83,
    azimuthDeg: -14,
    desc: "High parabolic sky-launch for maximum sixes",
  },
  helicopter: {
    id: "helicopter",
    name: "Helicopter Shot",
    keyHint: "5",
    power: 1.35,
    loft: 0.94,
    sweetSpot: 0.84,
    azimuthDeg: 28,
    desc: "Exaggerated 360° wrist-whip crowd pleaser!",
  },
  defensive: {
    id: "defensive",
    name: "Defensive Shot",
    keyHint: "6",
    power: 0.45,
    loft: 0.08,
    sweetSpot: 0.85,
    azimuthDeg: 8,
    desc: "Safe solid block protecting the stumps",
  },
};

export const CRICKET_REACTIONS = {
  six: [
    "THAT BALL NEEDS A PASSPORT!",
    "Gone into orbit! Stadium roof alert!",
    "Cartoon muscles = 100% pure power!",
  ],
  four: [
    "CRACK! Right past the diving fielder!",
    "Text-book cartoon timing for FOUR!",
    "That boundary rope never stood a chance!",
  ],
  runs: [
    "Quick singles! Cardio workout complete!",
    "Clean hit into the gap — run, toon, run!",
  ],
  dot: [
    "Dot ball! Fielder got lucky there.",
    "Even the bat is confused.",
  ],
  dropped: [
    "DROPPED CATCH! Fielder needs glasses!",
    "Lucky escape! Thanks, butterfingers!",
  ],
  bowled: [
    "Please don't tell the family.",
    "Timber! Where did the bails fly?!",
    "Duck! That delivery had rocket fuel!",
  ],
};

export function evaluateTimingAndOutcome({ shotId, ballProgress, ballLineOffset, isSwingingEarly }) {
  const shot = CRICKET_SHOTS[shotId] || CRICKET_SHOTS.cover_drive;
  const err = Math.abs(ballProgress - shot.sweetSpot);

  let zone = "very_poor";
  if (err <= 0.055) zone = "perfect";
  else if (err <= 0.125) zone = "good";
  else if (err <= 0.21) zone = "average";
  else if (err <= 0.30) zone = "poor";

  // Defensive shot protects stumps on anything average or better
  if (shot.id === "defensive") {
    if (zone === "perfect" || zone === "good") {
      return { zone, runs: 1, event: "RUNS", isOut: false, speed: 0.72, loft: 0.12, angleDeg: shot.azimuthDeg };
    }
    if (zone === "average") {
      return { zone, runs: 0, event: "DOT", isOut: false, speed: 0.42, loft: 0.08, angleDeg: shot.azimuthDeg };
    }
  }

  if (zone === "perfect") {
    const canSix = shot.loft >= 0.45 || shot.id === "helicopter" || shot.id === "lofted_shot";
    if (canSix) {
      return { zone, runs: 6, event: "SIX", isOut: false, speed: 1.55 * shot.power, loft: shot.loft, angleDeg: shot.azimuthDeg };
    }
    return { zone, runs: 4, event: "FOUR", isOut: false, speed: 1.35 * shot.power, loft: 0.32, angleDeg: shot.azimuthDeg };
  }

  if (zone === "good") {
    if (shot.id === "helicopter" || shot.id === "lofted_shot") {
      return { zone, runs: 4, event: "FOUR", isOut: false, speed: 1.28, loft: 0.52, angleDeg: shot.azimuthDeg };
    }
    return { zone, runs: 4, event: "FOUR", isOut: false, speed: 1.24, loft: 0.26, angleDeg: shot.azimuthDeg };
  }

  if (zone === "average") {
    const runs = err < 0.165 ? 2 : 1;
    const dropped = shot.loft > 0.7 && err > 0.18;
    return {
      zone,
      runs,
      event: dropped ? "DROPPED" : "RUNS",
      isOut: false,
      speed: 0.84,
      loft: shot.loft * 0.65,
      angleDeg: shot.azimuthDeg,
    };
  }

  if (zone === "poor") {
    // Weak mishit: dot ball or caught chance
    const mishitCatch = shot.loft > 0.75 && Math.abs(ballLineOffset) < 0.12 && isSwingingEarly;
    if (mishitCatch) {
      return { zone, runs: 0, event: "OUT", isOut: true, speed: 0.55, loft: 0.78, angleDeg: 10 };
    }
    return { zone, runs: 0, event: "DOT", isOut: false, speed: 0.45, loft: 0.14, angleDeg: shot.azimuthDeg + 18 };
  }

  // Very poor timing or complete swing & miss -> bowled if ball aimed near stumps!
  const hitsStumps = Math.abs(ballLineOffset) < 0.28;
  return {
    zone: "very_poor",
    runs: 0,
    event: hitsStumps ? "BOWLED" : "MISS",
    isOut: hitsStumps,
    speed: 0,
    loft: 0,
    angleDeg: 0,
  };
}

export function applyCricketPose(pose, snap, t) {
  const phase = snap.cricketPhase || "idle";
  const shot = snap.cricketShot || "cover_drive";
  const p = Math.min(1, (snap.cricketTimer || 0) / Math.max(0.15, snap.cricketDuration || 0.65));

  if (phase === "idle" || phase === "ready") {
    // Ready batting stance holding bat at crease
    pose.hipY = Math.sin(t * 4) * 3;
    pose.torsoTilt = -0.08;
    pose.headRot = -0.05;
    pose.lShoulder = 0.25;
    pose.lElbow = 0.75;
    pose.rShoulder = -0.35;
    pose.rElbow = -0.55;
    pose.lHip = 0.18;
    pose.rHip = -0.18;
  } else if (phase === "backlift") {
    pose.torsoTilt = -0.18;
    pose.lShoulder = -0.9;
    pose.lElbow = -0.9;
    pose.rShoulder = 0.85;
    pose.rElbow = -1.1;
  } else if (phase === "swing" || phase === "follow") {
    const env = Math.sin(p * Math.PI);
    if (shot === "helicopter") {
      // Exaggerated circular helicopter bat whip!
      const spin = p * Math.PI * 2;
      pose.torsoTilt = Math.sin(spin) * 0.26;
      pose.hipY = -env * 16;
      pose.rShoulder = -1.2 + spin;
      pose.rElbow = -0.4;
      pose.lShoulder = 0.6 + Math.cos(spin) * 0.6;
      pose.headRot = Math.sin(spin) * 0.16;
    } else if (shot === "pull_shot") {
      pose.hipX = -18 * env;
      pose.torsoTilt = -0.25 * env;
      pose.rShoulder = 1.65 * env;
      pose.rElbow = -0.4;
      pose.lShoulder = 1.2 * env;
      pose.rHip = -0.38 * env;
    } else if (shot === "lofted_shot") {
      pose.hipY = 12 - env * 28;
      pose.torsoTilt = -0.22 * env;
      pose.rShoulder = -2.25 * env;
      pose.rElbow = -0.2;
      pose.lShoulder = -1.9 * env;
    } else if (shot === "defensive") {
      pose.hipY = 10 * env;
      pose.torsoTilt = 0.15 * env;
      pose.rShoulder = -0.45;
      pose.rElbow = -0.85;
      pose.lShoulder = 0.35;
    } else {
      // Cover Drive / Straight Drive sweep
      pose.hipX = 16 * env;
      pose.torsoTilt = 0.2 * env;
      pose.rShoulder = -1.85 * env;
      pose.rElbow = -0.25;
      pose.lShoulder = -1.3 * env;
      pose.lHip = 0.42 * env;
    }
  } else if (phase === "run") {
    const r = t * 14;
    pose.hipY = -Math.abs(Math.sin(r)) * 18;
    pose.torsoTilt = 0.18;
    pose.lShoulder = Math.sin(r) * 0.85;
    pose.rShoulder = -Math.sin(r) * 0.85;
    pose.lHip = Math.sin(r) * 0.7;
    pose.lKnee = Math.max(0, Math.sin(r)) * 0.9;
    pose.rHip = -Math.sin(r) * 0.7;
    pose.rKnee = -Math.max(0, -Math.sin(r)) * 0.9;
  } else if (phase === "celebrate_six" || phase === "celebrate_four") {
    // Raise bat high to the cheering crowd!
    pose.hipY = -Math.abs(Math.sin(t * 8)) * 22;
    pose.rShoulder = -2.65;
    pose.rElbow = -0.15;
    pose.lShoulder = 2.35;
    pose.lElbow = 0.25;
    pose.headRot = Math.sin(t * 6) * 0.12;
  } else if (phase === "bowled") {
    pose.hipY = 14;
    pose.torsoTilt = Math.sin(t * 10) * 0.14;
    pose.headRot = Math.sin(t * 12) * 0.2;
    pose.lShoulder = 0.9;
    pose.rShoulder = -0.9;
  }
}
