import { ImageResponse } from "next/og";
import { SITE } from "@/lib/site";

export const alt = `${SITE.name}: SEO that gets done, not reported`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function Image() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: 80,
          background: "#f4f1ea",
          color: "#15150f",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", fontSize: 44 }}>
          <svg width="56" height="56" viewBox="0 0 32 32" style={{ marginRight: 18 }}>
            <rect width="32" height="32" rx="9" fill="#15150f" />
            <path
              d="M7.5 17.2 12.8 22.5 24.3 11M17.6 10.6h7.1v7.1"
              fill="none"
              stroke="#d4f25a"
              strokeWidth="2.7"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          {SITE.name}
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", fontSize: 104, lineHeight: 1.02, letterSpacing: -3 }}>
          <span>SEO that gets&nbsp;</span>
          <span style={{ background: "#d4f25a", padding: "0 16px" }}>done,</span>
          <span>&nbsp;not reported.</span>
        </div>
        <div style={{ display: "flex", fontSize: 30, color: "#68655a" }}>
          The AI SEO agent that works every week and asks first.
        </div>
      </div>
    ),
    size,
  );
}
