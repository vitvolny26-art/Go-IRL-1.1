// Exact synthetic 1080×1080 JPEG fixture, losslessly compressed for textual CI patches.
import {gunzipSync} from "node:zlib";
export const cpbotSyntheticJpeg = gunzipSync(Buffer.from("H4sIAAAAAAAAA+3MTQ7BQBjG8ffV6Uw7ETpagyJEU6ZCYtmdhYO5ghM4i4VD+DjMSJdY2crzWz755/E3/6QDSRHKUEgZSqVkpBOt41hnnW47GWTD4SCzNp+Ws3xcTKydb+bFclWtq9Fsu9u6Xekq15ywUkpHOtU6dbnN3c/8hUwkalEHvKCW4cCwv1KfmOmd9FfKks+Vmpi/YtHE5jt+UDtgapnA0J7O3Dt9FgAAAAAAAAAAAAAAAAD/5+jvL+8xll0kHAAA","base64"));
