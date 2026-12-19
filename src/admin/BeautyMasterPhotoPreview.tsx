import { useEffect, useState } from "react";
import type { LocalPhoto } from "./beautyMasterPhotoDraft";

/** A preview URL exists only while the matching private preview is mounted. */
export function BeautyMasterPhotoPreview({photo}: {photo: LocalPhoto}) {
  const [url,setUrl] = useState("");
  useEffect(()=>{
    const objectUrl = URL.createObjectURL(photo.preview);
    setUrl(objectUrl);
    return ()=>URL.revokeObjectURL(objectUrl);
  },[photo.preview]);
  return url ? <img src={url} alt={`Закрытый предпросмотр: ${photo.name}`} style={{maxWidth:"100%",height:"auto",objectFit:"contain"}} /> : null;
}
