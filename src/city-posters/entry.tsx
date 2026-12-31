import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { getCurrentUserRole, initializeTrustedAuth } from "../authSession";
import { applyGoIrlLaunchContext, resolveGoIrlLaunchContext } from "../clientSurface";
import { DevPanel, shouldShowAdminDevPanel } from "../components/DevPanel";
import { AppErrorBoundary } from "../components/AppErrorBoundary";
import { CityPostersPage } from "./CityPostersPage";
import "../styles.css";
import "../category-cards.css";
import "../responsive-shell.css";
import "./sport-visual-fixture.css";
import "./cinema/cinema-posters.css";
import "../desktop-web-polish.css";

applyGoIrlLaunchContext(document.documentElement, resolveGoIrlLaunchContext({
  telegram: window.Telegram,
  search: window.location.search,
  userAgent: navigator.userAgent,
}));
document.documentElement.classList.add("go-irl-city-posters");


const queryClient = new QueryClient();

function CityPostersAdminDevPanel() {
  const [userRole, setUserRole] = useState(getCurrentUserRole);

  useEffect(() => {
    let active = true;
    void initializeTrustedAuth().then(
      () => { if (active) setUserRole(getCurrentUserRole()); },
      () => { if (active) setUserRole(getCurrentUserRole()); },
    );
    return () => { active = false; };
  }, []);

  return shouldShowAdminDevPanel(userRole) ? <DevPanel /> : null;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <AppErrorBoundary><CityPostersPage /></AppErrorBoundary>
      <AppErrorBoundary optional><CityPostersAdminDevPanel /></AppErrorBoundary>
    </QueryClientProvider>
  </StrictMode>,
);
