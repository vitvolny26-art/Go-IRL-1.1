import { describe, expect, it } from "vitest";
import { cezfestHierarchyDemo } from "../activityHierarchyDemo";
import { findHierarchyLeafForSheet, findHierarchyProgramForSheet, findSportActivityForSheet, hierarchyProgramSignature } from "./OrganizerEventDetailsPortal";

describe("OrganizerEventDetailsPortal hierarchy lookup", () => {
  it("matches the generic festival sheet after displayed emoji stripping", () => {
    const root = cezfestHierarchyDemo.find((activity) => activity.id === "demo-cezfest-2026")!;

    expect(findSportActivityForSheet(
      cezfestHierarchyDemo,
      "en",
      "ČEZFEST 2026",
      "Festival with separate sport and culture programs.",
    )?.id).toBe(root.id);
  });

  it("finds the opened event among repeated events with the same title", () => {
    const first = cezfestHierarchyDemo[0];
    const repeated = { ...first, id: "next-week", organizerKey: "telegram:other" };
    const title = first.title.en;
    expect(findSportActivityForSheet([first, repeated], "en", title, first.description.en, "next-week")?.organizerKey).toBe("telegram:other");
    expect(findSportActivityForSheet([first], "en", title, first.description.en, "missing")).toBeNull();
  });

  it("builds a festival program only for a hierarchy root sheet", () => {
    const rootProgram = findHierarchyProgramForSheet(
      cezfestHierarchyDemo,
      "en",
      "ČEZFEST 2026",
      "Festival with separate sport and culture programs.",
    );
    const categoryProgram = findHierarchyProgramForSheet(
      cezfestHierarchyDemo,
      "en",
      "ČEZFEST — Sport",
      "Festival sport program.",
    );

    expect(rootProgram?.root.id).toBe("demo-cezfest-2026");
    expect(rootProgram?.eventCount).toBe(5);
    expect(categoryProgram).toBeNull();
  });

  it("returns leaf context only for a concrete hierarchy event", () => {
    const running = findHierarchyLeafForSheet(
      cezfestHierarchyDemo,
      "en",
      "ČEZFEST — 🏃 Running",
      "A concrete festival sport event.",
    );
    const category = findHierarchyLeafForSheet(
      cezfestHierarchyDemo,
      "en",
      "ČEZFEST — Sport",
      "Festival sport program.",
    );

    expect(running?.id).toBe("demo-cezfest-running");
    expect(category).toBeNull();
  });

  it("produces a stable signature and changes it when visible program data changes", () => {
    const program = findHierarchyProgramForSheet(
      cezfestHierarchyDemo,
      "en",
      "ČEZFEST 2026",
      "Festival with separate sport and culture programs.",
    )!;
    const stable = hierarchyProgramSignature(program, "en");
    const changed = hierarchyProgramSignature({
      ...program,
      sections: program.sections.map((section, index) => index === 0
        ? { ...section, events: section.events.map((activity, eventIndex) => eventIndex === 0 ? { ...activity, time: "11:30" } : activity) }
        : section),
    }, "en");

    expect(hierarchyProgramSignature(program, "en")).toBe(stable);
    expect(changed).not.toBe(stable);
  });
});
