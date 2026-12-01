import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { completeSignupSchema, signupRequestSchema } from "@/lib/validation/signup";

/** What the two sign-up forms send, and the shape of migration 0019. */

const request = { name: "  Sam Rivera ", email: "  Sam.Rivera@Example.COM ", phone: "(206) 555-0100" };
const done = { token: "a".repeat(64), name: "Sam Rivera", phone: "206-555-0100", password: "Correct-horse-9!", confirmPassword: "Correct-horse-9!", acceptTerms: true };
const problems = (result: { success: boolean; error?: { issues: { path: (string | number)[]; message: string }[] } }) =>
  Object.fromEntries((result.error?.issues ?? []).map((i) => [String(i.path[0]), i.message]));

describe("asking to sign up", () => {
  it("trims the name, trims and lower-cases the email, and asks for no password", () => {
    const parsed = signupRequestSchema.parse({ ...request, password: "ignored" });
    assert.deepEqual(parsed, { name: "Sam Rivera", email: "sam.rivera@example.com", phone: "(206) 555-0100", website: "" });
  });
  it("reports every bad field at once", () => {
    const found = problems(signupRequestSchema.safeParse({ name: "S", email: "nope", phone: "abc" }));
    assert.equal(found.name, "Enter your full name.");
    assert.equal(found.email, "Enter a valid email address.");
    assert.ok(found.phone);
  });
  it("keeps whatever the hidden honeypot field holds, so the server can see it", () => {
    assert.equal(signupRequestSchema.parse({ ...request, website: "http://spam" }).website, "http://spam");
  });
});

describe("confirming", () => {
  it("accepts a complete form", () => {
    assert.ok(completeSignupSchema.safeParse(done).success);
  });
  it("needs the terms ticked", () => {
    assert.equal(problems(completeSignupSchema.safeParse({ ...done, acceptTerms: false })).acceptTerms, "Accept the Terms and Privacy Policy to continue.");
  });
  it("needs the two passwords to match, and the usual password rules", () => {
    assert.equal(problems(completeSignupSchema.safeParse({ ...done, confirmPassword: "Correct-horse-8!" })).confirmPassword, "The passwords do not match.");
    assert.ok(problems(completeSignupSchema.safeParse({ ...done, password: "short", confirmPassword: "short" })).password);
  });
  it("refuses a token that is not 64 hex characters", () => {
    for (const token of ["", "abc", "g".repeat(64), "a".repeat(65)]) assert.ok(problems(completeSignupSchema.safeParse({ ...done, token })).token, token);
  });
});

describe("0019_signup.sql", () => {
  const sql = readFileSync(join(process.cwd(), "src", "db", "migrations", "manual", "0019_signup.sql"), "utf8");
  const code = sql.split("\n").filter((line) => !line.startsWith("--")).join("\n");
  it("creates exactly the three new tables, can run twice, and alters nothing", () => {
    assert.deepEqual(Array.from(code.matchAll(/CREATE TABLE IF NOT EXISTS (\w+)/g)).map((m) => m[1]), ["interpreter_signups", "agency_join_codes", "user_terms_acceptances"]);
    assert.equal((code.match(/CREATE TABLE(?! IF NOT EXISTS)|CREATE (UNIQUE )?INDEX(?! IF NOT EXISTS)/g) ?? []).length, 0);
    assert.ok(!/ALTER TABLE|DROP |UPDATE |DELETE FROM|INSERT /i.test(code));
  });
  it("keeps one active join code per agency, and a token only together with its expiry", () => {
    assert.match(code, /CREATE UNIQUE INDEX IF NOT EXISTS \w+\s+ON agency_join_codes \(agency_id\) WHERE revoked_at IS NULL/);
    assert.match(code, /CHECK \(\(token_hash IS NULL\) = \(expires_at IS NULL\)\)/);
  });
});
