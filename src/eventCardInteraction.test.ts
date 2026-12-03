// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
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
  const card = document.createElement("article");
  card.innerHTML = '<img id="photo"><div id="body"></div><button><span id="button"></span></button><div class="activity-card-footer"><span id="footer"></span></div><div class="sport-card-top-actions"><span id="share"></span></div><div class="sport-card-members-preview"><span id="member"></span></div>';
  const click = (target: Element, defaultPrevented = false) => shouldOpenEventCard({ target, currentTarget: card, defaultPrevented } as unknown as MouseEvent<HTMLElement>);
  it("opens artwork and free surface", () => {
    for (const id of ["photo", "body"]) expect(click(card.querySelector("#" + id)!)).toBe(true);
    expect(click(card)).toBe(true);
  });
  it("ignores controls, footer, top actions and roster", () => {
    for (const id of ["button", "footer", "share", "member"]) expect(click(card.querySelector("#" + id)!)).toBe(false);
  });
  it("ignores portal targets and prevented clicks", () => {
    expect(click(document.createElement("div"))).toBe(false);
    expect(click(card, true)).toBe(false);
  });
});
