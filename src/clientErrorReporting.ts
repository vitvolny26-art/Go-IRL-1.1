declare const __GO_IRL_COMMIT__: string;

export type ClientErrorKind = "render" | "error" | "rejection";
export type ClientErrorReport = {
  p_kind: ClientErrorKind;
  p_message: string;
  p_source: string;
  p_route: string;
  p_surface: "telegram" | "pwa" | "web";
  p_version: string;
};

const maxReportsPerPage = 5;
const chunkErrorPattern = /dynamically imported module|importing a module script failed|unable to preload css|loading chunk/i;
// Connection loss, cancelled requests and browser noise say nothing about the app.
const ignoredPattern = /^(?:TypeError: )?(?:failed to fetch|load failed|networkerror\b.*|network request failed|fetch failed)\.?$|resizeobserver loop|^script error\.?$|aborterror|the operation was aborted|signal is aborted/i;

export const describeError = (error: unknown): string => {
  if (error instanceof Error) return `${error.name}: ${error.message}`;
  if (typeof error === "string") return error;
  if (error && typeof error === "object") {
    const { code, message } = error as { code?: unknown; message?: unknown };
    return [code, message].filter((part) => typeof part === "string").join(": ");
  }
  return "";
};

export const isChunkLoadError = (error: unknown) => chunkErrorPattern.test(describeError(error));

export const shouldReportError = (message: string) => Boolean(message) && !ignoredPattern.test(message);

/** Personal data never belongs in a report; the database repeats this cleaning. */
export const cleanErrorMessage = (message: string) => message
  .slice(0, 1_000)
  .replace(/[a-z][a-z0-9+.-]*:\/\/\S+/gi, "[url]")
  .replace(/[^\s@]+@[^\s@]+/g, "[email]")
  .replace(/(?=[\w-]*\d)[\w-]{20,}/g, "[id]")
  .replace(/\d{5,}/g, "[n]")
  .slice(0, 200)
  .trim();

/** First frame inside our own bundle, for example `App:12:3400`. */
export const errorSource = (stack: string | undefined) => {
  const match = /\/(?:assets|src)\/(?:[\w-]+\/)*([\w.-]+?)(?:-go-irl-v0-[\w-]+)?\.(?:js|tsx?)[^:\s)]*:(\d+):(\d+)/.exec(stack || "");
  return match ? `${match[1]}:${match[2]}:${match[3]}` : "";
};

/** Known word segments only, so names, slugs and identifiers never leave the device. */
export const reportRoute = (pathname: string) => {
  const [first = ""] = pathname.toLowerCase().split("/").filter(Boolean);
  return /^[a-z][a-z-]{0,30}$/.test(first) ? `/${first}` : "/";
};

const reportSurface = (): ClientErrorReport["p_surface"] => {
  if (window.Telegram?.WebApp?.initData) return "telegram";
  return window.matchMedia?.("(display-mode: standalone)").matches ? "pwa" : "web";
};

const sendReport = (report: ClientErrorReport) => {
  const url = import.meta.env.VITE_SUPABASE_URL;
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!import.meta.env.PROD || !url || !key) return;
  void fetch(`${url}/rest/v1/rpc/go_irl_report_client_error`, {
    method: "POST",
    keepalive: true,
    headers: { apikey: key, "Content-Type": "application/json" },
    body: JSON.stringify(report),
  }).catch(() => undefined);
};

export const createErrorReporter = (
  send: (report: ClientErrorReport) => void,
  context: () => Pick<ClientErrorReport, "p_route" | "p_surface" | "p_version">,
) => {
  const seen = new Set<string>();
  return (kind: ClientErrorKind, error: unknown) => {
    try {
      const description = describeError(error);
      if (!shouldReportError(description)) return;
      const message = cleanErrorMessage(description);
      const source = errorSource(error instanceof Error ? error.stack : undefined);
      const key = `${message}|${source}`;
      if (seen.has(key) || seen.size >= maxReportsPerPage) return;
      seen.add(key);
      send({ p_kind: kind, p_message: message, p_source: source, ...context() });
    } catch { /* reporting must never cause another failure */ }
  };
};

export const reportClientError = createErrorReporter(sendReport, () => ({
  p_route: reportRoute(window.location.pathname),
  p_surface: reportSurface(),
  p_version: typeof __GO_IRL_COMMIT__ === "string" ? __GO_IRL_COMMIT__ : "unknown",
}));

let installed = false;
export function installClientErrorReporting() {
  if (installed || typeof window === "undefined") return;
  installed = true;
  window.addEventListener("error", (event) => {
    // Browser extensions run their own scripts inside the page.
    if (event.filename && !event.filename.startsWith(window.location.origin)) return;
    reportClientError("error", event.error || event.message);
  });
  window.addEventListener("unhandledrejection", (event) => reportClientError("rejection", event.reason));
}
