/**
 * The status bar along the bottom of the window: what just happened and what to do next on the
 * left, who made the app and which version it is on the right.
 */

import { appInfo } from "../api";
import { h } from "./dom";

const DEFAULT_MESSAGE = "Ready.";

let messageEl: HTMLElement | null = null;
let current = DEFAULT_MESSAGE;

/** Shows a message at the bottom left. An empty message returns to "Ready.". */
export function setStatus(message: string): void {
  current = message || DEFAULT_MESSAGE;
  if (messageEl) messageEl.textContent = current;
}

/** The message currently shown (also used by tests). */
export function getStatus(): string {
  return current;
}

/** Builds the bar. The version starts from the build and is replaced by the one Rust reports. */
export function buildStatusBar(version: string): HTMLElement {
  messageEl = h("span", { class: "statusbar-message", role: "status", "aria-live": "polite" });
  messageEl.textContent = current;
  const credit = h(
    "span",
    { class: "statusbar-credit" },
    `Developed by: Vidyasagar Academy | Version ${version}`,
  );

  appInfo()
    .then((info) => {
      credit.textContent = `Developed by: Vidyasagar Academy | Version ${info.version}`;
    })
    .catch(() => {
      /* keep the build-time version */
    });

  return h("footer", { class: "statusbar" }, messageEl, credit);
}
