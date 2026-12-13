import { createHash } from "node:crypto";
import { agreementText } from "@/lib/confidentiality/rules";

/** The SHA-256 fingerprint of an agreement's exact text (rules.ts agreementText), stored on the version and on every signature. SERVER ONLY. */
export const agreementSha256 = (title: string, body: string): string => createHash("sha256").update(agreementText(title, body), "utf8").digest("hex");
