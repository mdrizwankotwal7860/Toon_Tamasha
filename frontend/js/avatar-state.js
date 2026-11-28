/**
 * TOON TAMASHA - Centralized Avatar State Machine
 * Guarantees a single active animation state across Home, Dance, Sing, Punch, Cricket, and Superhero.
 */

export const AVATAR_STATES = Object.freeze({
  IDLE: "IDLE",
  DANCING: "DANCING",
  SINGING: "SINGING",
  PUNCHING: "PUNCHING",
  DIZZY: "DIZZY",
  LAUGHING: "LAUGHING",
  SURPRISED: "SURPRISED",
  CELEBRATING: "CELEBRATING",
  BATTING: "BATTING",
  RUNNING: "RUNNING",
  HERO_ACTION: "HERO_ACTION",
});

export const MOUTH_SHAPES = Object.freeze({
  CLOSED: "closed",
  SLIGHT: "slight",
  MEDIUM: "medium",
  WIDE: "wide",
  SMILE: "smile",
  COMEDY: "comedy",
});

export class AvatarStateManager {
  constructor(initialActivity = "home") {
    this._listeners = new Set();
    this._state = {
      currentState: AVATAR_STATES.IDLE,
      previousState: AVATAR_STATES.IDLE,
      activity: initialActivity, // 'home' | 'dance' | 'sing' | 'punch' | 'cricket' | 'superhero'
      danceStyle: "bollywood",
      dancePlaying: false,
      dancePaused: false,
      danceTime: 0,
      danceDuration: 16,
      danceCaption: "",
      singPlaying: false,
      mouthLevel: 0,
      mouthShape: MOUTH_SHAPES.CLOSED,
      singMood: "happy",
      singPerformanceStyle: "bollywood_comedy", // 'bollywood_comedy' | 'funny_rap' | 'sad_comedy' | 'desi_celebration' | 'romantic_comedy' | 'kannada_hindi_mix'
      applauseTimer: 0,
      punchReaction: "none",
      punchTimer: 0,
      punchDuration: 0.7,
      punchDirection: 1,
      hitCount: 0,
      comboCount: 0,
      impactText: "",
      // Cricket states
      cricketShot: "cover_drive",
      cricketPhase: "idle", // 'idle' | 'ready' | 'backlift' | 'swing' | 'follow' | 'run' | 'celebrate_six' | 'celebrate_four' | 'bowled'
      cricketTimer: 0,
      cricketDuration: 0.65,
      // Superhero states
      heroAction: "idle", // 'idle' | 'entry' | 'pose' | 'cape_swoosh' | 'power_blast' | 'jump' | 'landing' | 'victory_dance'
      heroTimer: 0,
      heroDuration: 1.4,
      recording: false,
    };
  }

  get snapshot() {
    return this._state;
  }

  subscribe(fn) {
    this._listeners.add(fn);
    fn(this._state);
    return () => this._listeners.delete(fn);
  }

  _emit() {
    for (const fn of this._listeners) {
      fn(this._state);
    }
  }

  setActivity(activity) {
    this._state.activity = activity;
    this.stopAllAnimations();
  }

  transitionTo(nextState, patch = {}) {
    if (!Object.values(AVATAR_STATES).includes(nextState)) {
      throw new Error(`Unknown avatar state: ${nextState}`);
    }
    if (nextState !== this._state.currentState) {
      this._state.previousState = this._state.currentState;
      this._state.currentState = nextState;
    }

    // Enforce exclusivity between activity loops
    if (nextState === AVATAR_STATES.DANCING) {
      this._state.singPlaying = false;
      this._state.punchReaction = "none";
      this._state.heroAction = "idle";
      this._state.mouthShape = MOUTH_SHAPES.SMILE;
    } else if (nextState === AVATAR_STATES.SINGING) {
      this._state.dancePlaying = false;
      this._state.dancePaused = false;
      this._state.punchReaction = "none";
      this._state.heroAction = "idle";
    } else if (
      nextState === AVATAR_STATES.PUNCHING ||
      nextState === AVATAR_STATES.DIZZY ||
      nextState === AVATAR_STATES.SURPRISED
    ) {
      this._state.dancePlaying = false;
      this._state.singPlaying = false;
    } else if (nextState === AVATAR_STATES.BATTING || nextState === AVATAR_STATES.RUNNING) {
      this._state.dancePlaying = false;
      this._state.singPlaying = false;
      this._state.punchReaction = "none";
    } else if (nextState === AVATAR_STATES.HERO_ACTION) {
      this._state.dancePlaying = false;
      this._state.singPlaying = false;
      this._state.punchReaction = "none";
    } else if (nextState === AVATAR_STATES.IDLE) {
      this._state.dancePlaying = false;
      this._state.dancePaused = false;
      this._state.singPlaying = false;
      this._state.mouthLevel = 0;
      this._state.mouthShape = MOUTH_SHAPES.SMILE;
      this._state.heroAction = "idle";
    }

    Object.assign(this._state, patch);
    this._emit();
  }

  updateTransient(patch) {
    Object.assign(this._state, patch);
  }

  setMouthFromAudio(level, singingActive, mood = "happy") {
    if (!singingActive) {
      this._state.mouthLevel = 0;
      this._state.mouthShape = MOUTH_SHAPES.CLOSED;
      return;
    }
    const clamped = Math.max(0, Math.min(1, level));
    this._state.mouthLevel = clamped;
    if (clamped < 0.05) {
      this._state.mouthShape = mood === "happy" ? MOUTH_SHAPES.SMILE : MOUTH_SHAPES.CLOSED;
    } else if (clamped < 0.22) {
      this._state.mouthShape = MOUTH_SHAPES.SLIGHT;
    } else if (clamped < 0.56) {
      this._state.mouthShape = mood === "comedy" ? MOUTH_SHAPES.COMEDY : MOUTH_SHAPES.MEDIUM;
    } else {
      this._state.mouthShape = MOUTH_SHAPES.WIDE;
    }
  }

  stopAllAnimations() {
    this.transitionTo(AVATAR_STATES.IDLE, {
      dancePlaying: false,
      dancePaused: false,
      danceTime: 0,
      singPlaying: false,
      mouthLevel: 0,
      mouthShape: MOUTH_SHAPES.SMILE,
      punchReaction: "none",
      punchTimer: 0,
      cricketPhase: "idle",
      cricketTimer: 0,
      heroAction: "idle",
      heroTimer: 0,
      impactText: "",
    });
  }
}
