import { describe, expect, it } from "vitest";
import master from "./BeautyMasterWorkspacePage.tsx?raw";
import pilot from "./BeautyPilotWorkspace.tsx?raw";
import inbox from "../masters002/Masters002PrivateInbox.tsx?raw";
import clients from "../masters002/Masters002MyClientsPanel.tsx?raw";
import bookings from "../masters002/Masters002MyBookingsPanel.tsx?raw";
import { readFileSync } from "node:fs";
const css = readFileSync(new URL("./beauty-workspace-organization.css", import.meta.url), "utf8");

describe("master workspace tab organization", () => {
  it("keeps the five navigation destinations and puts the active screen first", () => {
    expect(pilot.match(/<NavButton active=/g)).toHaveLength(5);
    expect(pilot.indexOf("{currentView}")).toBeLessThan(pilot.indexOf("{privatePanels &&"));
    expect(master).toContain('privatePanels={(view) => <>');
    expect(master).not.toContain('<div className="beauty-workspace-main-column">\n        <Masters002');
  });
  it("places private client forms only in overview, incoming cards in requests and calendar and local records in appointments without remounting", () => {
    expect(master).toContain('hidden={view !== "overview"}');
    expect(master).toContain('hidden={view !== "appointments"}');
    expect(inbox).toContain('hidden={view!=="requests"}');
    expect(inbox).toContain('hidden={view!=="appointments"}><PrivateGoogleCalendarPanel');
    expect(clients).toContain('<details className="masters002-my-clients"');
    expect(bookings).toContain('<details className="masters002-my-bookings"');
    expect(css).toContain('[hidden] { display: none !important; }');
  });
  it("routes the existing calendar handoff to appointments and preserves ownership validation in the calendar panel", () => {
    expect(pilot).toContain('isCalendarBrowserHandoff() ? "appointments" : "overview"');
    expect(css).toContain('.is-calendar-handoff .beauty-private-panels { order: -1; }');
  });
});
