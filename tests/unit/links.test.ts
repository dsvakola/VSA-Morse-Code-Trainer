// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

const openExternal = vi.fn(() => Promise.resolve());
vi.mock("../../src/api", () => ({
  openExternal: (url: string) => openExternal(url),
  errorText: (e: unknown) => String(e),
}));

import { extLink, linkTarget } from "../../src/ui/links";

describe("linkTarget", () => {
  it("adds https:// to bare web addresses and keeps full ones", () => {
    expect(linkTarget("vsa.edu.in/software")).toBe("https://vsa.edu.in/software");
    expect(linkTarget("www.arrl.org")).toBe("https://www.arrl.org/");
    expect(linkTarget("https://lcwo.net/")).toBe("https://lcwo.net/");
    expect(linkTarget("mailto:softinquiry@vsa.edu.in")).toBe("mailto:softinquiry@vsa.edu.in");
  });
  it("turns an e-mail address into a mailto: link", () => {
    expect(linkTarget("softinquiry@vsa.edu.in")).toBe("mailto:softinquiry@vsa.edu.in");
  });
});

describe("extLink", () => {
  beforeEach(() => openExternal.mockClear());

  it("shows the address as written and opens the full address when clicked", () => {
    const a = extLink("cwops.org/cw-academy/");
    document.body.replaceChildren(a);
    expect(a.textContent).toBe("cwops.org/cw-academy/");
    const click = new MouseEvent("click", { bubbles: true, cancelable: true });
    a.dispatchEvent(click);
    expect(click.defaultPrevented).toBe(true); // the page never navigates away
    expect(openExternal).toHaveBeenCalledWith("https://cwops.org/cw-academy/");
  });

  it("can show a different label", () => {
    expect(extLink("lcwo.net", "LCWO").textContent).toBe("LCWO");
  });
});

describe("addresses shown on the About page are all allowed by the opener permission", () => {
  it("every Related resources address matches a rule in capabilities/default.json", async () => {
    const { readFileSync } = await import("node:fs");
    const about = readFileSync("src/pages/about.ts", "utf8");
    const block = about.slice(about.indexOf("const RESOURCES"), about.indexOf("const LIBRARIES"));
    const addresses = [...block.matchAll(/"((?:[a-z0-9-]+\.)+[a-z]{2,}[^"\s]*)"/g)].map(
      (m) => m[1],
    );
    expect(addresses.length).toBeGreaterThanOrEqual(5);
    const cap = JSON.parse(readFileSync("src-tauri/capabilities/default.json", "utf8"));
    const rules: string[] = cap.permissions
      .filter((p: unknown) => typeof p === "object")
      .flatMap((p: { allow: Array<{ url: string }> }) => p.allow.map((a) => a.url));
    for (const address of addresses) {
      const url = linkTarget(address);
      const ok = rules.some((r) => (r.endsWith("*") ? url.startsWith(r.slice(0, -1)) : url === r));
      expect(ok, `${url} is not allowed`).toBe(true);
    }
  });
});
