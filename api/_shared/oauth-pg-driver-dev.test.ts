import {describe,it,expect,vi} from "vitest";
import {createDevPgQuery} from "./oauth-pg-driver-dev.js";
describe("DEV pg adapter",()=>{
 it("passes SQL and values separately",async()=>{
 const query=vi.fn(async()=>({rows:[{count:1}]}));
 const run=createDevPgQuery({query});
 expect(await run("select $1",["fixture'"])).toEqual([{count:1}]);
 expect(query).toHaveBeenCalledWith("select $1",["fixture'"]);
 });
});
