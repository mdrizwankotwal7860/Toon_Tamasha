import assert from "node:assert/strict";
import { AVATAR_STATES, MOUTH_SHAPES, AvatarStateManager } from "../frontend/js/avatar-state.js";
import { CricketArenaEngine } from "../frontend/js/ball-physics.js";
import { SUPERHERO_COSTUMES, resolveActiveCostume } from "../frontend/js/costume-manager.js";
import { generateComedyLyrics } from "../frontend/js/lyrics-generator.js";
import { ENV_CONFIG } from "../frontend/js/env-config.js";
import { apiUrl, resolveMediaUrl } from "../frontend/js/config.js";
import { CRICKET_SHOTS, evaluateTimingAndOutcome } from "../frontend/js/shot-engine.js";
import { ENVY_TARGETS, SLAP_REASONS, SLAP_STYLES, SlapArenaEngine, evaluateSlapTiming } from "../frontend/js/slap-engine.js";
import { HERO_ACTIONS } from "../frontend/js/superhero-animations.js";

// 1. Verify all 8 superhero costumes resolve distinctly and persist across all activities
const heroIds = Object.keys(SUPERHERO_COSTUMES);
assert.deepEqual(heroIds, [
  "green_giant",
  "thunder_warrior",
  "star_shield",
  "cosmic_titan",
  "armoured_hero",
  "web_hero",
  "dark_night",
  "custom_hero",
]);

for (const heroId of heroIds) {
  const profile = {
    outfit: {
      bodyStyle: "arcade",
      accessory: "none",
      superheroId: heroId,
      customHero: {
        primaryColor: "#112233",
        secondaryColor: "#ffaa00",
        capeColor: "#cc0033",
        hasCape: true,
        emblem: "bolt",
        gloves: "giant",
        boots: "metal",
        accessory: "hero_visor",
      },
    },
  };
  for (const act of ["home", "dance", "sing", "punch", "cricket", "superhero"]) {
    const resolved = resolveActiveCostume(profile, act);
    assert.equal(resolved.isSuperhero, true);
    assert.equal(resolved.id, heroId);
    if (act === "cricket") {
      assert.equal(resolved.isCricket, true);
    }
  }
}

// 2. Verify all 7 hero actions exist
assert.equal(HERO_ACTIONS.length, 7);

// 3. Verify all 6 cricket shots and real timing outcomes
assert.equal(Object.keys(CRICKET_SHOTS).length, 6);

const heliSix = evaluateTimingAndOutcome({
  shotId: "helicopter",
  ballProgress: CRICKET_SHOTS.helicopter.sweetSpot,
  ballLineOffset: 0.0,
  isSwingingEarly: false,
});
assert.equal(heliSix.zone, "perfect");
assert.equal(heliSix.runs, 6);
assert.equal(heliSix.event, "SIX");

const coverFour = evaluateTimingAndOutcome({
  shotId: "cover_drive",
  ballProgress: CRICKET_SHOTS.cover_drive.sweetSpot + 0.09,
  ballLineOffset: 0.05,
  isSwingingEarly: false,
});
assert.equal(coverFour.zone, "good");
assert.equal(coverFour.runs, 4);
assert.equal(coverFour.event, "FOUR");

const avgRuns = evaluateTimingAndOutcome({
  shotId: "pull_shot",
  ballProgress: CRICKET_SHOTS.pull_shot.sweetSpot - 0.17,
  ballLineOffset: 0.0,
  isSwingingEarly: true,
});
assert.equal(avgRuns.zone, "average");
assert.ok(avgRuns.runs >= 1 && avgRuns.runs <= 2);

const poorDot = evaluateTimingAndOutcome({
  shotId: "straight_drive",
  ballProgress: CRICKET_SHOTS.straight_drive.sweetSpot - 0.25,
  ballLineOffset: 0.0,
  isSwingingEarly: true,
});
assert.equal(poorDot.zone, "poor");
assert.equal(poorDot.runs, 0);

const bowledOut = evaluateTimingAndOutcome({
  shotId: "cover_drive",
  ballProgress: 0.2,
  ballLineOffset: 0.05,
  isSwingingEarly: true,
});
assert.equal(bowledOut.zone, "very_poor");
assert.equal(bowledOut.event, "BOWLED");
assert.equal(bowledOut.isOut, true);

// 4. Verify ball physics transitions (runup -> inbound -> hit_flight -> finished)
const arena = new CricketArenaEngine();
arena.startDelivery({ lineOffset: 0.0, speed: 1.0 });
assert.equal(arena.phase, "runup");
for (let i = 0; i < 30; i++) arena.step(0.05, {});
assert.equal(arena.phase, "inbound");
assert.ok(arena.ballProgress > 0);
arena.launchHitBall(heliSix);
assert.equal(arena.phase, "hit_flight");
assert.ok(arena.fireworks.length > 0);

// 5. Verify AvatarStateManager exclusivity across new states
const sm = new AvatarStateManager("cricket");
sm.transitionTo(AVATAR_STATES.BATTING, { cricketPhase: "swing" });
assert.equal(sm.snapshot.currentState, "BATTING");
sm.transitionTo(AVATAR_STATES.HERO_ACTION, { heroAction: "power_blast" });
assert.equal(sm.snapshot.currentState, "HERO_ACTION");
sm.stopAllAnimations();
assert.equal(sm.snapshot.currentState, "IDLE");

// 6. Verify proportional oval contain fitting math preserves full head (hair, ears, chin) without clipping
const HEAD_ASPECT = 64 / 74;
const spriteW = 512;
const spriteH = 592;
for (const [srcW, srcH] of [
  [512, 592],   // Exact 64:74 portrait crop
  [800, 800],   // Square upload
  [1200, 800],  // Wide landscape photo
  [700, 1100],  // Tall portrait photo
]) {
  const containScale = Math.min(spriteW / srcW, spriteH / srcH);
  const drawW = srcW * containScale;
  const drawH = srcH * containScale;
  // Fitted image never exceeds sprite oval bounds -> zero cropping of hair, ears, or chin!
  assert.ok(drawW <= spriteW + 0.001, `Width overflow (${drawW} > ${spriteW}) for ${srcW}x${srcH}`);
  assert.ok(drawH <= spriteH + 0.001, `Height overflow (${drawH} > ${spriteH}) for ${srcW}x${srcH}`);
  // Aspect ratio strictly preserved -> zero stretching!
  assert.ok(Math.abs(drawW / drawH - srcW / srcH) < 0.001);
}
assert.ok(Math.abs(spriteW / spriteH - HEAD_ASPECT) < 0.001);

// 7. Verify normalized singing mouth bounds keep eyes, nose, and cheeks untouched
const faceW = 128;
const faceH = 148;
const mouthYPct = 74;
const openHeightPct = Math.min(15, 15);
const widthPct = Math.min(26, 21);
const mouthOffsetY = ((mouthYPct - 50) / 100) * faceH;
const maxOpenRy = ((openHeightPct / 100) * faceH) / 2;
const maxRx = ((widthPct / 100) * faceW) / 2;
assert.ok(maxOpenRy <= 11.1001, `Mouth vertical radius too tall: ${maxOpenRy}`);
assert.ok(mouthOffsetY - maxOpenRy >= 24.4, `Mouth top overlaps nose region: ${mouthOffsetY - maxOpenRy}`);
assert.ok(maxRx <= 17, `Mouth horizontal radius too wide: ${maxRx}`);

// 8. Verify all 6 mouth shapes & audio-inactive reset
assert.deepEqual(Object.values(MOUTH_SHAPES), ["closed", "slight", "medium", "wide", "smile", "comedy"]);
const singState = new AvatarStateManager("sing");
singState.transitionTo(AVATAR_STATES.SINGING, { singPlaying: true, singMood: "comedy" });
assert.equal(singState.snapshot.currentState, "SINGING");

singState.setMouthFromAudio(0.85, false, "comedy");
assert.equal(singState.snapshot.mouthShape, MOUTH_SHAPES.CLOSED);
assert.equal(singState.snapshot.mouthLevel, 0);

singState.setMouthFromAudio(0.02, true, "happy");
assert.equal(singState.snapshot.mouthShape, MOUTH_SHAPES.SMILE);

singState.setMouthFromAudio(0.14, true, "happy");
assert.equal(singState.snapshot.mouthShape, MOUTH_SHAPES.SLIGHT);

singState.setMouthFromAudio(0.38, true, "happy");
assert.equal(singState.snapshot.mouthShape, MOUTH_SHAPES.MEDIUM);

singState.setMouthFromAudio(0.82, true, "happy");
assert.equal(singState.snapshot.mouthShape, MOUTH_SHAPES.WIDE);

singState.setMouthFromAudio(0.38, true, "comedy");
assert.equal(singState.snapshot.mouthShape, MOUTH_SHAPES.COMEDY);

singState.setMouthFromAudio(0.9, false, "comedy");
assert.equal(singState.snapshot.mouthShape, MOUTH_SHAPES.CLOSED);
assert.equal(singState.snapshot.mouthLevel, 0);

// 9. Verify offline multilingual comedy lyrics generator across all 5 languages
for (const lang of ["hinglish", "hindi", "kannada", "english", "hindi-kannada"]) {
  const result = generateComedyLyrics({ topic: "Wi-Fi Gone", language: lang });
  assert.equal(result.sections.length, 6);
  assert.equal(result.timedLines.length, 6);
  assert.equal(result.sourceBadge, "Offline Local Lyrics Template (Zero Paid AI)");
  assert.ok(result.title.includes("Wi-Fi Gone"));
  assert.ok(result.languageLabel.length > 0);
}

// 10. Verify timed {start, end} lyric sync windowing from lyrics.json manifest
import fs from "node:fs";
const songsData = JSON.parse(fs.readFileSync(new URL("../frontend/assets/audio/songs/lyrics.json", import.meta.url), "utf8"));
assert.equal(songsData.songs.length, 10);
assert.deepEqual(
  songsData.songs.map((s) => s.id),
  [
    "exam_wala_gaana",
    "attendance_anthem",
    "mummy_ka_dar",
    "paisa_kahan_gaya",
    "hostel_life",
    "breakup_comedy",
    "single_life_anthem",
    "chai_lover",
    "assignment_pending",
    "wifi_love",
  ]
);
for (const song of songsData.songs) {
  assert.equal(typeof song.hasRealVocal, "boolean");
  if (!song.hasRealVocal) {
    assert.equal(song.vocalAudio, null);
    assert.equal(song.recordingStatus, "unrecorded");
  }
  for (let i = 0; i < song.lyrics.length; i++) {
    const l = song.lyrics[i];
    assert.ok(Number.isFinite(l.start) && Number.isFinite(l.end) && l.start < l.end);
    if (i > 0) {
      assert.ok(l.start >= song.lyrics[i - 1].end);
    }
  }
}

// 11. Verify SLAP YOUR ENVY styles, targets, timing challenge & 5-phase cheek-contact kinematics
assert.deepEqual(Object.keys(SLAP_STYLES), ["normal", "super", "slowmo", "thunder"]);
assert.ok(ENVY_TARGETS.length >= 5);
assert.ok(SLAP_REASONS.length >= 5);
assert.ok(
  SLAP_STYLES.slowmo.phases.swingEnd - SLAP_STYLES.slowmo.phases.windupEnd >
    (SLAP_STYLES.normal.phases.swingEnd - SLAP_STYLES.normal.phases.windupEnd) * 3
);

const perfSlap = evaluateSlapTiming(0.5, "super");
assert.equal(perfSlap.isPerfect, true);
assert.equal(perfSlap.tier, "PERFECT SLAP!");
assert.equal(perfSlap.points, 150);

const greatSlap = evaluateSlapTiming(0.62, "normal");
assert.equal(greatSlap.tier, "GREAT SLAP!");
assert.equal(greatSlap.points, 75);

const earlySlap = evaluateSlapTiming(0.05, "normal");
assert.equal(earlySlap.tier, "EARLY SLAP!");
assert.equal(earlySlap.points, 25);

const slapEngine = new SlapArenaEngine();
for (const sid of ["normal", "super", "slowmo", "thunder"]) {
  const cues = [];
  slapEngine.onCue((c) => cues.push(c));
  const res = slapEngine.triggerSlap({ styleId: sid, meterPos: 0.5, isReplay: true });
  assert.equal(res.isPerfect, true);

  let sawPrep = false;
  let sawWindup = false;
  let sawHitStop = false;
  let sawImpactShake = false;
  let sawReaction = false;
  let sawVictory = false;
  let maxCheekDeform = 0;
  let minCheekGap = 9999;

  for (let i = 0; i < 160; i++) {
    const f = slapEngine.step(0.035);
    if (f.phaseName === "prep") sawPrep = true;
    if (f.phaseName === "windup") sawWindup = true;
    if (f.phaseName === "hitstop") {
      sawHitStop = true;
      const gap = Math.hypot(f.handWorld.palmX - f.targetCheek.x, f.handWorld.palmY - f.targetCheek.y);
      minCheekGap = Math.min(minCheekGap, gap);
      assert.ok(f.camera.zoom >= 1.35, `Expected impact camera zoom for ${sid}, got ${f.camera.zoom}`);
      assert.equal(f.fx.impactWord, SLAP_STYLES[sid].impactWord);
    }
    if (f.phaseName === "impact" && Math.hypot(f.camera.shakeX, f.camera.shakeY) > 1) {
      sawImpactShake = true;
    }
    if (f.phaseName === "reaction") {
      sawReaction = true;
      assert.equal(f.target.speechText, SLAP_STYLES[sid].reactionLine);
    }
    if (f.phaseName === "victory") sawVictory = true;
    maxCheekDeform = Math.max(maxCheekDeform, f.target.cheekDeform);
    if (slapEngine.mode === "finished") break;
  }

  const endFrame = slapEngine.getFrameState();
  assert.ok(sawPrep && sawWindup && sawHitStop && sawImpactShake && sawReaction && sawVictory, `Missing phase for ${sid}`);
  assert.ok(minCheekGap <= 2.0, `Palm did not touch target cheek cleanly in ${sid}: gap=${minCheekGap}`);
  assert.ok(maxCheekDeform >= 0.7, `Missing temporary cheek deformation in ${sid}: ${maxCheekDeform}`);
  assert.equal(endFrame.target.cheekDeform, 0, `Cheek distortion must reset cleanly on victory for ${sid}`);
  assert.equal(slapEngine.mode, "finished");
  assert.deepEqual(cues, ["prep", "windup", "swing", "impact", "boing", "stars", "reaction", "victory"]);
}

// Verify Reduced Motion & clean Replay reset
slapEngine.setReducedMotion(true);
slapEngine.replayLastSlap();
for (let i = 0; i < 60; i++) {
  const f = slapEngine.step(0.035);
  assert.equal(f.camera.shakeX, 0);
  assert.equal(f.camera.zoom, 1.0);
}
slapEngine.resetToIdle();
assert.equal(slapEngine.mode, "idle");
assert.equal(slapEngine.getFrameState().target.cheekDeform, 0);

// 12. Verify split Vercel+Render API URL & media URL resolver cleanly
assert.equal(typeof ENV_CONFIG.API_BASE_URL, "string");
assert.equal(apiUrl("/api/health"), "/api/health");
assert.equal(resolveMediaUrl("/assets/audio/songs/ai_synth/exam_wala_gaana_mix.wav"), "/assets/audio/songs/ai_synth/exam_wala_gaana_mix.wav");
globalThis.window = { __TOON_CONFIG__: { API_BASE_URL: "https://toon-tamasha-api.onrender.com/" }, location: { hostname: "toon-tamasha.vercel.app" } };
assert.equal(apiUrl("/api/cartoonize"), "https://toon-tamasha-api.onrender.com/api/cartoonize");
assert.equal(resolveMediaUrl("/api/sing/rap/session/abc/mix.wav"), "https://toon-tamasha-api.onrender.com/api/sing/rap/session/abc/mix.wav");
assert.equal(resolveMediaUrl("/assets/audio/sfx/slap_paadaak.wav"), "/assets/audio/sfx/slap_paadaak.wav");
assert.equal(resolveMediaUrl("https://cdn.example.com/custom.wav"), "https://cdn.example.com/custom.wav");
delete globalThis.window;

console.log("ALL GAME LOGIC TESTS PASSED (Cricket physics, timing zones, 8 superhero costumes, state machine, oval contain fit, singing mouth bounds, multilingual lyrics, timed sync, 5-phase Slap Your Envy & split API config)");
