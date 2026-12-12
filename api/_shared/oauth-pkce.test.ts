import {describe,it,expect} from "vitest";
import {verifyS256,exactRedirect} from "./oauth-pkce.js";
describe("OAuth DEV validation",()=>{
 const v="dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
 const c="E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";
 it("accepts RFC S256 vector",()=>expect(verifyS256(v,c)).toBe(true));
 it("rejects wrong verifier",()=>expect(verifyS256("x".repeat(43),c)).toBe(false));
 it("rejects short verifier",()=>expect(verifyS256("x",c)).toBe(false));
 it("rejects plain challenge",()=>expect(verifyS256(v,v)).toBe(false));
 const allowed=["https://example.invalid/callback"];
 it("accepts exact registered redirect",()=>expect(exactRedirect(allowed[0],allowed)).toBe(true));
 it("rejects redirect query injection",()=>expect(exactRedirect(allowed[0]+"?next=evil",allowed)).toBe(false));
 it("rejects HTTP even if registered",()=>expect(exactRedirect("http://example.invalid/callback",["http://example.invalid/callback"])).toBe(false));
});

 it("rejects trailing newline without throwing",()=>{expect(verifyS256("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk","E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM\n")).toBe(false);});
