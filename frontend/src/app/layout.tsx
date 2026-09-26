import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import { JsonLd } from "@/components/seo/json-ld";
import { PwaRoot } from "@/components/pwa/pwa-root";
import { AffiliateCapture } from "@/components/growth/affiliate-capture";
import {
  absoluteFromSeo,
  fetchSeoSettings,
  organizationJsonLd,
  websiteJsonLd,
} from "@/lib/seo";
import "./globals.css";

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

/* Default light; only override when user has explicitly saved a choice.
   Also set theme-color meta so PWA status bar matches light/dark immediately. */
const themeInit = `(function(){try{var t=localStorage.getItem("ub-theme");var m=(t==="dark"||t==="light")?t:"light";var r=document.documentElement;r.setAttribute("data-theme",m);r.style.colorScheme=m;var c=m==="dark"?"#0c0c0e":"#ffffff";var el=document.querySelector('meta[name="theme-color"]');if(!el){el=document.createElement("meta");el.setAttribute("name","theme-color");document.head.appendChild(el);}el.setAttribute("content",c);var a=document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]');if(a)a.setAttribute("content",m==="dark"?"black-translucent":"default");}catch(e){document.documentElement.setAttribute("data-theme","light");}})();`;

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const seo = await fetchSeoSettings();
  const org = organizationJsonLd(seo);
  const web = websiteJsonLd(seo);

  return (
    <html
      lang={(seo.locale || "en_IN").replace("_", "-").slice(0, 5) || "en"}
      data-theme="light"
      className={`${GeistSans.variable} ${GeistMono.variable}`}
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
        <JsonLd data={[org, web]} />
        {seo.ga4Id ? (
          <>
            <script async src={`https://www.googletagmanager.com/gtag/js?id=${seo.ga4Id}`} />
            <script
              dangerouslySetInnerHTML={{
                __html: `window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${seo.ga4Id}');`,
              }}
            />
          </>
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
