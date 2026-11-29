import { siteTarget } from "@/config/site-target";
import { siteContent } from "@/content/site-content";

type TrackedLinkPosition = "footer";

type InstagramLinkProps = {
  position: TrackedLinkPosition;
};

export function InstagramLink({ position }: InstagramLinkProps) {
  const href = siteTarget.isTest
    ? siteContent.instagram.url
    : `${siteContent.tracking.endpoint}?target=instagram&position=${position}`;

  return (
    <a
      className="v2-instagram-link"
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Instagram – öffnet in einem neuen Tab"
      title="Instagram"
    >
      <span className="v2-instagram-icon" aria-hidden="true" />
      <span>Instagram</span>
    </a>
  );
}
