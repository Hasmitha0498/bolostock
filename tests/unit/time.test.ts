import { describe, expect, it } from "vitest";
import { resolveSalonTime } from "@/lib/time";

/** A salon-time (IST) instant, e.g. ist("2026-12-01T23:50"). */
const ist = (local: string) => new Date(`${local}:00+05:30`);
const at = (local: string) => ({ ok: true, at: ist(local).toISOString() });
const morning = ist("2026-12-01T09:00");

describe("resolveSalonTime", () => {
  it("reads a bare hour from 1 to 8 as afternoon or evening", () => {
    expect(resolveSalonTime("TOMORROW", { time: "02:00" }, morning)).toEqual(at("2026-12-02T14:00"));
    expect(resolveSalonTime("TOMORROW", { time: "2:30" }, morning)).toEqual(at("2026-12-02T14:30"));
    expect(resolveSalonTime("TOMORROW", { time: "08:00" }, morning)).toEqual(at("2026-12-02T20:00"));
    expect(resolveSalonTime("TOMORROW", { time: "01:00" }, morning)).toEqual(at("2026-12-02T13:00"));
  });

  it("reads 9 to 12 as morning or noon", () => {
    expect(resolveSalonTime("TOMORROW", { time: "09:00" }, morning)).toEqual(at("2026-12-02T09:00"));
    expect(resolveSalonTime("TOMORROW", { time: "11:00" }, morning)).toEqual(at("2026-12-02T11:00"));
    expect(resolveSalonTime("TOMORROW", { time: "12:00" }, morning)).toEqual(at("2026-12-02T12:00"));
  });

  it("follows am or pm when it was spoken", () => {
    expect(resolveSalonTime("TOMORROW", { time: "05:00", meridiem: "PM" }, morning)).toEqual(at("2026-12-02T17:00"));
    expect(resolveSalonTime("TOMORROW", { time: "10:00", meridiem: "AM" }, morning)).toEqual(at("2026-12-02T10:00"));
    expect(resolveSalonTime("TOMORROW", { time: "12:00", meridiem: "PM" }, morning)).toEqual(at("2026-12-02T12:00"));
    expect(resolveSalonTime("TOMORROW", { time: "09:00", meridiem: "PM" }, morning)).toEqual(at("2026-12-02T21:00"));
  });

  it("accepts a 24-hour time as said", () => {
    expect(resolveSalonTime("TOMORROW", { time: "14:00" }, morning)).toEqual(at("2026-12-02T14:00"));
  });

  it("keeps bookings within 08:00 to 22:00", () => {
    expect(resolveSalonTime("TOMORROW", { time: "07:00", meridiem: "AM" }, morning)).toEqual({ ok: false, code: "TIME_OUTSIDE_HOURS" });
    expect(resolveSalonTime("TOMORROW", { time: "12:00", meridiem: "AM" }, morning)).toEqual({ ok: false, code: "TIME_OUTSIDE_HOURS" });
    expect(resolveSalonTime("TOMORROW", { time: "11:00", meridiem: "PM" }, morning)).toEqual({ ok: false, code: "TIME_OUTSIDE_HOURS" });
    expect(resolveSalonTime("TOMORROW", { time: "22:30" }, morning)).toEqual({ ok: false, code: "TIME_OUTSIDE_HOURS" });
    expect(resolveSalonTime("TOMORROW", { time: "08:00", meridiem: "AM" }, morning)).toEqual(at("2026-12-02T08:00"));
    expect(resolveSalonTime("TOMORROW", { time: "10:00", meridiem: "PM" }, morning)).toEqual(at("2026-12-02T22:00"));
  });

  it("resolves tomorrow in salon time across midnight", () => {
    // 23:50 on 1 December: "tomorrow at 10" is 2 December.
    expect(resolveSalonTime("TOMORROW", { time: "10:00" }, ist("2026-12-01T23:50"))).toEqual(at("2026-12-02T10:00"));
    // 00:10 IST on 2 December is still 1 December in UTC; tomorrow is 3 December.
    expect(resolveSalonTime("TOMORROW", { time: "10:00" }, ist("2026-12-02T00:10"))).toEqual(at("2026-12-03T10:00"));
  });

  it("books today only while the time is still ahead", () => {
    const afternoon = ist("2026-12-01T15:00");
    expect(resolveSalonTime("TODAY", { time: "05:00" }, afternoon)).toEqual(at("2026-12-01T17:00"));
    expect(resolveSalonTime("TODAY", { time: "02:00" }, afternoon)).toEqual({ ok: false, code: "TIME_PASSED" });
    expect(resolveSalonTime("TODAY", { time: "03:00" }, afternoon)).toEqual({ ok: false, code: "TIME_PASSED" });
  });

  it("assumes today when no day was said, and asks for the day once the time has gone", () => {
    expect(resolveSalonTime(null, { time: "05:00" }, ist("2026-12-01T15:00"))).toEqual(at("2026-12-01T17:00"));
    expect(resolveSalonTime(null, { time: "02:00" }, ist("2026-12-01T15:00"))).toEqual({ ok: false, code: "DAY_MISSING" });
    // At 23:50 a bare "10" is not silently moved to tomorrow.
    expect(resolveSalonTime(null, { time: "10:00" }, ist("2026-12-01T23:50"))).toEqual({ ok: false, code: "DAY_MISSING" });
  });

  it("resolves an ISO date in salon time and refuses past or impossible dates", () => {
    expect(resolveSalonTime("2026-12-05", { time: "11:00" }, morning)).toEqual(at("2026-12-05T11:00"));
    expect(resolveSalonTime("2026-11-30", { time: "11:00" }, morning)).toEqual({ ok: false, code: "TIME_PASSED" });
    expect(resolveSalonTime("2026-02-30", { time: "11:00" }, morning)).toEqual({ ok: false, code: "DAY_INVALID" });
    expect(resolveSalonTime("next week", { time: "11:00" }, morning)).toEqual({ ok: false, code: "DAY_INVALID" });
  });

  it("needs a time", () => {
    expect(resolveSalonTime("TOMORROW", { time: null }, morning)).toEqual({ ok: false, code: "TIME_MISSING" });
    expect(resolveSalonTime("TOMORROW", { time: "2pm" }, morning)).toEqual({ ok: false, code: "TIME_INVALID" });
    expect(resolveSalonTime("TOMORROW", { time: "25:00" }, morning)).toEqual({ ok: false, code: "TIME_INVALID" });
  });
});
