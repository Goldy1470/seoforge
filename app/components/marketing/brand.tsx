import {
  siGithub,
  siGoogleanalytics,
  siGooglesearchconsole,
  siShopify,
  siSquarespace,
  siWebflow,
  siWix,
  siWordpress,
} from "simple-icons";

const ICONS = {
  WordPress: siWordpress,
  Shopify: siShopify,
  Webflow: siWebflow,
  Wix: siWix,
  GitHub: siGithub,
  Squarespace: siSquarespace,
  "Google Search Console": siGooglesearchconsole,
  "Google Analytics 4": siGoogleanalytics,
} as const;

export type BrandName = keyof typeof ICONS;

export function hasBrand(name: string): name is BrandName {
  return name in ICONS;
}

/** Third-party product logo. Shown only to say which platforms Rankra works with. */
export function BrandIcon({
  name,
  size = 22,
  color = false,
  className = "",
}: {
  name: BrandName;
  size?: number;
  /** Use the brand's own colour instead of the surrounding text colour. */
  color?: boolean;
  className?: string;
}) {
  const icon = ICONS[name];
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
      fill={color ? `#${icon.hex}` : "currentColor"}
    >
      <path d={icon.path} />
    </svg>
  );
}

/** The Rankra mark: a tick that turns into a rising arrow. Done, and up. */
export function RankraMark({ size = 28, inverted = false }: { size?: number; inverted?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" className="shrink-0">
      <rect width="32" height="32" rx="9" fill={inverted ? "var(--color-lime)" : "var(--color-ink)"} />
      <path
        d="M7.5 17.2 12.8 22.5 24.3 11M17.6 10.6h7.1v7.1"
        fill="none"
        stroke={inverted ? "var(--color-ink)" : "var(--color-lime)"}
        strokeWidth="2.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
