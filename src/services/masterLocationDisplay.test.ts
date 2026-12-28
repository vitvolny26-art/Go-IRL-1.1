import { describe, expect, it } from "vitest";
import { masterLocationDisplay } from "./masterLocationDisplay";

describe("master public address display", () => {
  it("uses a single city and a comma instead of a dash for the massage location", () => {
    expect(masterLocationDisplay("Olomouc — centrum","olomouc","ru")).toEqual({city:"Оломоуц",detail:"Centrum",formatted:"Оломоуц, Centrum"});
    expect(masterLocationDisplay("Olomouc — centrum","olomouc","cs").formatted).toBe("Olomouc, Centrum");
  });
  it("preserves street text and removes only an edge city", () => {
    expect(masterLocationDisplay("Dolní náměstí 22/43, Olomouc","olomouc","ru").formatted).toBe("Оломоуц, Dolní náměstí 22/43");
    expect(masterLocationDisplay("Olomouc","olomouc","ru").formatted).toBe("Оломоуц");
    expect(masterLocationDisplay("Brno — centrum","brno","cs").formatted).toBe("Brno, Centrum");
    expect(masterLocationDisplay("U Olomouc 123","olomouc","cs").detail).toBe("U Olomouc 123");
  });
});
