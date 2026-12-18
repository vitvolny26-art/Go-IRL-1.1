import { useEffect, useState } from "react";
import { getCurrentAuthSession, getTrustedAccessToken, initializeTrustedAuth } from "../authSession";
import { beginGoogleWebAuth } from "../auth/googleWebAuth";

const readTicket = () => {
  if (window.top !== window.self) return "";
  const fragment = new URLSearchParams(window.location.hash.slice(1));
  const value = fragment.get("ticket") ?? "";
  return fragment.getAll("ticket").length === 1 && /^[A-Za-z0-9_-]{43}$/.test(value) ? value : "";
};
const signedInWithGoogle = () => {
  const session = getCurrentAuthSession();
  return session?.source === "trusted-provider" && session.user.provider === "google"
    && session.expiresAt > Date.now() / 1000 + 60;
};

export default function McpConsentPage() {
  const [ticket] = useState(readTicket);
  const [ready, setReady] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let cancelled = false;
    if (ticket) void initializeTrustedAuth().catch(() => null).then(() => {
      if (!cancelled) { setSignedIn(signedInWithGoogle()); setReady(true); }
    });
    return () => { cancelled = true; };
  }, [ticket]);

  const signIn = async () => {
    setError("");
    setBusy(true);
    try { await beginGoogleWebAuth(); }
    catch { setError("Couldn't open Google sign-in. Try again."); setBusy(false); }
  };
  const decide = async (choice: "approve" | "deny") => {
    setError("");
    setBusy(true);
    try {
      const token = choice === "approve" ? await getTrustedAccessToken() : null;
      if (choice === "approve" && (!token || !signedInWithGoogle())) {
        setSignedIn(false);
        setError("Sign in with Google again before approving.");
        return;
      }
      const response = await fetch("/oauth/mcp/decision", {
        method: "POST", credentials: "same-origin", redirect: "error", cache: "no-store",
        headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) },
        body: JSON.stringify({ ticket, choice }),
      });
      if (!response.ok) {
        if (response.status === 401) {
          setSignedIn(false);
          setError("Sign in with Google again before approving.");
        } else if (response.status === 400 || response.status === 404) {
          setError("This request is no longer available. Start again in ChatGPT.");
        } else setError("Couldn't finish the request. Try again from ChatGPT.");
        return;
      }
      const result: { redirect?: string } = await response.json();
      const next = new URL(result.redirect ?? "");
      if (next.origin !== "https://chatgpt.com" || next.username || next.password || next.hash
        || next.pathname !== "/connector_platform_oauth_redirect") throw new Error("invalid_callback");
      window.location.replace(next.href);
    } catch {
      setError("Couldn't return to ChatGPT. Start again there.");
    } finally { setBusy(false); }
  };

  return <main className="app">
    <h1>Connect GO IRL to ChatGPT</h1>
    <p>Allow ChatGPT to read the public GO IRL catalog. It cannot change your account or publish anything.</p>
    {!ticket ? <p role="alert">This request is missing or expired. Start again in ChatGPT.</p> : <>
      {!ready ? <p role="status">Checking sign-in…</p> : (
        signedIn
          ? <button type="button" disabled={busy} onClick={() => void decide("approve")}>Allow catalog access</button>
          : <button type="button" disabled={busy} onClick={() => void signIn()}>Sign in with Google</button>
      )}
      {" "}<button type="button" disabled={busy} onClick={() => void decide("deny")}>Don’t allow</button>
      {error ? <p role="alert">{error}</p> : null}
    </>}
  </main>;
}
