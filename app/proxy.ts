import { clerkMiddleware } from "@clerk/nextjs/server";

const publicExactPaths = new Set([
  "/", "/features", "/pricing", "/integrations", "/technical-seo", "/geo-optimization",
  "/free-seo-audit", "/scan", "/sitemap.xml", "/robots.txt", "/api/exp",
  "/api/onboarding/pair", "/api/onboarding/disconnect", "/api/onboarding/detect", "/api/webhooks/dodo",
]);
const publicPrefixes = ["/sign-in", "/sign-up", "/opengraph-image", "/icon", "/api/report", "/api/health"];

export function isPublicPath(pathname: string): boolean {
  return publicExactPaths.has(pathname) || publicPrefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

export default clerkMiddleware(async (auth, request) => {
  if (!isPublicPath(request.nextUrl.pathname)) await auth.protect();
});

export const config = {
  matcher: ["/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)", "/", "/(api|trpc)(.*)"],
};
