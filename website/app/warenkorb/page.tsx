import type { Metadata } from "next";

import { ShopCart } from "@/components/shop-cart";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { CelestialOrnament } from "@/components/celestial-ornament";
import { mainProductImage, publicProducts } from "@/content/products";

export const metadata: Metadata = {
  title: "Warenkorb",
  alternates: { canonical: "/warenkorb/" },
  robots: { index: false, follow: false, noimageindex: true },
};

export default function CartPage() {
  const productPreviews = publicProducts.map((product) => {
    const image = mainProductImage(product);
    return {
      productId: product.productId,
      href: `/armbaender/${product.slug}/`,
      image: image ? { src: image.previews?.[240] ?? image.src, alt: image.alt } : undefined,
    };
  });
  return (
    <div className="v2-page">
      <SiteHeader />
      <main id="main-content">
        <header className="v2-page-intro advent-cart-heading">
          <div className="content-shell"><h1>Warenkorb</h1></div>
        </header>
        <div className="cart-main">
          <div className="content-shell cart-shell">
            <CelestialOrnament />
            <ShopCart productPreviews={productPreviews} />
          </div>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
