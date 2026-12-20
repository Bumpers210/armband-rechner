import type { MetadataRoute } from "next";

import { siteTarget } from "@/config/site-target";
import { visibleProducts, type PublicProduct } from "@/content/products";
import { siteContent } from "@/content/site-content";

export const dynamic = "force-static";

// Significant content, structured-data and link changes from verified production releases.
// Advance these dates when the corresponding public pages change, not on every build.
const offerMarkupPublishedAt = "2026-12-01T18:36:01Z"; // Run 46715821257
const setSeoPublishedAt = "2026-12-03T17:55:12Z";
const matchingLinksPublishedAt = "2026-12-06T11:20:09Z"; // Run 47642841375
const buyerGuidesUpdatedAt = "2026-12-20";
const editorialPublishedAtBySku: Partial<Record<string, string>> = {
  "CP-2026-0008": offerMarkupPublishedAt,
  "CP-2026-0009": offerMarkupPublishedAt,
  "CP-2026-0010": setSeoPublishedAt,
  "CP-2026-0011": offerMarkupPublishedAt,
  "CP-2026-0012": setSeoPublishedAt,
  "CP-2026-0013": offerMarkupPublishedAt,
  "CP-2026-0014": offerMarkupPublishedAt,
  "CP-2026-0015": setSeoPublishedAt,
  "CP-2026-0016": "2026-12-06T10:09:02Z", // Run 47636075839: verified bead size.
  "CP-2026-0017": offerMarkupPublishedAt,
  "CP-2026-0018": setSeoPublishedAt,
  "CP-2026-0019": "2026-12-10T19:27:31Z", // Run 48627547422: revised SEO title.
  "CP-2026-0020": offerMarkupPublishedAt,
  "CP-2026-0021": matchingLinksPublishedAt,
  "CP-2026-0023": "2026-11-25", // Run 45696180811: corrected inquiry markup.
  "CP-2026-0024": offerMarkupPublishedAt,
  "CP-2026-0025": matchingLinksPublishedAt,
  "CP-2026-0026": offerMarkupPublishedAt,
  "CP-2026-0027": matchingLinksPublishedAt,
  "CP-2026-0028": matchingLinksPublishedAt,
  "CP-2026-0029": matchingLinksPublishedAt,
  "CP-2026-0030": offerMarkupPublishedAt,
  "CP-2026-0031": offerMarkupPublishedAt,
  "CP-2026-0032": offerMarkupPublishedAt,
  "CP-2026-0033": offerMarkupPublishedAt,
};

function catalogLastModified(): string | undefined {
  if (siteTarget.isTest) return undefined;
  return visibleProducts.reduce(
    (latest, product) => Date.parse(product.updatedAt) > Date.parse(latest) ? product.updatedAt : latest,
    buyerGuidesUpdatedAt,
  );
}

function lastModified(product: PublicProduct): string {
  const publishedAt = editorialPublishedAtBySku[product.sku];
  if (!siteTarget.isTest && publishedAt && Date.parse(publishedAt) > Date.parse(product.updatedAt)) {
    return publishedAt;
  }
  return product.updatedAt;
}

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: siteContent.metadata.siteUrl,
      lastModified: siteTarget.isTest ? undefined : "2026-12-06T09:35:42Z", // Run 47633550986
    },
    {
      url: new URL("/armbaender/", siteContent.metadata.siteUrl).toString(),
      lastModified: catalogLastModified(),
    },
    {
      url: new URL("/ueber-mich/", siteContent.metadata.siteUrl).toString(),
    },
    {
      url: new URL("/material-pflege/", siteContent.metadata.siteUrl).toString(),
      lastModified: siteTarget.isTest ? undefined : buyerGuidesUpdatedAt,
    },
    {
      url: new URL("/armbandgroesse/", siteContent.metadata.siteUrl).toString(),
      lastModified: siteTarget.isTest ? undefined : buyerGuidesUpdatedAt,
    },
    {
      url: new URL("/kontakt/", siteContent.metadata.siteUrl).toString(),
    },
    ...visibleProducts.map((product) => ({
      url: new URL(
        `/armbaender/${product.slug}/`,
        siteContent.metadata.siteUrl,
      ).toString(),
      lastModified: lastModified(product),
    })),
  ];
}
