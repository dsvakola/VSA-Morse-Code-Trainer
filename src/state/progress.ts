/**
 * VSA Morse Code Trainer — learning progress, saved by Rust in the app data folder.
 */

import { loadDoc, saveDoc } from "../api";

export interface CharStat {
  attempts: number;
  correct: number;
  recentErrors: number;
}

export interface QuizRecord {
  date: string; // ISO date-time
  level: number;
  score: number;
  total: number;
}

export interface Progress {
  fundamentalsCompleted: string[];
  lessonsCompleted: number[];
  kochUnlocked: number;
  charStats: Record<string, CharStat>;
  quizHistory: QuizRecord[];
  bestQuizLevel: number;
  sendingBest: number;
  /** Seconds practised per local date (YYYY-MM-DD). */
  practiceSeconds: Record<string, number>;
  operatorName: string;
}

export const EMPTY_PROGRESS: Progress = {
  fundamentalsCompleted: [],
  lessonsCompleted: [],
  kochUnlocked: 2,
  charStats: {},
  quizHistory: [],
  bestQuizLevel: 0,
  sendingBest: 0,
  practiceSeconds: {},
  operatorName: "",
};

let current: Progress = structuredClone(EMPTY_PROGRESS);
const listeners = new Set<(p: Progress) => void>();
let saveTimer: ReturnType<typeof setTimeout> | null = null;

export function getProgress(): Progress {
  return current;
}

export function subscribeProgress(fn: (p: Progress) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function updateProgress(mutate: (p: Progress) => void): void {
  mutate(current);
  listeners.forEach((fn) => fn(current));
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(flushProgress, 500);
}

/** Saves any pending change now (also used when the window is closed or hidden). */
export function flushProgress(): void {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = null;
  saveDoc("progress", current).catch(() => {
    /* retried on the next change */
  });
}

/** True when a change is waiting to be saved. */
export function hasPendingProgress(): boolean {
  return saveTimer !== null;
}

/** Accepts anything (an old file, a damaged backup) and returns usable progress. */
export function sanitizeProgress(raw: unknown): Progress {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const base = structuredClone(EMPTY_PROGRESS);
  const num = (v: unknown, fallback: number) =>
    typeof v === "number" && Number.isFinite(v) ? v : fallback;
  const obj = <T>(v: unknown, fallback: T): T =>
    v && typeof v === "object" && !Array.isArray(v) ? (v as T) : fallback;
  const arr = <T>(v: unknown, fallback: T[]): T[] => (Array.isArray(v) ? (v as T[]) : fallback);
  return {
    fundamentalsCompleted: arr<string>(r.fundamentalsCompleted, base.fundamentalsCompleted),
    lessonsCompleted: arr<number>(r.lessonsCompleted, base.lessonsCompleted),
    kochUnlocked: Math.max(2, Math.round(num(r.kochUnlocked, base.kochUnlocked))),
    charStats: obj(r.charStats, base.charStats),
    quizHistory: arr<QuizRecord>(r.quizHistory, base.quizHistory),
    bestQuizLevel: num(r.bestQuizLevel, 0),
    sendingBest: num(r.sendingBest, 0),
    practiceSeconds: obj(r.practiceSeconds, base.practiceSeconds),
    operatorName: typeof r.operatorName === "string" ? r.operatorName : "",
  };
}

export async function initProgress(): Promise<void> {
  try {
    current = sanitizeProgress(await loadDoc<Partial<Progress>>("progress"));
  } catch {
    current = structuredClone(EMPTY_PROGRESS);
  }
}

export function localDate(d = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Adds practice time to today's total (called while a practice room is active). */
export function addPracticeSeconds(seconds: number): void {
  if (seconds <= 0) return;
  updateProgress((p) => {
    const today = localDate();
    p.practiceSeconds[today] = (p.practiceSeconds[today] ?? 0) + seconds;
  });
}

/** Consecutive days with at least one minute of practice, ending today (or yesterday). */
export function streakDays(p: Progress, today = new Date()): number {
  const practised = (d: Date) => (p.practiceSeconds[localDate(d)] ?? 0) >= 60;
  const day = new Date(today);
  if (!practised(day)) day.setDate(day.getDate() - 1);
  let count = 0;
  while (practised(day)) {
    count++;
    day.setDate(day.getDate() - 1);
  }
  return count;
}

export function minutesToday(p: Progress): number {
  return Math.floor((p.practiceSeconds[localDate()] ?? 0) / 60);
}

/** Records one answer for a character (Koch, drills, quizzes). */
export function recordAnswer(char: string, correct: boolean): void {
  updateProgress((p) => {
    const s = (p.charStats[char] ??= { attempts: 0, correct: 0, recentErrors: 0 });
    s.attempts++;
    if (correct) {
      s.correct++;
      s.recentErrors = Math.max(0, s.recentErrors - 1);
    } else {
      s.recentErrors = Math.min(5, s.recentErrors + 1);
    }
  });
}

/** Practice time stops counting after this long without a key, click or sequence. */
export const PRACTICE_IDLE_MS = 2 * 60_000;

let lastActivity = 0;

/** Marks the learner as active (a key, a click, scrolling, or a sequence being played). */
export function noteActivity(): void {
  lastActivity = Date.now();
}

if (typeof document !== "undefined") {
  document.addEventListener("pointerdown", noteActivity, true);
  document.addEventListener("keydown", noteActivity, true);
  document.addEventListener("wheel", noteActivity, { capture: true, passive: true });
}

/**
 * Seconds of practice between `last` and `now`: only the part while the window is visible and
 * the learner was active within PRACTICE_IDLE_MS. Pure, so it can be tested.
 */
export function activeSeconds(
  last: number,
  now: number,
  lastActivityAt: number,
  visible: boolean,
): number {
  if (!visible || lastActivityAt <= 0) return 0;
  const end = Math.min(now, lastActivityAt + PRACTICE_IDLE_MS);
  return end > last ? Math.round((end - last) / 1000) : 0;
}

/**
 * Starts a practice timer for a room. Counts only while the window is visible and the learner
 * is active (inactive for more than two minutes stops the count). Returns a stop function that
 * saves the time.
 */
export function startPracticeTimer(): () => void {
  let last = Date.now();
  const tick = () => {
    const now = Date.now();
    const visible = document.visibilityState === "visible";
    const secs = activeSeconds(last, now, lastActivity, visible);
    if (secs > 0) addPracticeSeconds(secs);
    last = now;
  };
  const id = setInterval(tick, 30_000);
  return () => {
    clearInterval(id);
    tick();
  };
}
