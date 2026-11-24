import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import { Poppins, Urbanist } from "next/font/google";
import { JsonLd } from "@/components/seo/json-ld";
import { PwaRoot } from "@/components/pwa/pwa-root";
import { AffiliateCapture } from "@/components/growth/affiliate-capture";
import {
  absoluteFromSeo,
  fetchSeoSettings,
  organizationJsonLd,
  websiteJsonLd,
} from "@/lib/seo";
import { activeAnalytics, defaultAnalyticsSettings, fetchAnalyticsSettings } from "@/lib/analytics-settings";
import "./globals.css";

/* Optional font styles, picked in Settings → Preferences → Font style.
   Self-hosted at build time (next/font) — no runtime request to Google,
   so this never touches the CSP. Default stays Geist; these only load
   their weight once a visitor actually selects one (data-font attribute
   gates which CSS variable --font-sans resolves to — see globals.css). */
const poppins = Poppins({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-poppins",
  display: "swap",
});
const urbanist = Urbanist({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-urbanist",
  display: "swap",
});

export async function generateMetadata(): Promise<Metadata> {
  const seo = await fetchSeoSettings();
  const og = absoluteFromSeo(seo, seo.ogImage);
  return {
    metadataBase: new URL(seo.siteUrl || "https://app.uniklife.com"),
    title: {
      default: seo.titleDefault,
      template: seo.titleTemplate || "%s · Uniklife",
    },
    description: seo.description,
    keywords: seo.keywords,
    applicationName: seo.siteName,
    authors: [{ name: seo.orgName || seo.siteName }],
    creator: seo.orgName || seo.siteName,
    publisher: seo.orgName || seo.siteName,
    openGraph: {
      type: "website",
      locale: seo.locale || "en_IN",
      url: seo.siteUrl,
      siteName: seo.siteName,
      title: seo.titleDefault,
      description: seo.description,
      images: [{ url: og, width: 1200, height: 630, alt: seo.siteName }],
    },
    twitter: {
      card: "summary_large_image",
      title: seo.titleDefault,
      description: seo.description,
      images: [og],
      site: seo.twitterHandle || undefined,
    },
    robots: seo.allowIndexing
      ? { index: true, follow: true }
      : { index: false, follow: false },
    verification: {
      google: seo.googleSiteVerification || undefined,
      other: {
        ...(seo.bingSiteVerification ? { "msvalidate.01": seo.bingSiteVerification } : {}),
        ...(seo.yandexVerification ? { "yandex-verification": seo.yandexVerification } : {}),
      },
    },
    alternates: {
      canonical: seo.siteUrl,
      types: {
        "application/xml": absoluteFromSeo(seo, "/sitemap.xml"),
      },
    },
    /* PWA / installable app */
    manifest: "/manifest.webmanifest",
    appleWebApp: {
      capable: true,
      statusBarStyle: "black-translucent",
      title: "Uniklife",
    },
    formatDetection: {
      telephone: false,
      email: false,
      address: false,
    },
    other: {
      "mobile-web-app-capable": "yes",
      "apple-mobile-web-app-capable": "yes",
      "apple-mobile-web-app-status-bar-style": "black-translucent",
    },
    icons: {
      icon: [
        { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
        { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      ],
      apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
      shortcut: ["/icons/icon-192.png"],
    },
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // Never disable pinch-zoom — WCAG 1.4.4 (AA). maximumScale:1 +
  // userScalable:false locks out anyone who needs to zoom to read the page.
  viewportFit: "cover",
  /* Defaults; client syncThemeChrome() overrides to match data-theme */
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#0c0c0e" },
  ],
  colorScheme: "light dark",
};

/* Default dark; only override when user has explicitly saved a choice.
   Also set theme-color meta so PWA status bar matches light/dark immediately. */
const themeInit = `(function(){try{var t=localStorage.getItem("ub-theme");var m=(t==="dark"||t==="light")?t:"dark";var r=document.documentElement;r.setAttribute("data-theme",m);r.style.colorScheme=m;var c=m==="dark"?"#0c0c0e":"#ffffff";var el=document.querySelector('meta[name="theme-color"]');if(!el){el=document.createElement("meta");el.setAttribute("name","theme-color");document.head.appendChild(el);}el.setAttribute("content",c);var a=document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]');if(a)a.setAttribute("content",m==="dark"?"black-translucent":"default");}catch(e){document.documentElement.setAttribute("data-theme","dark");}})();`;

/* Default Geist; only override when the visitor picked Poppins or Urbanist
   in Settings → Preferences → Font style. Mirrors themeInit above so the
   chosen font applies before first paint, same reasoning. */
const fontInit = `(function(){try{var f=localStorage.getItem("ub-font");var m=(f==="poppins"||f==="urbanist")?f:"geist";document.documentElement.setAttribute("data-font",m);}catch(e){document.documentElement.setAttribute("data-font","geist");}})();`;

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [seo, analyticsRow] = await Promise.all([fetchSeoSettings(), fetchAnalyticsSettings()]);
  /* Admin → Platform & Settings → Analytics (0257). GA4 falls back to the old
     SEO-screen field (seo.ga4Id) until the Analytics tab is given an id. Only
     enabled, well-formed ids reach the page (validated in activeAnalytics), so
     nothing an admin types is interpolated into a script unchecked. */
  const analytics = activeAnalytics(analyticsRow ?? defaultAnalyticsSettings(), seo.ga4Id);
  const org = organizationJsonLd(seo);
  const web = websiteJsonLd(seo);

  return (
    <html
      lang={(seo.locale || "en_IN").replace("_", "-").slice(0, 5) || "en"}
      data-theme="dark"
      data-font="geist"
      className={`${GeistSans.variable} ${GeistMono.variable} ${poppins.variable} ${urbanist.variable}`}
      suppressHydrationWarning
    >
      <head>
        {/* The first thing every signed-in page does after hydrating is call
            Supabase — and pays DNS + TCP + TLS to a cold origin before the
            first byte of data. Preconnecting moves that handshake into the
            HTML-parse window, where it costs nothing. Same for the media CDN
            every avatar and cover loads from. */}
        {process.env.NEXT_PUBLIC_SUPABASE_URL ? (
          <link rel="preconnect" href={process.env.NEXT_PUBLIC_SUPABASE_URL} crossOrigin="" />
        ) : null}
        <link rel="preconnect" href="https://storage.uniklife.dev" crossOrigin="" />
        <script dangerouslySetInnerHTML={{ __html: themeInit }} />
        <script dangerouslySetInnerHTML={{ __html: fontInit }} />
        <JsonLd data={[org, web]} />
        {analytics.ga4Id ? (
          <>
            <script async src={`https://www.googletagmanager.com/gtag/js?id=${analytics.ga4Id}`} />
            <script
              dangerouslySetInnerHTML={{
                __html: `window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${analytics.ga4Id}');`,
              }}
            />
          </>
        ) : null}
        {analytics.metaPixelId ? (
          <script
            dangerouslySetInnerHTML={{
              __html: `!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init','${analytics.metaPixelId}');fbq('track','PageView');`,
            }}
          />
        ) : null}
        {analytics.posthog ? (
          <script
            dangerouslySetInnerHTML={{
              __html: `!function(t,e){var o,n,p,r;e.__SV||(window.posthog=e,e._i=[],e.init=function(i,s,a){function g(t,e){var o=e.split(".");2==o.length&&(t=t[o[0]],e=o[1]),t[e]=function(){t.push([e].concat(Array.prototype.slice.call(arguments,0)))}}(p=t.createElement("script")).type="text/javascript",p.crossOrigin="anonymous",p.async=!0,p.src=s.api_host.replace(".i.posthog.com","-assets.i.posthog.com")+"/static/array.js",(r=t.getElementsByTagName("script")[0]).parentNode.insertBefore(p,r);var u=e;for(void 0!==a?u=e[a]=[]:a="posthog",u.people=u.people||[],u.toString=function(t){var e="posthog";return"posthog"!==a&&(e+="."+a),t||(e+=" (stub)"),e},u.people.toString=function(){return u.toString(1)+".people (stub)"},o="init capture register register_once unregister getFeatureFlag getFeatureFlagPayload isFeatureEnabled reloadFeatureFlags onFeatureFlags onSessionId identify setPersonProperties group resetGroups reset get_distinct_id get_session_id alias set_config startSessionRecording stopSessionRecording captureException opt_in_capturing opt_out_capturing has_opted_in_capturing has_opted_out_capturing debug".split(" "),n=0;n<o.length;n++)g(u,o[n]);e._i.push([i,s,a])},e.__SV=1)}(document,window.posthog||[]);posthog.init(${JSON.stringify(analytics.posthog.key)},{api_host:${JSON.stringify(analytics.posthog.host)},person_profiles:'identified_only'});`,
            }}
          />
        ) : null}
      </head>
      <body suppressHydrationWarning>
        {children}
        <PwaRoot />
        {/* Reads ?ref= on any landing page; see the component for why it is
            here rather than only on /signup. */}
        <AffiliateCapture />
      </body>
    </html>
  );
}
