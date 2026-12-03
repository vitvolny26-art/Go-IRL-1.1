import type { MouseEvent } from "react";

export function eventCardMembership(isOrganizer: boolean, joined: boolean) {
  return isOrganizer ? "organizer" : joined ? "joined" : "none";
}

export function shouldOpenEventCard(event: MouseEvent<HTMLElement>) {
  const target = event.target;
  return !event.defaultPrevented && target instanceof Element &&
    event.currentTarget.contains(target) &&
    !target.closest('button, a, input, select, textarea, label, summary, [role="button"], [role="dialog"], .sport-card-top-actions, .activity-card-footer, .sport-card-members-preview');
}
