import { access, cp, mkdir, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { merchantCatalogFilename, merchantCatalogProjection } from "../lib/merchant-feed.mjs";
import { withProductEditorial } from "../lib/product-editorial.mjs";
import { loadPublicProductsV2 } from "../lib/public-products-v2.mjs";
import { verifySiteImages } from "./generate-site-images.mjs";
import { generateProductPreviews } from "./generate-product-previews.mjs";

const projectRoot = process.cwd();
const siteTarget = process.env.CARMAJA_SITE_TARGET ?? "production";
const isTest = siteTarget === "test";
const hostingDirectory = path.join(
  projectRoot,
  isTest ? "hosting-test" : "hosting",
);
const outputDirectory = path.join(projectRoot, isTest ? "out-test" : "out");

if (siteTarget !== "production" && siteTarget !== "test") {
  throw new Error("Unbekanntes Websiteziel.");
}

await access(outputDirectory);
await verifySiteImages(projectRoot);

// Keep the workshop original intact and generate only the two display widths.
const bracelets = path.join(outputDirectory, "images", "bracelets");
for (const width of [480, 960]) {
  await sharp(path.join(bracelets, "galerie-aqua-weiss-holz.jpg"))
    .resize({ width, withoutEnlargement: true }).webp({ quality: 84 })
    .toFile(path.join(bracelets, `werkstatt-${width}.webp`));
}

const entries = await readdir(hostingDirectory, { withFileTypes: true });

for (const entry of entries) {
  if (entry.name === ".gitignore") {
    continue;
  }

  await cp(
    path.join(hostingDirectory, entry.name),
    path.join(outputDirectory, entry.name),
    {
      recursive: true,
      force: true,
    },
  );
}

// Both release targets use small derivatives; original images remain unchanged.
if (siteTarget === "test" || siteTarget === "production") {
  const fixtureImages = process.env.CARMAJA_PRODUCT_IMAGES_DIR;

  if (fixtureImages) {
    if (process.env.CARMAJA_TEST_FIXTURES !== "true") {
      throw new Error(
        "Alternative Produktbilder sind nur für isolierte Testfixtures erlaubt.",
      );
    }

    await mkdir(path.join(outputDirectory, "images", "products"), {
      recursive: true,
    });
    await cp(
      path.resolve(fixtureImages),
      path.join(outputDirectory, "images", "products"),
      {
        recursive: true,
        force: true,
      },
    );
  }
  const productsFile = process.env.CARMAJA_PRODUCTS_FILE
    ?? path.join(projectRoot, "content", "products.json");
  const imageRoot = fixtureImages ?? path.join(projectRoot, "public", "images", "products");
  const { products } = loadPublicProductsV2(productsFile, imageRoot);
  console.log(`${await generateProductPreviews(products, outputDirectory)} kleine Produktvorschaubilder erzeugt.`);
  if (!isTest) {
    const catalog = merchantCatalogProjection(products.map(withProductEditorial));
    await writeFile(path.join(outputDirectory, merchantCatalogFilename), JSON.stringify(catalog) + "\n");
  }
}

await rm(path.join(outputDirectory, "armbaender", "__empty"), {
  force: true,
  recursive: true,
});

console.log(
  `${isTest ? "Test" : "Produktions"}-Hostingdateien nach ${
    isTest ? "out-test/" : "out/"
  } kopiert.`,
);
