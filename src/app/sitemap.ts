import type { MetadataRoute } from "next";
import { getBaseUrl } from "@/lib/baseUrl";

export default function sitemap(): MetadataRoute.Sitemap {
  const base = getBaseUrl();
  return ["/", "/terms", "/privacy"].map((path) => ({ url: `${base}${path}` }));
}
