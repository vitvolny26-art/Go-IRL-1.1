import { describe, expect, it } from "vitest";
import { cinemaSocialMovieLink, cinemaSocialMovieTarget } from "./cinemaSocialLink";
const movie = "a1111111-2222-4333-8444-555555555555";
describe("SOCIAL008 movie detail links", () => {
  it("builds exact canonical link and consumes attribution independently", () => {
    const link = cinemaSocialMovieLink(movie, "olomouc");
    expect(link).toBe("https://go-irl.fun/city-posters?movie="+movie+"&city=olomouc");
    expect(cinemaSocialMovieTarget(new URL(link+"&source=facebook&medium=post").search, ["olomouc"])).toEqual({movieId:movie, cityId:"olomouc"});
  });
  it.each(["?movie=other&city=olomouc","?movie="+movie+"&city=unknown","?movie="+movie+"&movie="+movie+"&city=olomouc","?movie="+movie+"&city=olomouc&city=brno"] )("rejects malformed/ambiguous target %s", (query) => {
    expect(cinemaSocialMovieTarget(query, ["olomouc", "brno"])).toBeNull();
  });
  it("rejects injection into links", () => expect(cinemaSocialMovieLink(movie,"olomouc&foo=x")).toBeNull());
});
