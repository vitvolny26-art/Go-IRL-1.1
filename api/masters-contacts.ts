import { createVercelHandler } from "./_shared/vercel-handler.js";
import { handleBeautyContactPublication } from "./_shared/beauty-contact-publication.js";
import { productionBeautyContactDependencies } from "./_shared/beauty-contact-production.js";

/** Only published contact URLs. Server verifies JWT and profile ownership for PUT. */
export default createVercelHandler(async request => {
  try {
    return await handleBeautyContactPublication(request, productionBeautyContactDependencies());
  } catch {
    return new Response(JSON.stringify({ error: "contacts_unavailable" }), {
      status: 503, headers: { "content-type": "application/json", "cache-control": "no-store" },
    });
  }
});
