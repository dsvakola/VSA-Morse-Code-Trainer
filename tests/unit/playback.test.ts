import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MorseAudioPlayer, defaultLoopGapMs, tailSeconds } from "../../src/audio/playback";
import type { MorseEvent } from "../../src/engine/types";

const ev = (type: "on" | "off", kind: MorseEvent["kind"], durationMs: number): MorseEvent =>
  ({ type, kind, durationMs }) as MorseEvent;

class FakeParam {
  value = 0;
  setValueAtTime() {
    return this;
  }
  linearRampToValueAtTime() {
    return this;
  }
  cancelScheduledValues() {
    return this;
  }
}
class FakeNode {
  gain = new FakeParam();
  frequency = new FakeParam();
  type = "";
  connect() {}
  disconnect() {}
  start() {}
  stop() {}
}
class FakeAudioContext {
  static outputLatency = 0.2;
  state = "running";
  destination = {};
  baseLatency = 0.01;
  get outputLatency() {
    return FakeAudioContext.outputLatency;
  }
  get currentTime() {
    return Date.now() / 1000;
  }
  createGain() {
    return new FakeNode();
  }
  oscillators = 0;
  createOscillator() {
    this.oscillators++;
    return new FakeNode();
  }
  resume() {
    return Promise.resolve();
  }
}

describe("tailSeconds", () => {
  it("adds the device latency plus a 400 ms margin", () => {
    expect(tailSeconds(0.2, 0.01)).toBeCloseTo(0.6);
    expect(tailSeconds(undefined, 0.02)).toBeCloseTo(0.42);
    expect(tailSeconds(undefined, undefined)).toBeCloseTo(0.4);
    expect(tailSeconds(Number.NaN, 0)).toBeCloseTo(0.4);
  });
});

describe("defaultLoopGapMs", () => {
  it("uses the word gap, else 7 dits", () => {
    expect(defaultLoopGapMs([ev("off", "inter-word-gap", 420)])).toBe(420);
    expect(defaultLoopGapMs([ev("on", "dit", 60)])).toBe(420);
    expect(defaultLoopGapMs([ev("on", "dah", 180)])).toBe(420);
  });
});

describe("MorseAudioPlayer end of sequence", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000_000);
    (globalThis as unknown as { window: unknown }).window = { AudioContext: FakeAudioContext };
  });
  afterEach(() => {
    vi.useRealTimers();
    delete (globalThis as unknown as { window?: unknown }).window;
  });

  const events = [ev("on", "dit", 100), ev("off", "intra-char-gap", 100), ev("on", "dah", 300)];

  it("waits for the device latency before finishing", async () => {
    const player = new MorseAudioPlayer();
    const done = vi.fn();
    await player.playEvents(events, { onFinished: done });
    // Sequence = 120 ms lead-in + 500 ms; latency tail = 0.2 + 0.4 s
    await vi.advanceTimersByTimeAsync(620 + 500);
    expect(done).not.toHaveBeenCalled();
    expect(player.getIsPlaying()).toBe(true);
    await vi.advanceTimersByTimeAsync(150);
    expect(done).toHaveBeenCalledTimes(1);
    expect(player.getIsPlaying()).toBe(false);
  });

  it("reports onStopped, not onFinished, when stopped early", async () => {
    const player = new MorseAudioPlayer();
    const done = vi.fn();
    const stopped = vi.fn();
    await player.playEvents(events, { onFinished: done, onStopped: stopped });
    player.stop();
    await vi.advanceTimersByTimeAsync(2000);
    expect(stopped).toHaveBeenCalledTimes(1);
    expect(done).not.toHaveBeenCalled();
  });

  it("reports onStopped for the previous run when a new one replaces it", async () => {
    const player = new MorseAudioPlayer();
    const stopped = vi.fn();
    await player.playEvents(events, { onStopped: stopped });
    await player.playEvents(events);
    expect(stopped).toHaveBeenCalledTimes(1);
  });

  it("keeps one inaudible stream running after the first play, so the device never sleeps", async () => {
    const player = new MorseAudioPlayer();
    expect(player.isKeepAliveRunning()).toBe(false);
    await player.playEvents(events);
    expect(player.isKeepAliveRunning()).toBe(true);
    await vi.advanceTimersByTimeAsync(5000); // sequence finished, voice released
    expect(player.getIsPlaying()).toBe(false);
    expect(player.isKeepAliveRunning()).toBe(true);
    await player.playEvents(events);
    await player.playEvents(events);
    expect(player.isKeepAliveRunning()).toBe(true);
  });

  it("does not start a second keep-alive stream on later plays", async () => {
    const player = new MorseAudioPlayer();
    await player.playEvents(events);
    await player.playEvents(events);
    const ctx = (player as unknown as { audioCtx: FakeAudioContext }).audioCtx;
    // 2 playback voices + exactly 1 keep-alive oscillator
    expect(ctx.oscillators).toBe(3);
  });
});
