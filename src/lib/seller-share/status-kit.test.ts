import assert from "node:assert/strict";
import test from "node:test";
import {
  statusCardFileName,
  statusKitCaption,
  statusKitDisplayUrl,
  statusKitPlace,
  statusKitUrl,
  statusKitWhatsAppHref,
  statusLinkSize,
  statusNameSize,
} from "@/lib/seller-share/status-kit";

test("the place line drops missing town or category", () => {
  assert.equal(statusKitPlace({ town: "Kisumu", category: "Food & restaurants" }), "Kisumu · Food & restaurants");
  assert.equal(statusKitPlace({ town: "Kisumu", category: "" }), "Kisumu");
  assert.equal(statusKitPlace({ town: " ", category: "Catering" }), "Catering");
  assert.equal(statusKitPlace({}), "");
});

test("the link is the public shop path and prints without scheme or www", () => {
  const url = statusKitUrl("https://www.rangach.co.ke/", "mama-atieno");
  assert.equal(url, "https://www.rangach.co.ke/b/mama-atieno");
  assert.equal(statusKitDisplayUrl(url), "rangach.co.ke/b/mama-atieno");
});

test("the caption names the shop, the place and the link, and the WhatsApp link carries it", () => {
  const url = "https://www.rangach.co.ke/b/mama-atieno";
  const caption = statusKitCaption({ name: "Mama Atieno Foods", slug: "mama-atieno", town: "Kisumu", category: "Catering" }, url);
  assert.equal(caption, `Find us on Rangach: Mama Atieno Foods\nKisumu · Catering\n${url}`);
  const bare = statusKitCaption({ name: "Mama Atieno Foods", slug: "mama-atieno" }, url);
  assert.equal(bare, `Find us on Rangach: Mama Atieno Foods\n${url}`);
  const href = statusKitWhatsAppHref(caption);
  assert.ok(href.startsWith("https://wa.me/?text="));
  assert.equal(decodeURIComponent(href.slice("https://wa.me/?text=".length)), caption);
});

test("file name and type sizes stay safe for odd slugs and long names", () => {
  assert.equal(statusCardFileName("mama-atieno"), "rangach-mama-atieno-status.png");
  assert.equal(statusCardFileName("../x y"), "rangach-x-y-status.png");
  assert.ok(statusNameSize("A".repeat(80)) < statusNameSize("Mama"));
  assert.ok(statusLinkSize("rangach.co.ke/b/" + "a".repeat(60)) < statusLinkSize("rangach.co.ke/b/mama"));
  assert.ok(statusLinkSize("x".repeat(200)) >= 28);
});
