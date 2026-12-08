import type { MetadataRoute } from "next";
import { AGENCY_PREFIXES, INTERPRETER_PREFIXES } from "@/lib/auth/routes";
import { getBaseUrl } from "@/lib/baseUrl";

/** Search engines may read the front page and the two legal pages; every signed-in area and every private link is off limits. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/terms", "/privacy"],
        disallow: [...AGENCY_PREFIXES, ...INTERPRETER_PREFIXES, "/api/", "/open-times/", "/timesheet/", "/job-details/", "/book", "/verify-claim", "/reset-password", "/signup", "/email-change"],
      },
    ],
    sitemap: `${getBaseUrl()}/sitemap.xml`,
  };
}
