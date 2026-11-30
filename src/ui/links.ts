/**
 * Clickable links. Every address shown in the app goes through here, so a click opens it in the
 * student's own browser (or mail program) through the app's narrow opener permission.
 */

import { errorText, openExternal } from "../api";
import { h, toast } from "./dom";

/**
 * Full address to open: adds https:// to bare web addresses like "vsa.edu.in/software" and writes
 * a bare host as "https://host/", the same form the opener permission rules are matched against.
 */
export function linkTarget(address: string): string {
  if (/^mailto:/i.test(address)) return address;
  if (/^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/.test(address)) return `mailto:${address}`;
  const full = /^https?:/i.test(address) ? address : `https://${address}`;
  try {
    return new URL(full).href;
  } catch {
    return full;
  }
}

/** A link that opens `address` when clicked; `label` defaults to the address as written. */
export function extLink(
  address: string,
  label: string = address,
  className = "",
): HTMLAnchorElement {
  const url = linkTarget(address);
  const a = h(
    "a",
    { class: `ext-link ${className}`.trim(), href: url, title: `Open ${url}` },
    label,
  ) as HTMLAnchorElement;
  a.addEventListener("click", (e) => {
    e.preventDefault();
    openExternal(url).catch((err) => toast(errorText(err), "error"));
  });
  return a;
}
