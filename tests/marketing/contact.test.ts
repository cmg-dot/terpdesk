import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { LEGAL_CONTACT } from "@/lib/legal/contact";
import { privacyPolicy } from "@/lib/legal/privacyPolicy";
import { termsAndConditions } from "@/lib/legal/termsAndConditions";
import type { LegalContact, LegalDocument } from "@/components/legal/LegalPage";

/** One place holds who terpDESK's owner is and how to reach them: the legal pages and the landing footer read the same constant. */

const contactOf = (doc: LegalDocument): LegalContact => {
  for (const section of doc.sections) for (const block of section.blocks) if (block.kind === "contact") return block.contact;
  throw new Error("no contact block");
};

describe("LEGAL_CONTACT", () => {
  it("is the owner's contact, verbatim", () => {
    assert.deepEqual(LEGAL_CONTACT, {
      name: "Christy McDade Interpreting Services",
      address: "6949 Compass St. SE, Lacey, WA 98513",
      email: "info@my-deva.com",
      phone: "253-394-3781",
      website: "myterpdesk.com",
    });
  });
  it("is what both legal documents print, each with its own attention line", () => {
    assert.deepEqual(contactOf(privacyPolicy), { ...LEGAL_CONTACT, attention: "Attn: terpDESK Privacy" });
    assert.deepEqual(contactOf(termsAndConditions), { ...LEGAL_CONTACT, attention: "Attn: terpDESK Support" });
  });
});
