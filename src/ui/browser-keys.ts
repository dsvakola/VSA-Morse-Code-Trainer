/**
 * The window is a web view, so it still obeys browser keys: Ctrl+R and F5 reload the page and
 * Alt+Left / Alt+Right go back and forward. A reload rebuilds the room from scratch, which sent a
 * learner in a lesson straight back to the lessons list (Ctrl+R is one key away from Alt+R,
 * Replay). These keys mean nothing in a desktop app, so they are switched off.
 */
export function isBrowserNavKey(
  e: Pick<KeyboardEvent, "key" | "ctrlKey" | "altKey" | "metaKey">,
): boolean {
  const k = e.key;
  if (k === "F5" || k === "BrowserRefresh" || k === "BrowserBack" || k === "BrowserForward")
    return true;
  if ((e.ctrlKey || e.metaKey) && !e.altKey && k.toLowerCase() === "r") return true;
  if (e.altKey && !e.ctrlKey && (k === "ArrowLeft" || k === "ArrowRight")) return true;
  return false;
}

/** Mouse buttons 3 and 4 are the side "back" and "forward" buttons. */
export function isMouseNavButton(button: number): boolean {
  return button === 3 || button === 4;
}

export function blockBrowserNavigation(): void {
  document.addEventListener(
    "keydown",
    (e) => {
      if (isBrowserNavKey(e)) e.preventDefault();
    },
    true,
  );
  for (const type of ["mousedown", "mouseup", "auxclick"] as const) {
    document.addEventListener(
      type,
      (e) => {
        if (isMouseNavButton(e.button)) e.preventDefault();
      },
      true,
    );
  }
}
