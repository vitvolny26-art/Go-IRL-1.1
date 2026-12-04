import { describe, expect, it } from "vitest";
import { uniqueEventsById } from "./uniqueEventsById";
describe("event card deduplication", () => {
  const a = { id: "a", title: "Volleyball" };
  const b = { id: "b", title: "Volleyball" };
  it("keeps distinct events with identical titles and removes duplicate IDs", () => {
    expect(uniqueEventsById([a, { ...a }, b])).toEqual([a, b]);
  });
  it("allocates each event once across sections and fills limits after filtering", () => {
    const seen = new Set<string>();
    expect(uniqueEventsById([a, b], seen, 1)).toEqual([a]);
    expect(uniqueEventsById([a, a, b], seen, 1)).toEqual([b]);
    expect(uniqueEventsById([a, b], seen)).toEqual([]);
  });
  it("does not share state across independent pages", () => {
    expect(uniqueEventsById([a])).toEqual([a]);
    expect(uniqueEventsById([a])).toEqual([a]);
  });
});
