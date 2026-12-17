// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const played: string[] = [];
let finishPlayback: (() => void) | null = null;
const stopPlayback = vi.fn(() => {
  finishPlayback?.();
  finishPlayback = null;
});
const recordAnswer = vi.fn();

vi.mock("../../src/ui/morse", () => ({
  signalLamp: () => ({ el: document.createElement("div"), set: () => {} }),
  playText: (text: string) => {
    played.push(text);
    return new Promise<void>((resolve) => {
      finishPlayback = resolve;
    });
  },
  stopPlayback: () => stopPlayback(),
}));
vi.mock("../../src/state/progress", () => ({
  recordAnswer: (...a: unknown[]) => recordAnswer(...a),
  noteActivity: () => {},
}));

import { GET_READY_MS, copyExercise } from "../../src/ui/copy-exercise";
import { getStatus } from "../../src/ui/status-bar";

function setup(withNext = true, passPct?: () => number) {
  const rounds = ["AAA", "BBB", "CCC"];
  let n = 0;
  const onChecked = vi.fn();
  const ex: ReturnType<typeof copyExercise> = copyExercise({
    recordStats: true,
    onChecked,
    passPct,
    onNext: withNext ? () => ex.load(rounds[++n % rounds.length]) : undefined,
  });
  ex.load(rounds[0]);
  document.body.replaceChildren(ex.el);
  const q = <T extends HTMLElement>(sel: string) => ex.el.querySelector(sel) as T;
  const buttons = () => Array.from(ex.el.querySelectorAll("button"));
  const btn = (label: string) => buttons().find((b) => b.textContent?.includes(label))!;
  return {
    ex,
    onChecked,
    answer: q<HTMLTextAreaElement>("textarea"),
    status: () => getStatus(),
    btn,
    hidden: (label: string) => btn(label).classList.contains("hidden"),
  };
}

const press = (el: HTMLElement, init: KeyboardEventInit) =>
  el.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init }));
const ready = () => vi.advanceTimersByTime(GET_READY_MS);

describe("copyExercise", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    played.length = 0;
    finishPlayback = null;
    stopPlayback.mockClear();
    recordAnswer.mockClear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("Play puts the cursor in the answer box at once and starts the beeps after 1 second", () => {
    const t = setup();
    t.btn("Play").click();
    expect(document.activeElement).toBe(t.answer);
    expect(t.status()).toMatch(/Get ready.*1 second/);
    vi.advanceTimersByTime(GET_READY_MS - 1);
    expect(played).toEqual([]); // not yet
    vi.advanceTimersByTime(1);
    expect(played).toEqual(["AAA"]);
    expect(t.status()).toMatch(/Playing/);
  });

  it("Esc during the get-ready second cancels the start: no beeps at all", () => {
    const t = setup();
    t.btn("Play").click();
    vi.advanceTimersByTime(400);
    press(t.answer, { key: "Escape" });
    vi.advanceTimersByTime(5000);
    expect(played).toEqual([]);
    expect(t.status()).toMatch(/Stopped/);
    expect(t.btn("Play")).toBeTruthy();
  });

  it("pressing Play again during the get-ready second cancels it (no double start)", () => {
    const t = setup();
    t.btn("Play").click();
    t.btn("Stop").click();
    vi.advanceTimersByTime(5000);
    expect(played).toEqual([]);
  });

  it("the result turns green at the pass mark given (80%), not only above 90%", () => {
    const t = setup(true, () => 80);
    t.answer.value = "aax"; // 2 of 3 = 67%: below 80
    t.btn("Check").click();
    expect(t.ex.el.querySelector(".feedback")?.classList.contains("ok")).toBe(false);
    const u = setup(true, () => 60);
    u.answer.value = "aax"; // 67% is at or above 60
    u.btn("Check").click();
    expect(u.ex.el.querySelector(".feedback")?.classList.contains("ok")).toBe(true);
  });

  it("without a pass mark the result turns green at 90%", () => {
    const t = setup();
    t.answer.value = "aaa";
    t.btn("Check").click();
    expect(t.ex.el.querySelector(".feedback")?.classList.contains("ok")).toBe(true);
  });

  it("Play after Check clears the old answer and plays a NEW sequence", () => {
    const t = setup();
    t.answer.value = "aaa";
    t.btn("Check").click();
    expect(t.answer.value).toBe("aaa"); // typed text stays after Check
    t.btn("Play").click();
    ready();
    expect(t.answer.value).toBe("");
    expect(played).toEqual(["BBB"]);
    expect(t.status()).toMatch(/Playing/);
    expect(t.hidden("Next")).toBe(true);
    expect(t.hidden("Replay")).toBe(true);
  });

  it("Ctrl+Space does the same as the Play button after Check", () => {
    const t = setup();
    t.btn("Check").click();
    press(t.answer, { ctrlKey: true, code: "Space", key: " " });
    expect(t.status()).toMatch(/Previous answer cleared/);
    ready();
    expect(played).toEqual(["BBB"]);
    expect(t.answer.value).toBe("");
  });

  it("without a Next action, Play after Check simply plays the same text", () => {
    const t = setup(false);
    t.btn("Check").click();
    t.btn("Play").click();
    ready();
    expect(played).toEqual(["AAA"]);
  });

  it("Play after a finished but unchecked sequence clears the box and starts a NEW sequence", async () => {
    const t = setup();
    t.btn("Play").click();
    ready();
    t.answer.value = "aaa";
    finishPlayback?.();
    await Promise.resolve();
    press(t.answer, { ctrlKey: true, code: "Space", key: " " });
    ready();
    expect(t.answer.value).toBe("");
    expect(played).toEqual(["AAA", "BBB"]);
  });

  it("Play after stopping in the middle (unchecked) starts a NEW sequence on an empty box", () => {
    const t = setup();
    t.btn("Play").click();
    ready();
    t.answer.value = "aa";
    press(t.answer, { ctrlKey: true, code: "Space", key: " " }); // stops
    expect(t.status()).toMatch(/Stopped/);
    press(t.answer, { ctrlKey: true, code: "Space", key: " " }); // starts again
    ready();
    expect(t.answer.value).toBe("");
    expect(played).toEqual(["AAA", "BBB"]);
  });

  it("without a Next action, Play on an unchecked sequence clears the box and repeats it", () => {
    const t = setup(false);
    t.btn("Play").click();
    ready();
    t.answer.value = "aa";
    t.btn("Stop").click();
    t.btn("Play").click();
    ready();
    expect(t.answer.value).toBe("");
    expect(played).toEqual(["AAA", "AAA"]);
  });

  it("Play twice stops the playback and says so", () => {
    const t = setup();
    t.btn("Play").click();
    ready();
    t.btn("Stop").click();
    expect(stopPlayback).toHaveBeenCalled();
    expect(t.status()).toMatch(/Stopped/);
    expect(t.btn("Play")).toBeTruthy();
  });

  it("Esc stops playback from the answer box and from a button", () => {
    const t = setup();
    t.btn("Play").click();
    ready();
    press(t.answer, { key: "Escape" });
    expect(t.status()).toMatch(/Stopped/);
    t.btn("Play").click();
    ready();
    press(t.btn("Stop"), { key: "Escape" });
    expect(t.status()).toMatch(/Stopped/);
  });

  it("Replay appears only after Check, clears the box and plays the SAME sequence", () => {
    const t = setup();
    expect(t.hidden("Replay")).toBe(true);
    t.answer.value = "aaa";
    t.btn("Check").click();
    expect(t.hidden("Replay")).toBe(false);
    t.btn("Replay").click();
    expect(t.status()).toMatch(/not scored/);
    ready();
    expect(played).toEqual(["AAA"]);
    expect(t.answer.value).toBe("");
    expect(document.activeElement).toBe(t.answer);
    expect(t.hidden("Replay")).toBe(true);
  });

  it("Alt+R replays after Check, and explains itself before Check", () => {
    const t = setup();
    press(t.answer, { altKey: true, key: "r" });
    expect(played).toEqual([]);
    expect(t.status()).toMatch(/after you press Check/);
    t.btn("Check").click();
    press(t.answer, { altKey: true, key: "r" });
    ready();
    expect(played).toEqual(["AAA"]);
  });

  it("a replayed answer is not scored again (no double statistics, no double unlock)", () => {
    const t = setup();
    t.answer.value = "aaa";
    t.btn("Check").click();
    expect(t.onChecked).toHaveBeenCalledTimes(1);
    const recorded = recordAnswer.mock.calls.length;
    t.btn("Replay").click();
    t.answer.value = "aaa";
    t.btn("Check").click();
    expect(t.onChecked).toHaveBeenCalledTimes(1);
    expect(recordAnswer.mock.calls.length).toBe(recorded);
    expect(t.status()).toMatch(/not scored/);
    // A fresh round is scored again
    t.btn("Next").click();
    t.answer.value = "bbb";
    t.btn("Check").click();
    expect(t.onChecked).toHaveBeenCalledTimes(2);
  });

  it("finishing playback returns the cursor to the answer box", async () => {
    const t = setup();
    t.btn("Play").click();
    ready();
    t.answer.blur();
    finishPlayback?.();
    await vi.advanceTimersByTimeAsync(0);
    expect(document.activeElement).toBe(t.answer);
    expect(t.status()).toMatch(/Finished/);
  });

  it("Enter checks, then Enter again goes to the next round", () => {
    const t = setup();
    t.answer.value = "aaa";
    press(t.answer, { key: "Enter" });
    expect(t.onChecked).toHaveBeenCalledTimes(1);
    press(t.answer, { key: "Enter" });
    expect(t.answer.value).toBe("");
  });

  describe("shortcuts work anywhere on the page (no click needed first)", () => {
    const ctrlSpace = { ctrlKey: true, code: "Space", key: " " };

    it("Ctrl+Space with nothing focused starts the sequence and puts the cursor in the box", () => {
      const t = setup();
      (document.activeElement as HTMLElement | null)?.blur();
      press(document.body, ctrlSpace);
      expect(document.activeElement).toBe(t.answer);
      expect(t.status()).toMatch(/Get ready/);
      ready();
      expect(played).toEqual(["AAA"]);
    });

    it("Ctrl+Space with the cursor on a button starts it and swallows the Space key-up", () => {
      const t = setup();
      const check = t.btn("Check");
      check.focus();
      press(check, ctrlSpace);
      ready();
      expect(played).toEqual(["AAA"]);
      const up = new KeyboardEvent("keyup", {
        bubbles: true,
        cancelable: true,
        code: "Space",
        key: " ",
      });
      check.dispatchEvent(up);
      expect(up.defaultPrevented).toBe(true); // so the focused button is not also "clicked"
    });

    it("Esc anywhere cancels the get-ready pause", () => {
      const t = setup();
      t.btn("Play").click();
      press(document.body, { key: "Escape" });
      vi.advanceTimersByTime(5000);
      expect(played).toEqual([]);
      expect(t.status()).toMatch(/Stopped/);
    });

    it("Alt+R anywhere replays after Check", () => {
      const t = setup();
      t.btn("Check").click();
      press(document.body, { altKey: true, key: "r" });
      ready();
      expect(played).toEqual(["AAA"]);
    });

    it("typing in some other text field is never taken as a shortcut", () => {
      const t = setup();
      const other = document.createElement("input");
      other.type = "text";
      document.body.append(other);
      press(other, ctrlSpace);
      vi.advanceTimersByTime(5000);
      expect(played).toEqual([]);
      expect(t.status()).toMatch(/Press Play/);
    });

    it("an exercise that is no longer on the page ignores the keys", () => {
      const t = setup();
      t.ex.el.remove();
      press(document.body, ctrlSpace);
      vi.advanceTimersByTime(5000);
      expect(played).toEqual([]);
    });
  });
});
