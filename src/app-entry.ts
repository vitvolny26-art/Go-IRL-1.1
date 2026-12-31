import "./city-posters/city-posters.css";
import { installClientErrorReporting } from "./clientErrorReporting";
import { registerPwaServiceWorker } from "./pwaRegistration";

installClientErrorReporting();

if (import.meta.env.PROD) registerPwaServiceWorker();

const normalizedPath = window.location.pathname.replace(/\/+$/, "") || "/";

if (normalizedPath === "/city-posters") {
  void import("./city-posters/entry");
} else if (normalizedPath === "/cinema/approval") {
  void import("./cinema-approval/entry");
} else {
  void import("./main");
}
