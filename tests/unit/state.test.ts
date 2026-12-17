import { describe, expect, it } from "vitest";

// The state modules import the Tauri api; only their pure helpers are tested here.
import {
  activeSeconds,
  PRACTICE_IDLE_MS,
  sanitizeProgress,
  streakDays,
  EMPTY_PROGRESS,
} from "../../src/state/progress";
import { sanitizeSettings, DEFAULT_SETTINGS } from "../../src/state/settings";
import { compareCopy } from "../../src/ui/copy-check";

describe("sanitizeProgress", () => {
  it("returns defaults for garbage", () => {
    expect(sanitizeProgress(null)).toEqual(EMPTY_PROGRESS);
    expect(sanitizeProgress("x")).toEqual(EMPTY_PROGRESS);
    expect(sanitizeProgress([])).toEqual(EMPTY_PROGRESS);
  });

  it("repairs wrong-typed fields but keeps good ones", () => {
    const p = sanitizeProgress({
      charStats: null,
      quizHistory: "oops",
      kochUnlocked: 1,
      bestQuizLevel: 4,
      operatorName: 7,
      lessonsCompleted: [1, 2],
    });
    expect(p.charStats).toEqual({});
    expect(p.quizHistory).toEqual([]);
    expect(p.kochUnlocked).toBe(2);
    expect(p.bestQuizLevel).toBe(4);
    expect(p.operatorName).toBe("");
    expect(p.lessonsCompleted).toEqual([1, 2]);
  });
});

describe("sanitizeSettings", () => {
  it("clamps and defaults", () => {
    const s = sanitizeSettings({ charSpeedWpm: 999, pitchHz: "x", effectiveSpeedWpm: 80 });
    expect(s.charSpeedWpm).toBe(50);
    expect(s.pitchHz).toBe(DEFAULT_SETTINGS.pitchHz);
    expect(s.effectiveSpeedWpm).toBeLessThanOrEqual(s.charSpeedWpm);
  });
});

describe("lessonGroups setting", () => {
  it("defaults to 3 and is kept within 1 to 10", () => {
    expect(sanitizeSettings({}).lessonGroups).toBe(3);
    expect(sanitizeSettings({ lessonGroups: 0 }).lessonGroups).toBe(1);
    expect(sanitizeSettings({ lessonGroups: 99 }).lessonGroups).toBe(10);
    expect(sanitizeSettings({ lessonGroups: 6.4 }).lessonGroups).toBe(6);
    expect(sanitizeSettings({ lessonGroups: "x" }).lessonGroups).toBe(3);
  });
});

describe("streakDays", () => {
  it("counts consecutive practised days", () => {
    const today = new Date(2026, 10, 28);
    const p = structuredClone(EMPTY_PROGRESS);
    p.practiceSeconds = { "2026-11-28": 120, "2026-11-27": 60, "2026-11-25": 600 };
    expect(streakDays(p, today)).toBe(2);
  });
});

describe("compareCopy", () => {
  it("keeps alignment after a missed letter", () => {
    const r = compareCopy("CQ DE W1AW", "CQ DE W1W");
    expect(r.total).toBe(8);
    expect(r.correct).toBe(7);
  });
  it("keeps prosigns together", () => {
    expect(compareCopy("A <AR>", "A <AR>").correct).toBe(2);
  });
});

describe("activeSeconds (practice timer)", () => {
  const t0 = 1_000_000;
  it("counts nothing while the window is hidden", () => {
    expect(activeSeconds(t0, t0 + 30_000, t0 + 10_000, false)).toBe(0);
  });
  it("counts nothing when the learner was never active", () => {
    expect(activeSeconds(t0, t0 + 30_000, 0, true)).toBe(0);
  });
  it("counts the full interval while active", () => {
    expect(activeSeconds(t0, t0 + 30_000, t0 + 25_000, true)).toBe(30);
  });
  it("stops counting after the idle limit, even mid-interval", () => {
    const lastAct = t0;
    const now = t0 + 10 * 60_000; // ten minutes later, no activity since
    expect(activeSeconds(t0, now, lastAct, true)).toBe(PRACTICE_IDLE_MS / 1000);
  });
  it("counts nothing when the whole interval is after the idle limit", () => {
    expect(activeSeconds(t0 + PRACTICE_IDLE_MS, t0 + PRACTICE_IDLE_MS + 30_000, t0, true)).toBe(0);
  });
});
