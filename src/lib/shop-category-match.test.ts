import assert from "node:assert/strict";
import { test } from "node:test";
import { CATEGORIES } from "@/lib/categories";
import { parseNlQuery } from "@/lib/nl-query";
import { SHOP_CATEGORY_RULES, categoriesInShopField, shopTextCategories, type ShopText } from "@/lib/shop-category-match";
import { displayShopCategory, shopCategories } from "@/lib/shop-category";

function shop(name: string, bio: string, offerings: [string, string][] = []): ShopText {
  return { name, bio, offerings: offerings.map(([title, description]) => ({ title, description })) };
}

// Names and About text of public shops on rangach.co.ke, read on 5 December 2026.
const lifestar = shop(
  "LIFESTAR PHARMACY",
  "Your trusted partner in health, offering quality pharmaceutical products and everyday healthcare essentials with care, convenience, and reliability.",
  [["LIFESTAR PHARMACY", "Your Health, Our Priority! We are committed to providing quality pharmaceutical products and reliable customer service."]],
);
const kisian = shop(
  "Kisian pharm  chemist",
  "For all your quality medical  and pharmaceutical products. Both the original and generic quality pharmaceutical  brands we got you covered.",
  [["Human medicine", "For all the  general and chronic medicine ."], ["Animal medicine", "For all the veterinary medicine we got you covered"]],
);
const ogada = shop(
  "Ogada Car Hire Services",
  "Executive car hire services,taxi services and drivers for hire in Kisumu and its envions",
  [["Car Hire Services", "We offer car hire services within and beyond Kisumu town"], ["Chauffers For Hire", "We have affordable drivers and well trained chauffers"]],
);
const dons = shop("Dons Photography", "Photography and videography services around KISUMU town and it's environs", [
  ["Events Photography", "We do all event photography and videography"],
  ["Studio Photography", "Professional photo studio services"],
]);
const daddiso = shop("Daddiso Photography", "Professional videography and photography for all your events", [
  ["Professional photography and videography", "Unforgeable memories"],
]);
const yusuf = shop("Yusuf Ravy", "PHOTOGRAPHY, VIDEOGRAPHY, PASSPORT PHOTOS , PRINTING, BINDING, CYBER SERVICES , PROGRAMS, LAMINATION, PHOTO MOUNTING,", [
  ["PHOTOGRAPHY", "All events photography"],
  ["VIDEOGRAPHY", "All events Videography"],
  ["PRINTING", "All printing services offered"],
]);
const friendsFurniture = shop("FREINDS FURNITURE LINK", "we make quality sofa sets, tv stands, drawers, chairs, kitchen cabinets and beds.", [
  ["TV STANDS", "we make tv stands of elegance and high quality"],
  ["SOFA SETS", "we make beautiful sofa sets of different designs"],
  ["DINING TABLES", "we make different dining tables using different type of woods"],
]);
const bonnyFurniture = shop("Bonny Furniture", "We deal in all household,office,restaurant and outdoor furniture");

test("the expected shops land in the newer categories", () => {
  assert.equal(shopTextCategories(lifestar)[0], "Pharmacies");
  assert.deepEqual(shopTextCategories(kisian), ["Pharmacies"]);
  assert.equal(shopTextCategories(ogada)[0], "Taxis & car hire");
  assert.ok(!shopTextCategories(ogada).includes("Transport & logistics"));
  for (const photographer of [dons, daddiso, yusuf]) assert.equal(shopTextCategories(photographer)[0], "Photography & video");
  assert.ok(!shopTextCategories(dons).includes("Events & entertainment"));
});

test("kitchen and restaurant do not pull furniture shops into Food", () => {
  assert.deepEqual(shopTextCategories(friendsFurniture), ["Home & furniture"]);
  assert.deepEqual(shopTextCategories(bonnyFurniture), ["Home & furniture"]);
  assert.deepEqual(shopTextCategories(shop("New Tobiko", "We deal in hotel and restaurant furniture, gates and doors.")).includes("Food & restaurants"), false);
  // A real restaurant is still Food.
  assert.equal(shopTextCategories(shop("Paula's Kitchen", "Paula's Kitchen serves freshly made mandazi and samosas"))[0], "Food & restaurants");
  assert.equal(shopTextCategories(shop("Mama Rosa Restaurant", ""))[0], "Food & restaurants");
});

test("the words shop and retail alone do not make a shop Retail", () => {
  assert.deepEqual(shopTextCategories(shop("Jane Shop", "Your one stop shop, wholesale and retail")), []);
  assert.deepEqual(shopTextCategories(shop("Retail Hub", "retail shop")), []);
  assert.deepEqual(shopTextCategories(shop("Sanya Shop", "Selling pikipiki spare parts and gas refilling")), ["Auto & mechanics"]);
  assert.deepEqual(shopTextCategories(shop("Benards Bookshop", "A well stocked bookshop offering a wide variety of books")), ["Retail / shops"]);
  assert.deepEqual(shopTextCategories(shop("Emmanuel Shop", "We sell Ex German antiques")), ["Mitumba & second-hand"]);
});

test("a shop with no clear category stays without one", () => {
  assert.deepEqual(shopTextCategories(shop("Ceetee collection", "Your one stop destination for style and creativity")), []);
  assert.deepEqual(shopTextCategories(shop("SIMJANCO INVESTMENTS", "Specializing in gold ore processing in the gold mining industry")), []);
  assert.deepEqual(shopTextCategories(shop("", "")), []);
});

test("common words count in a name or a title, but only by half in running text", () => {
  assert.deepEqual(shopTextCategories(shop("Jose Sound & Events", "Events services", [["Public Address System", ""]])).sort(), ["Events & entertainment", "Music & DJs"]);
  // "events", "food" and "party" mentioned in passing do not decide the category.
  assert.deepEqual(shopTextCategories(shop("Aquamak Water", "We supply clean bottled water for your home use and events.")), ["Groceries & produce"]);
  assert.deepEqual(shopTextCategories(shop("Adrian Smokies and Eggs", "ready to eat smokies and eggs. We can prepare this at your events. We are just a phone call away.")), ["Food & restaurants"]);
  // Weddings and funerals in a water supplier's text are not wedding or funeral businesses.
  assert.ok(!shopTextCategories(shop("Aqua Dala waters", "Suppliers of fresh mineral water for homes, weddings and funerals")).includes("Funerals & memorials"));
  assert.equal(shopTextCategories(shop("Phoenix Hearse Services", "We offer executive hearse services"))[0], "Funerals & memorials");
});

test("where a shop is does not say what it sells", () => {
  const inn = shop("Melvic inn (Opposite Jalaram Academy)", "Comfortable rooms and accommodation, opposite Tom Mboya Labour College.");
  assert.deepEqual(shopTextCategories(inn), ["Short stays"]);
});

test("longer phrases use up their words", () => {
  assert.deepEqual(categoriesInShopField("car hire"), ["Taxis & car hire"]);
  assert.deepEqual(categoriesInShopField("auto wiring"), ["Auto & mechanics"]);
  assert.deepEqual(categoriesInShopField("school uniforms"), ["Fashion & clothing"]);
  assert.deepEqual(categoriesInShopField("Spurs driving school"), ["Driving lessons"]);
  assert.deepEqual(categoriesInShopField("sound systems for hire"), ["Music & DJs"]);
});

test("a name in the shop's own words keeps its category beside a stronger one", () => {
  const tailor = shop("Jano's Tailoring", "Your custom made clothing for every gender", [["Dresses", "ladies dresses"], ["Shirts", "men's shirts and clothing"]]);
  assert.ok(shopTextCategories(tailor).includes("Tailoring & alterations"));
  assert.ok(shopTextCategories(tailor).includes("Fashion & clothing"));
});

test("a shop with listings adds a category from its words only when they are clear", () => {
  const fashion = shop("Annie's Best collection", "Ladies wear. We also do house cleaning on request.");
  assert.deepEqual(shopTextCategories(fashion, { hasListings: true }), []);
  const butcher = shop("Judy's Fresh Fish Kisian", "Fresh fish and fresh fish fillets", [["Fresh fish", "fresh fish daily"]]);
  assert.deepEqual(shopTextCategories(butcher, { hasListings: true }), ["Butchery & fish"]);
});

test("listing categories come first and the words add to them", () => {
  const listings = [{ category: "Construction & trades" }];
  const base = { name: "Kagwala Terrazzo", bio: "Terrazzo floors", offerings: [], listings };
  assert.deepEqual(shopCategories(base), ["Construction & trades"]);
  const combined = shopCategories({ ...friendsFurniture, listings: [{ category: "Home & furniture" }, { category: "Home & furniture" }] });
  assert.deepEqual(combined, ["Home & furniture"]);
  assert.equal(displayShopCategory({ ...lifestar, listings: [] }), "Pharmacies");
  assert.equal(displayShopCategory({ ...friendsFurniture, listings: [] }), "Home & furniture");
  assert.equal(displayShopCategory({ name: "Nobody", bio: "", offerings: [], listings: [] }), "");
});

test("every directory category is covered, and every key belongs to one category", () => {
  const covered = new Set(SHOP_CATEGORY_RULES.map((rule) => rule.category));
  // Original and newer categories alike. Faith & community orgs and the rest are covered by explicit keys.
  assert.deepEqual(CATEGORIES.filter((category) => !covered.has(category)), []);
  const owner = new Map<string, string>();
  for (const rule of SHOP_CATEGORY_RULES) {
    for (const key of [...rule.keys, ...(rule.weak ?? [])]) {
      const other = owner.get(key);
      assert.ok(!other || other === rule.category, `"${key}" is a key of both ${other} and ${rule.category}`);
      owner.set(key, rule.category);
    }
  }
});

test("the sentence search keeps its own keyword map", () => {
  assert.equal(parseNlQuery("taxi in Kisumu").category, "Transport & logistics");
  assert.equal(parseNlQuery("restaurant in Nairobi").category, "Food & restaurants");
  assert.equal(parseNlQuery("shop in Nairobi").category, "Retail / shops");
});
