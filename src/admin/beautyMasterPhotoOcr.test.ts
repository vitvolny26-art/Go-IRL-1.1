import {describe,it,expect} from 'vitest';
import {preparePhotoOcr, recognizePhoto} from './beautyMasterPhotoOcr';
import type {LocalPhoto} from './beautyMasterPhotoDraft';
describe('review-only photo OCR',()=>{
  it('keeps raw text and explicit price/duration',()=>{expect(preparePhotoOcr([{rawValue:'Массаж от 500 Kč 45 мин'}])).toEqual({raw:'Массаж от 500 Kč 45 мин',text:'Массаж | от 500 Kč | 45 мин'});});
  it('keeps ranges',()=>{expect(preparePhotoOcr([{rawValue:'Стрижка 400–600 Kč'}]).text).toBe('Стрижка | 400–600 Kč | ');});
  it('does not invent currency or discard headings',()=>{expect(preparePhotoOcr([{rawValue:'Прайс\nМаникюр 300'}]).text).toBe('Прайс\nМаникюр 300');});
  it('rejects empty',()=>{expect(()=>preparePhotoOcr([{rawValue:' '}])).toThrow('ocr_invalid');});
  it('rejects controls',()=>{expect(()=>preparePhotoOcr([{rawValue:'x\u0000'}])).toThrow('ocr_invalid');});
  it('rejects excessive lines',()=>{expect(()=>preparePhotoOcr([{rawValue:'x\n'.repeat(501)}])).toThrow('ocr_limit');});
  it('rejects excessive bytes',()=>{expect(()=>preparePhotoOcr([{rawValue:'x'.repeat(262145)}])).toThrow('ocr_invalid');});
  it('rejects cross-draft recognition',async()=>{let error='';try{await recognizePhoto({draftId:'a'} as LocalPhoto,'b');}catch(e){error=(e as Error).message;}expect(error).toBe('ocr_wrong_draft');});
});
