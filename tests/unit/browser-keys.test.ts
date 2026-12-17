import { describe, expect, it } from "vitest";
import { isBrowserNavKey, isMouseNavButton } from "../../src/ui/browser-keys";

const k = (key: string, mods: { ctrl?: boolean; alt?: boolean; meta?: boolean } = {}) => ({
  key,
  ctrlKey: !!mods.ctrl,
  altKey: !!mods.alt,
  metaKey: !!mods.meta,
});

describe("isBrowserNavKey", () => {
  it("blocks reload keys", () => {
    expect(isBrowserNavKey(k("F5"))).toBe(true);
    expect(isBrowserNavKey(k("r", { ctrl: true }))).toBe(true);
    expect(isBrowserNavKey(k("R", { ctrl: true }))).toBe(true);
  });
  it("blocks back and forward", () => {
    expect(isBrowserNavKey(k("ArrowLeft", { alt: true }))).toBe(true);
    expect(isBrowserNavKey(k("ArrowRight", { alt: true }))).toBe(true);
    expect(isBrowserNavKey(k("BrowserBack"))).toBe(true);
  });
  it("leaves the app's own shortcuts and typing alone", () => {
    expect(isBrowserNavKey(k("r", { alt: true }))).toBe(false); // Replay
    expect(isBrowserNavKey(k(" ", { ctrl: true }))).toBe(false); // Play
    expect(isBrowserNavKey(k("Escape"))).toBe(false);
    expect(isBrowserNavKey(k("r"))).toBe(false);
    expect(isBrowserNavKey(k("ArrowLeft"))).toBe(false);
  });
});

describe("isMouseNavButton", () => {
  it("only the side buttons", () => {
    expect([0, 1, 2, 3, 4].map(isMouseNavButton)).toEqual([false, false, false, true, true]);
  });
});
