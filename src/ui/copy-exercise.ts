/**
 * A listening exercise used by Lessons, Koch and Drills: Morse is played, the student types what
 * they heard, and each character is marked right or wrong.
 */

import { noteActivity, recordAnswer } from "../state/progress";
import { compareCopy } from "./copy-check";
import { h, replace } from "./dom";
import { icon } from "./icons";
import { setStatus } from "./status-bar";
import { playText, signalLamp, stopPlayback } from "./morse";

export interface CopyResult {
  correct: number;
  total: number;
  pct: number;
}

export interface CopyExercise {
  el: HTMLElement;
  /** Loads new text to copy (not played until the student presses Play). */
  load: (text: string) => void;
  dispose: () => void;
}

interface ShortcutTarget {
  answer: HTMLTextAreaElement;
  handle: (e: KeyboardEvent) => boolean;
}

/**
 * Only the exercise's own element is held weakly. Its shortcut data lives in a WeakMap keyed by
 * that element, so the data stays alive exactly as long as the exercise is on screen. (Holding
 * the data object itself through a WeakRef lets the garbage collector drop it at once, which
 * silently disabled every shortcut in the installed app.)
 */
const shortcutTargets: Array<WeakRef<HTMLElement>> = [];
const shortcutData = new WeakMap<HTMLElement, ShortcutTarget>();
let shortcutsInstalled = false;

/** Keys typed into other text fields (search boxes, numbers) are never taken as shortcuts. */
function typingElsewhere(e: KeyboardEvent, answer: HTMLTextAreaElement): boolean {
  const t = e.target;
  if (!(t instanceof HTMLElement) || t === answer) return false;
  if (t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement) return true;
  if (t instanceof HTMLInputElement) return t.type !== "range" && t.type !== "checkbox";
  return t.isContentEditable;
}

/**
 * One page-wide key listener serves every exercise that is currently on screen. Exercises that
 * were left behind (their page closed) are ignored and cleaned up when garbage collected.
 */
function registerShortcuts(
  el: HTMLElement,
  answer: HTMLTextAreaElement,
  handle: (e: KeyboardEvent) => boolean,
): void {
  shortcutData.set(el, { answer, handle });
  shortcutTargets.push(new WeakRef(el));
  if (shortcutsInstalled) return;
  shortcutsInstalled = true;
  document.addEventListener("keydown", (e) => {
    for (let i = shortcutTargets.length - 1; i >= 0; i--) {
      const owner = shortcutTargets[i].deref();
      const target = owner && shortcutData.get(owner);
      if (!owner || !target) {
        shortcutTargets.splice(i, 1);
        continue;
      }
      if (!owner.isConnected || typingElsewhere(e, target.answer)) continue;
      if (target.handle(e)) {
        // A button that has the cursor must not also "click" when the Space key comes up.
        const swallowKeyUp = (up: KeyboardEvent) => {
          if (up.code === "Space" || up.key === " ") up.preventDefault();
          document.removeEventListener("keyup", swallowKeyUp, true);
        };
        if (e.code === "Space" || e.key === " ")
          document.addEventListener("keyup", swallowKeyUp, true);
        return;
      }
    }
  });
}

/** Pause between pressing Play and the first beep. */
export const GET_READY_MS = 1000;

export function copyExercise(opts: {
  /** Shown above the answer box. */
  prompt?: string;
  /** Called after the student checks the answer. */
  onChecked?: (r: CopyResult, sent: string) => void;
  /** Record every character in the per-character statistics. */
  recordStats?: boolean;
  /** Offer "Next" after checking. */
  onNext?: () => void;
  /** Score (percent) at which the result turns green. Read at every check. Default 90. */
  passPct?: () => number;
}): CopyExercise {
  let sent = "";
  let checked = false;
  /** True once the current sequence has been started (played, stopped or finished). */
  let started = false;
  /** True after "Replay": the same sequence is being copied again, so it is not scored twice. */
  let replayed = false;
  const lamp = signalLamp();
  const answer = h("textarea", {
    class: "mono exercise-answer",
    rows: 3,
    spellcheck: "false",
    autocomplete: "off",
    "aria-label": "Type what you hear",
    placeholder: "Type what you hear…",
  }) as HTMLTextAreaElement;
  const result = h("div", { class: "stack", "aria-live": "polite" });
  const playBtn = h("button", { class: "btn big" }, icon("play", "icon sm"), "Play");
  const checkBtn = h("button", { class: "btn ebony big" }, icon("check", "icon sm"), "Check");
  const nextBtn = h(
    "button",
    { class: "btn ghost big hidden" },
    "Next",
    icon("arrowRight", "icon sm"),
  );

  const replayBtn = h(
    "button",
    {
      class: "btn ghost big hidden",
      title: "Hear the same sequence again (Alt+R)",
      "aria-keyshortcuts": "Alt+R",
    },
    icon("repeat", "icon sm"),
    "Replay",
  );
  const say = setStatus;

  let playing = false;
  let runId = 0;
  let readyTimer: ReturnType<typeof setTimeout> | null = null;

  const showPlaying = (on: boolean) => {
    playing = on;
    playBtn.replaceChildren(icon(on ? "stop" : "play", "icon sm"), on ? "Stop" : "Play");
    playBtn.setAttribute("aria-label", on ? "Stop playback" : "Play");
  };

  const stop = () => {
    runId++;
    if (readyTimer) clearTimeout(readyTimer);
    readyTimer = null;
    stopPlayback(lamp);
    showPlaying(false);
  };

  /**
   * Starts a sequence after a short "get ready" pause, so the student can move a hand from the
   * mouse to the keyboard before the first beep. The cursor is already in the answer box.
   */
  const play = (lead = "") => {
    if (!sent) return;
    answer.focus(); // ready to type the moment the sound starts
    started = true;
    noteActivity(); // a sequence being played counts as practice time
    const id = ++runId;
    showPlaying(true);
    say(`${lead}Get ready: the beeps start in 1 second. Hands on the keyboard. Esc cancels.`);
    readyTimer = setTimeout(() => {
      readyTimer = null;
      if (id !== runId) return;
      say("Playing… type what you hear. Esc stops.");
      void playText(sent, { lamp }).then(() => {
        if (id !== runId) return; // stopped or replaced meanwhile
        showPlaying(false);
        answer.focus();
        say("Finished. Finish typing, then press Enter to check.");
      });
    }, GET_READY_MS);
  };

  /**
   * Play button and Ctrl+Space: start, or stop if already playing. If the current sequence was
   * already started (checked or not), this first does what Next does (clears the box, loads a new
   * sequence), so an old answer is never left behind. Replay is the way to hear the same one again.
   */
  const togglePlay = () => {
    if (playing) {
      stop();
      answer.focus();
      say("Stopped. Press Play to start again.");
      return;
    }
    if (started && opts.onNext) {
      opts.onNext(); // loads a new sequence, which clears the box and the old result
      play("Previous answer cleared, new sequence. ");
      return;
    }
    if (started) {
      // No "Next" here: same sequence, but never on top of the old typing.
      answer.value = "";
      replace(result);
      checked = false;
    }
    play();
  };

  /** Replay button and Alt+R: same sequence again with an empty answer box; not scored again. */
  const replay = () => {
    if (!sent || !checked) return;
    stop();
    checked = false;
    replayed = true;
    answer.value = "";
    replace(result);
    nextBtn.classList.add("hidden");
    replayBtn.classList.add("hidden");
    play("Replaying the same sequence (practice, not scored). ");
  };

  const check = () => {
    if (checked || !sent) return;
    checked = true;
    started = true;
    stop();
    const r = compareCopy(sent, answer.value);
    const pct = r.total ? Math.round((r.correct / r.total) * 100) : 0;
    if (opts.recordStats && !replayed)
      r.results.forEach((c) => recordAnswer(c.expected, c.correct));
    replace(
      result,
      h(
        "div",
        { class: `feedback ${pct >= (opts.passPct?.() ?? 90) ? "ok" : "bad"}` },
        `${r.correct} of ${r.total} correct (${pct}%).`,
      ),
      h(
        "div",
        { class: "copy-marks" },
        r.results.map((c) =>
          h(
            "span",
            {
              class: `copy-mark ${c.correct ? "ok" : "bad"}`,
              title: c.correct ? "Correct" : `Sent ${c.expected}, you typed ${c.got ?? "nothing"}`,
            },
            h("b", null, c.expected),
            c.correct ? null : h("small", null, c.got ?? "–"),
          ),
        ),
      ),
      h("p", { class: "small muted" }, "Sent: ", h("span", { class: "mono" }, sent)),
    );
    if (opts.onNext) nextBtn.classList.remove("hidden");
    replayBtn.classList.remove("hidden");
    if (replayed) {
      say(
        "Checked (practice repeat, not scored). Press Next for a new sequence, or Replay to try again.",
      );
    } else {
      say(
        opts.onNext
          ? "Checked. Press Next, Enter or Play for a new sequence, or Replay (Alt+R) to hear this one again."
          : "Checked. Press Replay (Alt+R) to hear this one again.",
      );
      opts.onChecked?.({ correct: r.correct, total: r.total, pct }, sent);
    }
  };

  playBtn.addEventListener("click", togglePlay);
  checkBtn.addEventListener("click", check);
  nextBtn.addEventListener("click", () => opts.onNext?.());
  replayBtn.addEventListener("click", replay);
  answer.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (checked) opts.onNext?.();
      else check();
    }
  });

  /**
   * Ctrl+Space, Esc and Alt+R work anywhere on the page, so a keyboard user never has to click
   * first. Returns true when the key was used.
   */
  const onShortcut = (e: KeyboardEvent): boolean => {
    if (e.ctrlKey && !e.altKey && !e.metaKey && (e.code === "Space" || e.key === " ")) {
      e.preventDefault();
      togglePlay();
      return true;
    }
    if (e.key === "Escape" && playing) {
      e.preventDefault();
      stop();
      answer.focus();
      say("Stopped. Press Play to start again.");
      return true;
    }
    if (e.altKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === "r") {
      e.preventDefault();
      if (checked) replay();
      else say("Replay is available after you press Check.");
      return true;
    }
    return false;
  };

  const el = h(
    "div",
    { class: "card stack" },
    h(
      "div",
      { class: "row" },
      lamp.el,
      playBtn,
      h(
        "span",
        { class: "small muted" },
        "Press Play (or Ctrl+Space). The beeps start 1 second later: type what you hear. Esc stops. Enter checks your copy.",
      ),
    ),
    opts.prompt ? h("p", null, opts.prompt) : null,
    answer,
    h("div", { class: "row" }, checkBtn, nextBtn, replayBtn),
    result,
  );

  registerShortcuts(el, answer, onShortcut);

  return {
    el,
    load: (text) => {
      stop();
      sent = text;
      checked = false;
      started = false;
      replayed = false;
      answer.value = "";
      replace(result);
      nextBtn.classList.add("hidden");
      replayBtn.classList.add("hidden");
      say("Press Play (or Ctrl+Space) to start.");
    },
    dispose: stop,
  };
}
