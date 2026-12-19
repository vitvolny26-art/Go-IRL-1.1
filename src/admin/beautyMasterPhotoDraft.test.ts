import { describe, expect, it } from "vitest";
import { inspectPhotoBytes, maxPhotoBytes, maxPhotoCount, maxPhotoTotalBytes, reviewPhotoMaterials, validatePhotoFile, type LocalPhoto } from "./beautyMasterPhotoDraft";
const meta = (id="a",draftId="hair"):LocalPhoto=>({id,draftId,name:"price.png",type:"image/png",bytes:12,width:100,height:80,preview:new Blob(["test"],{type:"image/png"}),gallery:false});
const file = {name:"price.png",type:"image/png",size:100};

describe("private photo intake",()=>{
  it("accepts supported extensions and matching MIME only",()=>{
    expect(()=>validatePhotoFile(file,[])).not.toThrow();
    expect(()=>validatePhotoFile({name:"work.JPG",type:"image/jpeg",size:1},[])).not.toThrow();
    expect(()=>validatePhotoFile({name:"work.webp",type:"image/webp",size:1},[])).not.toThrow();
    for(const invalid of [{...file,name:"a.svg"},{...file,type:"image/svg+xml"},{...file,name:"../a.png"},{...file,name:"a\u0000.png"},{...file,type:""}]) expect(()=>validatePhotoFile(invalid,[])).toThrow("invalid_photo");
  });
  it("bounds size, count and aggregate original bytes",()=>{
    expect(()=>validatePhotoFile({...file,size:0},[])).toThrow("photo_limit");
    expect(()=>validatePhotoFile({...file,size:maxPhotoBytes+1},[])).toThrow("photo_limit");
    expect(()=>validatePhotoFile(file,Array.from({length:maxPhotoCount},()=>({bytes:1})))).toThrow("photo_limit");
    expect(()=>validatePhotoFile(file,Array.from({length:3},()=>({bytes:maxPhotoTotalBytes/3})))).toThrow("photo_limit");
  });
  it("rejects non-image and wrong signature before decoder",()=>{
    for(const type of ["image/png","image/jpeg","image/webp"] as const) expect(()=>inspectPhotoBytes(new TextEncoder().encode("<svg></svg>").buffer,type)).toThrow("invalid_photo");
  });
  it("retains explicit gallery choice and photo source, not image bytes or URLs",()=>{
    const photo={...meta(),gallery:true};
    const review=reviewPhotoMaterials("hair",[photo],"a");
    expect(review).toEqual({photoSourceId:"a",media:[{id:"a",draftId:"hair",name:"price.png",type:"image/png",bytes:12,width:100,height:80,gallery:true}]});
    expect("preview" in review.media[0]).toBe(false);
    photo.gallery=false;
    expect(review.media[0].gallery).toBe(true);
  });
  it("rejects a foreign photo, missing source, or duplicate ID",()=>{
    expect(()=>reviewPhotoMaterials("massage",[meta()],null)).toThrow("invalid_photo");
    expect(()=>reviewPhotoMaterials("hair",[],"a")).toThrow("invalid_photo");
    expect(()=>reviewPhotoMaterials("hair",[meta(),meta()],null)).toThrow("invalid_photo");
    expect(reviewPhotoMaterials("massage",[],null)).toEqual({photoSourceId:null,media:[]});
  });
  it("does not promote a gallery choice automatically",()=>{
    expect(reviewPhotoMaterials("hair",[meta()],null).media[0].gallery).toBe(false);
    expect(()=>reviewPhotoMaterials("hair",[{...meta(),width:100000}],null)).toThrow("invalid_photo");
  });
});
