import type { Metadata } from "next";

import { JsonLd } from "@/components/json-ld";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { siteContent } from "@/content/site-content";
import { merchantOrganizationStructuredData } from "@/lib/merchant-policies";
import { BohoHome } from "./boho/home";

export const metadata: Metadata = {
  title: { absolute: siteContent.metadata.title },
  description: siteContent.metadata.description,
  alternates: { canonical: "/" },
};

export default function Home() {
  const organizationJsonLd = merchantOrganizationStructuredData();
  return (
    <div className="v2-page">
      {organizationJsonLd ? <JsonLd data={organizationJsonLd} /> : null}
      <SiteHeader />
      <main id="main-content">
        <BohoHome />
      </main>
      <SiteFooter />
    </div>
  );
}
