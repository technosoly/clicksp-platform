import type { MetadataRoute } from "next";
import fa from "../messages/fa.json";

/**
 * Web app manifest (/manifest.webmanifest): the name and the Clicksp logo
 * icons a phone uses when the store is added to the home screen. Persian is
 * the default locale, so the name comes from the Persian messages.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: fa.Metadata.title,
    short_name: fa.Metadata.siteName,
    description: fa.Metadata.description,
    lang: "fa",
    dir: "rtl",
    start_url: "/fa",
    display: "standalone",
    background_color: "#f7f6f2",
    theme_color: "#17191c",
    icons: [
      { src: "/brand/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/brand/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/brand/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
