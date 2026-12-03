import { describe, expect, it, vi, afterEach } from "vitest";
import type { MouseEvent } from "react";
import { eventCardMembership, shouldOpenEventCard } from "./eventCardInteraction";

describe("event card membership", () => {
  it("distinguishes confirmed participants from nonparticipants", () => {
    expect(eventCardMembership(false, false)).toBe("none");
    expect(eventCardMembership(false, true)).toBe("joined");
  });
  it("prioritizes organizer status regardless of membership", () => {
    expect(eventCardMembership(true, false)).toBe("organizer");
    expect(eventCardMembership(true, true)).toBe("organizer");
  });
});

describe("card surface clicks", () => {
  class TestElement {
    constructor(private excluded = false) {}
    closest(selector: string) {
      expect(selector).toContain("button");
      expect(selector).toContain(".activity-card-footer");
      expect(selector).toContain(".sport-card-top-actions");
      expect(selector).toContain(".sport-card-members-preview");
      return this.excluded ? this : null;
    }
  }
  afterEach(() => vi.unstubAllGlobals());
  const click = (excluded: boolean, contained = true, defaultPrevented = false) => {
    vi.stubGlobal("Element", TestElement);
    return shouldOpenEventCard({ target: new TestElement(excluded), currentTarget: { contains: () => contained }, defaultPrevented } as unknown as MouseEvent<HTMLElement>);
  };
  it("opens free surface", () => expect(click(false)).toBe(true));
  it("ignores excluded controls", () => expect(click(true)).toBe(false));
  it("ignores portal targets and prevented clicks", () => {
    expect(click(false, false)).toBe(false);
    expect(click(false, true, true)).toBe(false);
  });
});
