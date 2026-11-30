// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { buildStatusBar, getStatus, setStatus } from "../../src/ui/status-bar";

describe("status bar", () => {
  it("shows messages on the left and the credit with the version on the right", () => {
    const bar = buildStatusBar("9.9.9");
    document.body.replaceChildren(bar);
    setStatus("Playing… Esc stops.");
    expect(bar.querySelector(".statusbar-message")?.textContent).toBe("Playing… Esc stops.");
    expect(bar.querySelector(".statusbar-credit")?.textContent).toBe(
      "Developed by: Vidyasagar Academy | Version 9.9.9",
    );
    expect(bar.querySelector(".statusbar-message")?.getAttribute("aria-live")).toBe("polite");
  });

  it("an empty message returns to Ready.", () => {
    setStatus("Something");
    setStatus("");
    expect(getStatus()).toBe("Ready.");
  });
});
