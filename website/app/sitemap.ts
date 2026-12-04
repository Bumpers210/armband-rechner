import type { MetadataRoute } from "next";

import { siteTarget } from "@/config/site-target";
import { visibleProducts, type PublicProduct } from "@/content/products";
import { siteContent } from "@/content/site-content";

export const dynamic = "force-static";

// Production run 47167148806 verified the new set headings and the links on the single bracelets.
const setSeoPublishedAt = "2026-12-03T17:55:12Z";
const editorialPublishedAtBySku: Partial<Record<string, string>> = {
  "CP-2026-0010": setSeoPublishedAt,
  "CP-2026-0012": setSeoPublishedAt,
  "CP-2026-0015": setSeoPublishedAt,
  "CP-2026-0018": setSeoPublishedAt,
  "CP-2026-0025": setSeoPublishedAt,
  "CP-2026-0027": setSeoPublishedAt,
  "CP-2026-0028": setSeoPublishedAt,
  "CP-2026-0029": setSeoPublishedAt,
};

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
    },
    {
      url: new URL("/armbaender/", siteContent.metadata.siteUrl).toString(),
    },
    {
      url: new URL("/ueber-mich/", siteContent.metadata.siteUrl).toString(),
    },
    {
      url: new URL("/material-pflege/", siteContent.metadata.siteUrl).toString(),
    },
    {
      url: new URL("/armbandgroesse/", siteContent.metadata.siteUrl).toString(),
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
