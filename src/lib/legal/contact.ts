import type { LegalContact } from "@/components/legal/LegalPage";

/**
 * Who owns and operates terpDESK and how to reach them. The Privacy Policy, the Terms and the landing page's footer all read this, so
 * they cannot drift apart. Each legal document adds its own "Attn:" line.
 */
export const LEGAL_CONTACT: Omit<LegalContact, "attention"> = {
  name: "Christy McDade Interpreting Services",
  address: "6949 Compass St. SE, Lacey, WA 98513",
  email: "info@my-deva.com",
  phone: "253-394-3781",
  website: "myterpdesk.com",
};
