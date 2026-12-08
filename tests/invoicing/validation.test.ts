import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parseDraft, parseMileageRateTenths, parsePaidOn, parsePayer, parseSettings, payerNameProblem } from "@/lib/validation/invoicing";

/** What the invoicing forms send: one parse for the browser and the server. */

const payer = (over: Record<string, unknown> = {}) => ({
  name: "Acme Interpreting LLC", address: "1 Main St\nSeattle, WA 98101", reference: "V-42", hourlyRate: "95", minimumMinutes: "60", roundingMinutes: "15", mileageRate: "0.725", terms: "net_30", ...over,
});
const uuid = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

describe("parsePayer", () => {
  it("turns the form's text into cents and tenths of a cent", () => {
    const r = parsePayer(payer());
    assert.ok(r.ok);
    assert.deepEqual(r.data, { name: "Acme Interpreting LLC", address: "1 Main St\nSeattle, WA 98101", reference: "V-42", hourlyCents: 9500, minimumMinutes: 60, roundingMinutes: 15, mileageRateTenths: 725, terms: "net_30" });
  });
  it("accepts $95.00 and 95.5 and a blank mileage rate", () => {
    assert.equal(parsePayer(payer({ hourlyRate: "$95.00" })).ok && 9500, 9500);
    const r = parsePayer(payer({ hourlyRate: "95.5", mileageRate: "" }));
    assert.ok(r.ok);
    assert.equal(r.data.hourlyCents, 9550);
    assert.equal(r.data.mileageRateTenths, 0);
  });
  it("refuses a bad hourly rate with a field error", () => {
    for (const bad of ["0", "abc", "", "1000.01", "-5"]) {
      const r = parsePayer(payer({ hourlyRate: bad }));
      assert.ok(!r.ok, bad);
      assert.ok(r.fieldErrors.hourlyRate, bad);
    }
    assert.ok(parsePayer(payer({ hourlyRate: "1000" })).ok);
  });
  it("only takes the minimum, rounding and terms from their lists", () => {
    for (const over of [{ minimumMinutes: "45" }, { roundingMinutes: "10" }, { terms: "net_90" }]) assert.ok(!parsePayer(payer(over)).ok, JSON.stringify(over));
    for (const m of ["0", "30", "60", "90", "120", "180", "240"]) assert.ok(parsePayer(payer({ minimumMinutes: m })).ok, m);
    for (const r of ["1", "15", "30", "60"]) assert.ok(parsePayer(payer({ roundingMinutes: r })).ok, r);
    for (const t of ["due_on_receipt", "net_15", "net_30", "net_45", "net_60"]) assert.ok(parsePayer(payer({ terms: t })).ok, t);
  });
  it("needs a name of 100 characters or fewer, an address of 5 lines and 300 characters, a reference of 40", () => {
    assert.ok(!parsePayer(payer({ name: "   " })).ok);
    assert.ok(!parsePayer(payer({ name: "A".repeat(101) })).ok);
    assert.ok(parsePayer(payer({ name: "A".repeat(100) })).ok);
    assert.ok(!parsePayer(payer({ address: "a\nb\nc\nd\ne\nf" })).ok);
    assert.ok(!parsePayer(payer({ address: "x".repeat(301) })).ok);
    assert.ok(!parsePayer(payer({ reference: "r".repeat(41) })).ok);
    assert.ok(parsePayer(payer({ address: "", reference: "" })).ok);
  });
  it("refuses a name that holds an email, link, phone number or long number, without echoing it", () => {
    for (const bad of ["Jane Doe jane@example.com", "https://x.org", "www.acme.co", "(206) 555-0147", "206-555-0147", "2065550147", "Contract 20261234", "Class of 2026"]) {
      const r = parsePayer(payer({ name: bad }));
      assert.ok(!r.ok, bad);
      assert.ok(r.fieldErrors.name, bad);
      assert.ok(!r.fieldErrors.name.includes(bad), `the message does not repeat ${bad}`);
    }
  });
  it("accepts ordinary organization names, small businesses and short numbers", () => {
    for (const ok of ["School District 123", "Acme Interpreting LLC", "Seattle Children's Hospital", "Smith & Sons", "Room 12 Learning Center", "DVR"]) assert.equal(payerNameProblem(ok), null, ok);
  });
  it("says why", () => {
    assert.equal(payerNameProblem("a@b.co"), "Remove the email address or link.");
    assert.equal(payerNameProblem("Acme (206) 555-0147"), "Remove the phone number.");
    assert.equal(payerNameProblem("Acme 12345"), "Remove numbers of 4 or more digits. Organizations only, no ID numbers.");
  });
  it("removes control characters", () => {
    const r = parsePayer(payer({ name: "Acme\u0000 Co\u0007", reference: "V\u001f1" }));
    assert.ok(r.ok);
    assert.equal(r.data.name, "Acme Co");
    assert.equal(r.data.reference, "V1");
  });
});

describe("parseMileageRateTenths", () => {
  it("takes dollars per mile with up to three decimals", () => {
    const cases: [string, number | null][] = [["0.725", 725], ["0.70", 700], ["0.7", 700], ["", 0], ["0", 0], ["1", 1000], ["$0.67", 670], ["1.001", null], ["10", null], ["72.5", null], ["abc", null], ["0.7255", null], ["-1", null]];
    for (const [raw, expected] of cases) assert.equal(parseMileageRateTenths(raw), expected, raw);
  });
});

describe("parseSettings", () => {
  it("allows blanks (Mark sent asks for the business name and address) and trims", () => {
    const r = parseSettings({ businessName: "  Jo Terp ASL  ", address: "", contact: "jo@x.test", paymentInstructions: "Zelle to jo@x.test" });
    assert.ok(r.ok);
    assert.deepEqual(r.data, { businessName: "Jo Terp ASL", address: "", contact: "jo@x.test", paymentInstructions: "Zelle to jo@x.test", startingNumber: null });
    assert.ok(parseSettings({}).ok);
  });
  it("enforces the lengths", () => {
    assert.ok(!parseSettings({ businessName: "b".repeat(101) }).ok);
    assert.ok(!parseSettings({ address: "a".repeat(301) }).ok);
    assert.ok(!parseSettings({ contact: "c".repeat(151) }).ok);
    assert.ok(!parseSettings({ paymentInstructions: "p".repeat(301) }).ok);
    assert.ok(!parseSettings({ address: "1\n2\n3\n4\n5\n6" }).ok);
  });
});

describe("parseDraft", () => {
  it("needs a payer and one to 100 different jobs", () => {
    assert.ok(parseDraft({ payerId: uuid(1), jobIds: [uuid(2)] }).ok);
    assert.ok(parseDraft({ payerId: uuid(1), jobIds: Array.from({ length: 100 }, (_, i) => uuid(i + 2)) }).ok);
    assert.ok(!parseDraft({ payerId: uuid(1), jobIds: Array.from({ length: 101 }, (_, i) => uuid(i + 2)) }).ok);
    assert.ok(!parseDraft({ payerId: uuid(1), jobIds: [] }).ok);
    assert.ok(!parseDraft({ payerId: uuid(1), jobIds: [uuid(2), uuid(2)] }).ok);
    assert.ok(!parseDraft({ payerId: "nope", jobIds: [uuid(2)] }).ok);
    assert.ok(!parseDraft({ payerId: uuid(1), jobIds: ["nope"] }).ok);
    assert.ok(!parseDraft(null).ok);
  });
});

describe("parsePaidOn", () => {
  it("is a real date, not in the future and not before the invoice date", () => {
    assert.deepEqual(parsePaidOn("2026-12-10", "2026-12-07", "2026-12-12"), { ok: true, paidOn: "2026-12-10" });
    assert.deepEqual(parsePaidOn("2026-12-07", "2026-12-07", "2026-12-12"), { ok: true, paidOn: "2026-12-07" });
    for (const bad of ["2026-12-13", "2026-12-06", "2026-02-30", "soon", "", null, 5]) assert.equal(parsePaidOn(bad, "2026-12-07", "2026-12-12").ok, false, String(bad));
  });
});
