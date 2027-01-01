import type { PublicProductV2 } from "./public-products-v2.mjs";

export type PresentedProduct<T extends PublicProductV2> = (
  | (T & { custom?: false })
  | (Omit<T, "priceMinor" | "currency" | "salesEnabled"> & { custom: true; salesEnabled: false })
) & {
  descriptionTitle?: string;
  catalogLinkText?: string;
  detailTitle?: string;
  seoTitle?: string;
  metaDescription?: string;
};

export function isInquiryProduct(product: Pick<PublicProductV2, "sku" | "productId">): boolean;
export function withProductEditorial<T extends PublicProductV2>(product: T): PresentedProduct<T>;
