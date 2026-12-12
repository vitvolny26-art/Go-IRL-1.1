import { mcpHandler } from "./_shared/go-irl-mcp.js";
import { publicApi, publicRpc } from "./_shared/unified-public-api.js";
import { handleCinemaApproval } from "./_shared/cinema-route-handlers/approval.js";
import { handleCinemaDailyPublish } from "./_shared/cinema-route-handlers/daily-publish.js";
import { handleCinemaSrCatalogPlan } from "./_shared/cinema-route-handlers/sr-catalog-plan.js";
import { handleCinemaSrPreflight } from "./_shared/cinema-route-handlers/sr-preflight.js";
import { handleCinemaSrSequenceReview } from "./_shared/cinema-route-handlers/sr-sequence-review.js";

const handlers = {
  approval: handleCinemaApproval,
  "daily-publish": handleCinemaDailyPublish,
  "sr-catalog-plan": handleCinemaSrCatalogPlan,
  "sr-preflight": handleCinemaSrPreflight,
  "sr-sequence-review": handleCinemaSrSequenceReview,
} as const;

const notFound = () => new Response(JSON.stringify({ error: "cinema_route_not_found" }), {
  status: 404,
  headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
});

export default {
  async fetch(request: Request) {
    const incoming = new URL(request.url);
    if (incoming.searchParams.get("route") === "mcp") return mcpHandler()(request);
    const route = incoming.searchParams.get("route") as keyof typeof handlers | null;
    if (route && ["public-cities","public-movies","public-screenings","public-events","public-search"].includes(route)) {
      const target = new URL(incoming);
      target.pathname = "/api/v1/" + route.slice(7);
      target.searchParams.delete("route");
      return publicApi(publicRpc)(new Request(target, request));
    }
    const handler = route && Object.prototype.hasOwnProperty.call(handlers, route) ? handlers[route] : undefined;
    if (!handler) return notFound();

    const target = new URL(incoming);
    target.pathname = `/api/cinema/${route}`;
    target.searchParams.delete("route");
    return handler(new Request(target, request));
  },
};
