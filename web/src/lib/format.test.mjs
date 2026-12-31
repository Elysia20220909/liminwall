import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { beforeEach, describe, it } from "node:test";

// format.ts imports the locale through the `@/` alias, which Node does not resolve by itself.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier !== "@/i18n/config") return nextResolve(specifier, context);
    return nextResolve(new URL("../i18n/config.ts", import.meta.url).href, context);
  },
});

// format.ts watches the page from the moment it is loaded, so the page has to exist before.
const listeners = new Set();
globalThis.document = {
  visibilityState: "visible",
  addEventListener(type, listener) {
    if (type === "visibilitychange") listeners.add(listener);
  },
};

let built = 0;
Intl.DateTimeFormat = class extends Intl.DateTimeFormat {
  constructor(...args) {
    super(...args);
    if (args.length > 0) built++;
  }
};

// The zone of the browser changes while the tab is in the background, for example on a journey.
function returnToTabIn(zone) {
  document.visibilityState = "hidden";
  for (const listener of listeners) listener();
  process.env.TZ = zone;
  document.visibilityState = "visible";
  for (const listener of listeners) listener();
}

process.env.TZ = "Asia/Tokyo";
const { createDateFormatter, fmtDateTime } = await import("./format.ts");

const TIME = "2026-12-06T00:00:00Z";
const CLOCK = { hour: "2-digit", minute: "2-digit" };

describe("dates after a change of the time zone", () => {
  beforeEach(() => returnToTabIn("Asia/Tokyo"));

  it("follow the new zone in the default format", () => {
    assert.equal(fmtDateTime(TIME), "2026/12/06 09:00");
    returnToTabIn("America/New_York");
    assert.equal(fmtDateTime(TIME), "2026/12/05 19:00");
  });

  it("follow the new zone in a format with options", () => {
    assert.equal(fmtDateTime(TIME, CLOCK), "09:00");
    returnToTabIn("America/New_York");
    assert.equal(fmtDateTime(TIME, CLOCK), "19:00");
  });

  it("follow the new zone in a formatter that a component keeps", () => {
    const clock = createDateFormatter(CLOCK);
    assert.equal(clock.format(new Date(TIME)), "09:00");
    returnToTabIn("America/New_York");
    assert.equal(clock.format(new Date(TIME)), "19:00");
  });

  it("use one formatter for as long as the zone stays the same", () => {
    built = 0;
    const clock = createDateFormatter(CLOCK);
    for (let i = 0; i < 20; i++) {
      clock.format(new Date(TIME));
      if (i % 5 === 0) returnToTabIn("Asia/Tokyo");
    }
    assert.equal(built, 1);
  });
});
