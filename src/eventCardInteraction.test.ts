import { describe, expect, it } from "vitest";
import { eventCardMembership } from "./eventCardInteraction";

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
