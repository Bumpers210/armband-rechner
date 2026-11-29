import { createServer } from "node:http";
import { pathToFileURL } from "node:url";
import { buildMerchantFeed, loadMerchantCatalog } from "../lib/merchant-feed.mjs";

export const merchantFeedPath = "/merchant-feed.xml";

export function createMerchantFeedServer({ loadCatalog = loadMerchantCatalog, loadOffer } = {}) {
  return createServer(async (request, response) => {
    response.setHeader("Cache-Control", "no-store");
    if (request.url !== merchantFeedPath) {
      response.writeHead(404).end();
      return;
    }
    if (request.method !== "GET") {
      response.writeHead(405, { Allow: "GET" }).end();
      return;
    }

    let xml;
    try {
      xml = await buildMerchantFeed(loadCatalog(), loadOffer);
    } catch (error) {
      console.error("Produktfeed nicht verfügbar.", error.message);
      response.writeHead(503, {
        "Content-Type": "text/plain; charset=utf-8",
        "Retry-After": "60",
      }).end("Der Produktfeed ist vorübergehend nicht verfügbar.\n");
      return;
    }
    response.writeHead(200, { "Content-Type": "application/rss+xml; charset=utf-8" }).end(xml);
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  createMerchantFeedServer().listen(8787, "127.0.0.1", () => {
    console.log(`http://127.0.0.1:8787${merchantFeedPath}`);
  });
}
