import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";

const isPublic = createRouteMatcher([
  "/",
  "/features",
  "/pricing",
  "/integrations",
  "/technical-seo",
  "/geo-optimization",
  "/free-seo-audit",
  "/scan",
  "/sitemap.xml",
  "/robots.txt",
  "/opengraph-image(.*)",
  "/icon(.*)",
  "/sign-in(.*)",
  "/sign-up(.*)",
  "/api/health(.*)",
  "/api/report(.*)",
  "/api/exp",
  "/api/onboarding/pair",
  "/api/onboarding/disconnect",
  "/api/webhooks/dodo",
]);

export default clerkMiddleware(async (auth, req) => {
  if (!isPublic(req)) await auth.protect();
});

export const config = {
  matcher: ["/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)", "/", "/(api|trpc)(.*)"],
};
