import {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {describe,it,expect} from "vitest";
import {ChatGPTLinkSection,chatGPTDevOrigin,isChatGPTLinkVisible} from "./ChatGPTLinkSection";
import type {Language} from "../types";
describe("DEV ChatGPT account linking UI",()=>{
 const render=(flag:unknown,origin=chatGPTDevOrigin,trustedSession=true,language:Language="en")=>renderToStaticMarkup(createElement(ChatGPTLinkSection,{flag,origin,trustedSession,language}));
 it("defaults to hidden and requires the exact string true",()=>{
  for(const flag of [undefined,false,true,"false","TRUE","1",""])expect(render(flag)).toBe("");
 });
 it("rejects production, arbitrary previews, lookalike origins and anonymous sessions",()=>{
  for(const origin of ["https://go-irl.fun","https://go-irl-1-1.vercel.app","https://example.com",chatGPTDevOrigin+".example.com","http://"+chatGPTDevOrigin.slice(8)])expect(render("true",origin)).toBe("");
  expect(render("true",chatGPTDevOrigin,false)).toBe("");
  expect(isChatGPTLinkVisible("true",chatGPTDevOrigin,true)).toBe(true);
 });
 it("renders a same-origin POST without credentials or account transfer",()=>{
  const html=render("true");
  expect(html).toContain('method="post"');
  expect(html).toContain('action="/auth/openai/start"');
  expect(html).toContain('type="submit"');
  expect(html).not.toContain("access_token");
  expect(html).not.toContain('type="hidden"');
  expect(html).not.toContain("Transfer");
 });
 it("renders all six locales",()=>{
  for(const language of ["ru","uk","cs","en","pl","sk"] as const)expect(render("true",chatGPTDevOrigin,true,language)).toContain("ChatGPT");
 });
});
