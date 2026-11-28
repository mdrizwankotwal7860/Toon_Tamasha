/**
 * TOON TAMASHA - Cricket League Scoreboard Controller
 */

import { loadCricketHighScore, saveCricketHighScore } from "./storage.js";

export class CricketScoreboard {
  constructor() {
    this.runs = 0;
    this.wickets = 0;
    this.balls = 0;
    this.fours = 0;
    this.sixes = 0;
    this.highScore = loadCricketHighScore();
    this.resetUI();
  }

  recordOutcome({ runs, event, isOut }) {
    this.balls += 1;
    if (isOut) {
      this.wickets += 1;
    } else {
      this.runs += runs;
      if (event === "FOUR") this.fours += 1;
      if (event === "SIX") this.sixes += 1;
    }
    this.highScore = saveCricketHighScore(Math.max(this.highScore, this.runs));
    this.render();
  }

  resetMatch() {
    this.runs = 0;
    this.wickets = 0;
    this.balls = 0;
    this.fours = 0;
    this.sixes = 0;
    this.resetUI();
  }

  resetUI() {
    this.render();
    this.setFeedback("NEW MATCH! Click 'Play Next Ball' or press Space to bat!", "Timing Ring: Hit inside the green sweet spot for SIXES!", "TIMING: READY");
  }

  getOversFormatted() {
    const completed = Math.floor(this.balls / 6);
    const rem = this.balls % 6;
    return `${completed}.${rem}`;
  }

  setFeedback(outcomeTitle, reactionQuote, timingLabel) {
    const outEl = document.getElementById("cricketOutcomeBanner");
    const reactEl = document.getElementById("cricketReactionText");
    const timEl = document.getElementById("cricketTimingBadge");
    if (outEl) outEl.textContent = outcomeTitle;
    if (reactEl) reactEl.textContent = reactionQuote;
    if (timEl && timingLabel) timEl.textContent = timingLabel;
  }

  render() {
    const set = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.textContent = String(val);
    };
    set("cricketTeamScore", `${this.runs}/${this.wickets}`);
    set("cricketOvers", this.getOversFormatted());
    set("cricketBalls", this.balls);
    set("cricketFours", this.fours);
    set("cricketSixes", this.sixes);
    set("cricketBoundaries", this.fours + this.sixes);
    set("cricketHighScore", this.highScore);
  }
}
