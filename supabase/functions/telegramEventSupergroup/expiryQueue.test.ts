import { describe, expect, it, vi } from "vitest";
import { maintainExpiredCityPosterPublications } from "./cityPostersPublication.ts";

type Row = {
  event_id: string; city_id: string; telegram_chat_id: number; telegram_message_id: number;
  published_at: string; expires_at: string; updated_at: string; next_delete_at: string | null;
  deleted_at: string | null; delete_state: string; delete_attempts: number;
  mtproto_required: boolean; publication_fingerprint: string | null; last_error: string | null;
};
type Filter = (r: Row) => boolean;
const iso = (hours: number) => new Date(Date.now()+hours*3600_000).toISOString();
const row = (id: number, overrides: Partial<Row> = {}): Row => ({
  event_id: `00000000-0000-4000-8000-${String(id).padStart(12,"0")}`,city_id:"olomouc",
  telegram_chat_id:-1001234567890,telegram_message_id:id,published_at:iso(-72),expires_at:iso(-24),
  updated_at:iso(-2),next_delete_at:null,deleted_at:null,delete_state:"pending",delete_attempts:0,
  mtproto_required:false,publication_fingerprint:null,last_error:null,...overrides
});
const terminal = "terminal_telegram_delete:telegram_deleteMessage_failed:message can't be deleted";
type QueryResult = {data: Row[] | Row | null,error:null};
class FakeQuery implements PromiseLike<QueryResult> {
  filters: Filter[] = [];
  patch: Partial<Row> | null = null;
  fields = "*";
  sort: keyof Row | null = null;
  max = Infinity;
  one = false;
  constructor(private db: FakeDb) {}
  select(fields = "*"){ this.fields=fields;return this; }
  update(patch:Partial<Row>){this.patch=patch;return this;}
  eq(key:keyof Row,value:unknown){this.filters.push(r=>r[key]===value);return this;}
  is(key:keyof Row,value:null){this.filters.push(r=>r[key]===value);return this;}
  lte(key:keyof Row,value:string){this.filters.push(r=>typeof r[key]==="string"&&Date.parse(String(r[key]))<=Date.parse(value));return this;}
  lt(key:keyof Row,value:string){this.filters.push(r=>typeof r[key]==="string"&&Date.parse(String(r[key]))<Date.parse(value));return this;}
  or(expr:string){
    const prefix="next_delete_at.is.null,next_delete_at.lte.";
    if(!expr.startsWith(prefix))throw new Error("unexpected OR: "+expr);
    this.filters.push(r=>r.next_delete_at===null||Date.parse(r.next_delete_at)<=Date.parse(expr.slice(prefix.length)));
    return this;
  }
  order(key:keyof Row){this.sort=key;return this;}
  limit(max:number){this.max=max;return this;}
  maybeSingle(){this.one=true;return this;}
  then<TResult1 = QueryResult, TResult2 = never>(onfulfilled?: ((value:QueryResult)=>TResult1|PromiseLike<TResult1>)|null,onrejected?:((reason:unknown)=>TResult2|PromiseLike<TResult2>)|null):PromiseLike<TResult1|TResult2>{
    return Promise.resolve().then(()=>{
      this.db.before?.(this);
      let matched=this.db.rows.filter(r=>this.filters.every(f=>f(r)));
      if(this.sort){const key=this.sort;matched.sort((a,b)=>String(a[key]).localeCompare(String(b[key])))}
      matched=matched.slice(0,this.max);
      if(this.patch){this.db.writes.push({patch:this.patch,count:matched.length});matched.forEach(r=>Object.assign(r,this.patch));}
      const values=matched.map(r=>this.fields==="*"?{...r}:Object.fromEntries(this.fields.split(",").map(k=>[k,r[k as keyof Row]])) as Row);
      return {data:this.one?(values[0]??null):values,error:null} as QueryResult;
    }).then(onfulfilled,onrejected);
  }
}
class FakeDb {
  writes: {patch:Partial<Row>,count:number}[]=[];
  before?: (q:FakeQuery)=>void;
  constructor(public rows:Row[]){}
  from(table:string){expect(table).toBe("city_posters_telegram_publications");return new FakeQuery(this);}
}
const run=(db:FakeDb,telegram:ReturnType<typeof vi.fn>,dryRun=false,limit=100)=>
  maintainExpiredCityPosterPublications({supabase:db as never,telegramApi:telegram as never,dryRun,limit});
describe("DEL000 real Edge expiry function with synthetic PostgREST and Telegram",()=>{
  it("dry-run selects all 37 eligible legacy rows, preserves three live cards and makes no writes or Telegram calls",async()=>{
    const db=new FakeDb([...Array.from({length:37},(_,i)=>row(i+1,{last_error:terminal})),...Array.from({length:3},(_,i)=>row(38+i,{expires_at:iso(24)}))]);
    db.rows.push(row(41,{delete_state:"claimed",last_error:terminal}));
    const before=structuredClone(db.rows),tg=vi.fn();
    const result=await run(db,tg,true);
    expect(result.checked).toBe(37);expect(db.rows).toEqual(before);
    expect(db.writes).toEqual([]);expect(tg).not.toHaveBeenCalled();
  });
  it("routes legacy terminal rows straight to fallback without repeating forbidden Bot API deletion",async()=>{
    const db=new FakeDb([...Array.from({length:37},(_,i)=>row(i+1,{last_error:terminal})),...Array.from({length:3},(_,i)=>row(38+i,{expires_at:iso(24)}))]),tg=vi.fn();
    const result=await run(db,tg);
    expect(result.checked).toBe(37);expect(result.fallback).toBe(37);expect(tg).not.toHaveBeenCalled();
    expect(db.rows.slice(0,37).every(r=>r.delete_state==="fallback_pending"&&r.mtproto_required&&!r.deleted_at)).toBe(true);
    expect(db.rows.slice(37).every(r=>r.delete_state==="pending"&&!r.mtproto_required&&!r.deleted_at)).toBe(true);
  });
  it("does not select an active card, future retry, already deleted card or future fallback",async()=>{
    const db=new FakeDb([row(1,{expires_at:iso(2)}),row(2,{next_delete_at:iso(2)}),row(3,{deleted_at:iso(-1)}),row(4,{delete_state:"fallback_pending",mtproto_required:true,next_delete_at:iso(2)})]),tg=vi.fn();
    const before=structuredClone(db.rows);
    const result=await run(db,tg);expect(result.checked).toBe(0);expect(tg).not.toHaveBeenCalled();expect(db.rows).toEqual(before);
  });
  it("rejects a row whose expiry is refreshed after selection before any destructive external call",async()=>{
    const r=row(1,{published_at:iso(-10)}),db=new FakeDb([r]),tg=vi.fn().mockResolvedValue(true);
    db.before=q=>{if(q.patch?.delete_state==="claimed"){r.expires_at=iso(24);r.updated_at=iso(0);}};
    const result=await run(db,tg);
    expect(tg).not.toHaveBeenCalled();expect(r.deleted_at).toBeNull();expect(r.delete_state).toBe("pending");expect(result.deleted).toBe(0);
  });
  it("rechecks the exact claim immediately before Telegram if a publisher refreshed it",async()=>{
    const r=row(1,{published_at:iso(-10)}),db=new FakeDb([r]),tg=vi.fn().mockResolvedValue(true);
    db.before=q=>{if(q.patch===null&&r.delete_state==="claimed"){r.expires_at=iso(24);r.updated_at=iso(0);}};
    const result=await run(db,tg);expect(result.deleted).toBe(0);expect(tg).not.toHaveBeenCalled();expect(r.deleted_at).toBeNull();
  });
  it("does not reset a stale claim for a still-active publication",async()=>{
    const r=row(1,{expires_at:iso(24),delete_state:"claimed",updated_at:iso(-2)}),db=new FakeDb([r]),tg=vi.fn();
    const before=structuredClone(r);const result=await run(db,tg);expect(result.checked).toBe(0);expect(r).toEqual(before);expect(tg).not.toHaveBeenCalled();
  });
  it("uses a bounded batch, not 37 unbounded requests",async()=>{
    const db=new FakeDb(Array.from({length:37},(_,i)=>row(i+1,{last_error:terminal}))),tg=vi.fn();
    const result=await run(db,tg,false,25);
    expect(result.checked).toBe(25);expect(db.rows.filter(r=>r.delete_state==="fallback_pending")).toHaveLength(25);expect(tg).not.toHaveBeenCalled();
  });
  it("routes a newly rejected Bot API deletion to fallback with no deleted receipt",async()=>{
    const r=row(1,{published_at:iso(-10)}),db=new FakeDb([r]),tg=vi.fn().mockRejectedValue(new Error("message can't be deleted"));
    const result=await run(db,tg);
    expect(tg).toHaveBeenCalledTimes(1);expect(result.fallback).toBe(1);expect(r.delete_state).toBe("fallback_pending");expect(r.mtproto_required).toBe(true);expect(r.deleted_at).toBeNull();
  });
  it("does not mark deleted when Telegram returns false",async()=>{
    const r=row(1,{published_at:iso(-10)}),db=new FakeDb([r]),tg=vi.fn().mockResolvedValue(false);
    const result=await run(db,tg);expect(result.deleted).toBe(0);expect(r.deleted_at).toBeNull();expect(r.delete_state).toBe("pending");
  });
  it("acknowledged ordinary deletion counts once and closes only the exact claimed row",async()=>{
    const r=row(1,{published_at:iso(-10)}),db=new FakeDb([r]),tg=vi.fn().mockResolvedValue(true);
    const result=await run(db,tg);expect(result.deleted).toBe(1);expect(r.delete_state).toBe("deleted");expect(r.deleted_at).not.toBeNull();
    const again=await run(db,tg);expect(again.checked).toBe(0);expect(tg).toHaveBeenCalledTimes(1);
  });
  it("does not close a publication refreshed during the Telegram call",async()=>{
    const r=row(1,{published_at:iso(-10)}),db=new FakeDb([r]),tg=vi.fn().mockImplementation(async()=>{r.expires_at=iso(24);r.updated_at=iso(0);r.telegram_message_id=999;return true});
    const result=await run(db,tg);expect(result.deleted).toBe(0);expect(r.deleted_at).toBeNull();expect(r.telegram_message_id).toBe(999);
  });
});
