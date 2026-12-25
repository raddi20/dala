import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import {
  BROADCAST_BAD_DOMAINS,
  broadcastExclusionReason,
  selectBroadcastRecipients,
  type BroadcastCandidate,
} from "@/lib/broadcast/recipients";

const base = (over: Partial<BroadcastCandidate> & { email: string }): BroadcastCandidate => ({
  id: over.id ?? over.email,
  name: "Someone",
  suspended: false,
  followDigestOptOut: false,
  visibilityEmailOptOut: false,
  ...over,
});

/** The 18 addresses dropped from recipients.json to make recipients-clean.json on 25 Dec 2026. */
const DROPPED_ON_25_DEC = [
  "stephenojwang@74.gmail.com",
  "franklineomondi977@gimail.com",
  "kenotino@45.com",
  "johnstevo76@jmail.com",
  "victorkere@98.gmail.com",
  "erickomosh@84.email",
  "quintergai@g.emali.com",
  "gonyimbo@gmail.comg",
  "okoth@72gmail.com",
  "ireneondu751@gmil.com",
  "judithochieng317@gmal.com",
  "oyondiryco@74.co.ke",
  "piusobare214@gamail.com",
  "info@bedjossolutions.co.ke",
  "djreyclinmanguwairootsman@gmail.comm",
  "kateakinyi@gmil.com",
  "info@kombewafuneral.co.ke",
  "kevinobondo@gmaik.com",
];

test("suspended, follow-digest opt-out and visibility opt-out accounts are excluded", () => {
  assert.equal(broadcastExclusionReason(base({ email: "a@gmail.com", suspended: true })), "suspended");
  assert.equal(broadcastExclusionReason(base({ email: "b@gmail.com", followDigestOptOut: true })), "follow digest opt-out");
  assert.equal(broadcastExclusionReason(base({ email: "c@gmail.com", visibilityEmailOptOut: true })), "visibility email opt-out");
});

test("accounts with no shop, or a shop that has not opted out, are kept", () => {
  assert.equal(broadcastExclusionReason(base({ email: "noshop@gmail.com", visibilityEmailOptOut: null })), null);
  assert.equal(broadcastExclusionReason(base({ email: "noshop2@gmail.com", visibilityEmailOptOut: undefined })), null);
  assert.equal(broadcastExclusionReason(base({ email: "shop@gmail.com", visibilityEmailOptOut: false })), null);
});

test("internal and test domains are excluded, ignoring case", () => {
  for (const email of ["akinyi@dala.local", "Admin@Rangach.co.ke", "x@example.com", "y@foo.test"]) {
    assert.equal(broadcastExclusionReason(base({ email })), "internal/test domain", email);
  }
});

test("all 18 bad or mistyped addresses from 25 Dec 2026 are excluded", () => {
  assert.equal(DROPPED_ON_25_DEC.length, 18);
  assert.equal(BROADCAST_BAD_DOMAINS.length, 17);
  for (const email of DROPPED_ON_25_DEC) {
    assert.equal(broadcastExclusionReason(base({ email })), "bad/typo domain", email);
  }
  assert.equal(broadcastExclusionReason(base({ email: "UPPER@GMIL.COM" })), "bad/typo domain");
});

test("real domains that look similar stay included", () => {
  for (const email of ["a@gmail.com", "b@yahoo.com", "c@mail.com", "d@championengineering.co.ke", "e@kisumu.go.ke"]) {
    assert.equal(broadcastExclusionReason(base({ email })), null, email);
  }
});

test("invalid addresses are excluded", () => {
  for (const email of ["", "   ", "no-at-sign", "a@localhost", "a b@gmail.com", "a@@gmail.com", "a..b@gmail.com", "@gmail.com"]) {
    const reason = broadcastExclusionReason(base({ email }));
    assert.ok(reason === "invalid syntax" || reason === "empty email", `${email}: ${reason}`);
  }
});

test("duplicates are kept once, ignoring case and spaces", () => {
  const result = selectBroadcastRecipients([
    base({ id: "1", email: "Same@Gmail.com " }),
    base({ id: "2", email: "same@gmail.com" }),
    base({ id: "3", email: "other@gmail.com" }),
  ]);
  assert.deepEqual(result.recipients.map((r) => r.userId), ["1", "3"]);
  assert.equal(result.recipients[0]?.email, "same@gmail.com");
  assert.equal(result.excludedByReason.duplicate, 1);
});

const SNAPSHOT = "/workspace/rangach-christmas-2026";

test("the 25 Dec 2026 user snapshot gives exactly the 584 clean recipients", { skip: !existsSync(`${SNAPSHOT}/users.tsv`) }, () => {
  const lines = readFileSync(`${SNAPSHOT}/users.tsv`, "utf8").trim().split("\n");
  const header = lines[0]!.split("\t");
  const rows = lines
    .slice(1)
    .filter((line) => line.split("\t").length === header.length)
    .map((line) => Object.fromEntries(line.split("\t").map((value, i) => [header[i]!, value])));
  const selection = selectBroadcastRecipients(
    rows.map((row) => ({
      id: row.id!,
      email: row.email ?? "",
      name: row.name ?? "",
      suspended: row.suspended === "t",
      followDigestOptOut: row.followDigestOptOut === "t",
      visibilityEmailOptOut: row.has_shop === "t" ? row.vis_opt === "t" : null,
    })),
  );
  const clean = JSON.parse(readFileSync(`${SNAPSHOT}/recipients-clean.json`, "utf8")) as { id: string; email: string }[];
  assert.equal(clean.length, 584);
  assert.equal(selection.recipients.length, 584);
  assert.deepEqual(
    selection.recipients.map((r) => r.userId).sort(),
    clean.map((r) => r.id).sort(),
  );
  const before = JSON.parse(readFileSync(`${SNAPSHOT}/recipients.json`, "utf8")) as { id: string; email: string }[];
  const cleanIds = new Set(clean.map((r) => r.id));
  const dropped = before.filter((r) => !cleanIds.has(r.id)).map((r) => r.email.toLowerCase()).sort();
  assert.deepEqual(dropped, [...DROPPED_ON_25_DEC].sort());
  assert.equal(selection.excludedByReason["bad/typo domain"], 18);
});
