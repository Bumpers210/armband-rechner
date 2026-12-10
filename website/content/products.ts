import path from "node:path";
import { loadCatalogOrder, orderCatalog } from "@/lib/product-catalog-order.mjs";
import { withProductEditorial } from "@/lib/product-editorial.mjs";
import { withProductPreviews } from "@/lib/product-image-previews.mjs";

import {
  loadPublicProductsV2,
  type ProductImageV2,
  type PublicProductV2,
} from "@/lib/public-products-v2.mjs";

export type ProductImage = ProductImageV2 & { previews?: Record<number, string>; webpPreviews?: Record<number, string> };
export type PublicProduct = Omit<PublicProductV2, "images"> & {
  images: ProductImage[];
  custom?: boolean;
  descriptionTitle?: string;
  detailTitle?: string;
  seoTitle?: string;
  metaDescription?: string;
};

const fixtureMode = process.env.CARMAJA_TEST_FIXTURES === "true";
const configuredProductsFile = process.env.CARMAJA_PRODUCTS_FILE;
const configuredImagesDirectory = process.env.CARMAJA_PRODUCT_IMAGES_DIR;

if (
  !fixtureMode &&
  (configuredProductsFile !== undefined || configuredImagesDirectory !== undefined)
) {
  throw new Error(
    "Alternative Produktquellen sind ausschließlich für isolierte Testfixtures erlaubt.",
  );
}

const projectRoot = process.cwd();
const productsFile = configuredProductsFile
  ? path.resolve(configuredProductsFile)
  : path.join(projectRoot, "content", "products.json");
const imagesDirectory = configuredImagesDirectory
  ? path.resolve(configuredImagesDirectory)
  : path.join(projectRoot, "public", "images", "products");
const productsData = loadPublicProductsV2(productsFile, imagesDirectory);

export const publicProducts = productsData.products.map((product) =>
  withProductEditorial(withProductPreviews(product, process.env.CARMAJA_SITE_TARGET)),
);

// The public projection already determines publication. Sales permission only
// controls purchasing, not visibility in the catalogue or sitemap.
export const visibleProducts = orderCatalog(publicProducts,
  loadCatalogOrder(path.join(path.dirname(productsFile), "product-order.json")));

export const detailProducts = visibleProducts;
export const firstBraceletSet = visibleProducts.find((product) => product.slug.endsWith("-set"));
export const braceletSetsAnchor = "armband-sets";

export function findDetailProduct(slug: string): PublicProduct | undefined {
  return detailProducts.find((product) => product.slug === slug);
}

export function mainProductImage(
  product: PublicProduct,
): ProductImage | undefined {
  return product.images.find((image) => image.isMain) ?? product.images[0];
}
