import type { Category } from "@/lib/categories";

/**
 * Which directory categories a shop's own words point to.
 *
 * A shop has no category column. For a shop with listings, the listing categories
 * come first (see shopCategories). This module covers the words: the shop name, its
 * "About" text and its offerings. It knows every directory category, not only the
 * original twelve, and it leaves out words that match too widely: a bare "shop" or
 * "retail", and "kitchen" (kitchen cabinets are furniture, not food).
 *
 * The sentence search keeps its own, smaller keyword map in nl-query.ts. Changing
 * this file does not change how a typed search is read.
 */

export type ShopText = {
  name: string;
  bio: string;
  offerings: { title: string; description: string }[];
};

type Rule = {
  category: Category;
  keys: string[];
  /**
   * Words that are common in running text ("events", "food", "party"). They count in a shop's
   * name and offering titles, but only half in its About text and offering descriptions.
   */
  weak?: string[];
};

/**
 * Ordered most specific first. The order breaks ties between categories with the
 * same score, so a broad category such as Retail / shops is last and never wins a tie.
 * Longer phrases are tried first and use up their words, so "car hire" is not also "car"
 * and "auto wiring" is not also "wiring".
 */
export const SHOP_CATEGORY_RULES: readonly Rule[] = [
  { category: "Pharmacies", keys: ["pharmacy", "pharmacies", "pharm", "chemist", "chemists", "pharmaceutical", "pharmaceuticals", "dispensary"] },
  { category: "Taxis & car hire", keys: ["car hire", "car rental", "vehicle hire", "taxi", "cab", "minicab", "chauffeur", "chauffer", "drivers for hire", "boda boda", "tuk tuk", "ride hailing"] },
  { category: "Photography & video", keys: ["photography", "photographer", "videography", "videographer", "photo", "video", "drone shots"] },
  { category: "Music & DJs", keys: ["dj", "disc jockey", "music", "musician", "live band", "sound system", "public address", "pa system", "mc services"], weak: ["sound"] },
  { category: "Tents, chairs & décor", keys: ["tent", "marquee", "canopy", "chair hire", "chairs hire", "tents and chairs", "chairs and tents", "event decor", "events decor", "event decoration", "party hire", "tents, chairs & décor"] },
  { category: "Funerals & memorials", keys: ["hearse", "mortuary", "burial", "coffin", "casket", "tombstone", "memorial", "undertaker", "cremation"], weak: ["funeral"] },
  { category: "Weddings & ceremonies", keys: ["bridal", "bride", "dowry"], weak: ["wedding", "ceremony", "ceremonies"] },
  { category: "Driving lessons", keys: ["driving lesson", "driving school", "driving instructor"] },
  { category: "Shipping & parcels", keys: ["parcel", "courier", "shipping", "freight", "cargo", "package delivery"] },
  { category: "Money transfer", keys: ["money transfer", "mobile money", "m-pesa agent", "mpesa agent", "forex", "remittance", "western union", "bureau de change"] },
  { category: "Legal & immigration", keys: ["immigration", "visa", "law firm", "notary", "paralegal", "conveyancing"] },
  { category: "Childcare", keys: ["childcare", "child care", "daycare", "day care", "creche", "babysitting", "nanny"] },
  { category: "Short stays", keys: ["airbnb", "accommodation", "accomodation", "short stay", "guest house", "guesthouse", "guest rooms", "bed and breakfast", "furnished apartment", "serviced apartment", "resort", "lodge", "lodging"], weak: ["hotel"] },
  { category: "Land & plots", keys: ["plots", "plot for sale", "land for sale", "land sale", "acres", "title deed", "land & plots"] },
  { category: "Real estate / housing", keys: ["real estate", "estate agent", "property management", "bedsitter", "bedsit", "for rent", "to rent", "rental houses", "apartment", "housing"] },
  { category: "Mitumba & second-hand", keys: ["mitumba", "mtumba", "thrift", "second hand", "second-hand", "bales", "bale center", "bale centre", "ex uk", "ex-uk", "exuk", "ex german", "ex-german", "ex japan"] },
  { category: "Tailoring & alterations", keys: ["tailor", "tailoring", "alterations", "dressmaking", "seamstress", "stitching"] },
  { category: "Cleaning & housekeeping", keys: ["cleaning", "cleaners", "fumigation", "housekeeping", "laundry", "pest control", "janitorial"] },
  { category: "Plumbing & electrical", keys: ["plumbing", "plumber", "pipes", "pvc", "water tanks", "toilet", "sanitary", "electrical", "electrician", "electricals", "house wiring", "electrical wiring", "meter boxes", "lighting", "bulbs", "taps", "faucet", "sinks", "bathroom"] },
  { category: "Auto & mechanics", keys: ["auto wiring", "auto electrical", "vehicle electrical", "automotive", "auto repair", "mechanic", "garage", "motorbike", "motorcycle", "motor vehicle", "vehicle", "car wash", "carwash", "spare parts", "tyres", "tires", "breakdown", "towing", "toyota"], weak: ["car"] },
  { category: "Transport & logistics", keys: ["transport service", "transportation", "transporters", "transport company", "logistics", "pick up", "pick-up", "pickup", "lorry", "lorries", "truck", "haulage", "matatu", "moving services"], weak: ["transport", "driving"] },
  { category: "Construction & trades", keys: ["construction", "builder", "contractor", "building materials", "building stones", "stones", "bricks", "cement", "ballast", "hardware", "roofing", "iron sheets", "tiling", "tiles", "welding", "fabrication", "fabricator", "glazier", "aluminium", "carpentry", "joinery", "masonry", "painters", "landscaping", "timber", "fundi", "terrazzo", "terrazo"] },
  { category: "Home & furniture", keys: ["restaurant furniture", "hotel furniture", "office furniture", "school furniture", "kitchen furniture", "kitchen cabinets", "furniture", "sofa", "sofas", "curtain", "curtains", "bedding", "bedsheets", "duvet", "interior design", "interior designers", "interiors", "upholstery", "wardrobe", "dining table", "tv stands", "home decor", "home & furniture"], weak: ["cabinets", "mattress", "carpet"] },
  { category: "Electronics & phones", keys: ["phones", "mobile phone", "smartphone", "laptop", "electronics", "television", "tv", "wifi", "wi-fi", "router", "phone accessories", "phone repair", "screen replacement"] },
  { category: "Beauty & personal care", keys: ["salon", "barber", "barbershop", "beauty", "hair", "hairdresser", "braiding", "braids", "dreadlocs", "dreadlocks", "locs", "manicure", "pedicure", "nails", "nail art", "waxing", "makeup", "make-up", "cosmetics", "skincare", "spa", "massage", "perfume", "fragrance", "wigs", "weaves", "lashes", "kinyozi"] },
  { category: "Health & wellness", keys: ["clinic", "hospital", "medical", "doctor", "dental", "dentist", "optical", "herbal", "wellness", "health", "healthcare", "nutrition", "physiotherapy", "laboratory", "illness"] },
  { category: "Sports & fitness", keys: ["fitness", "gym", "personal training", "sports club", "sports gear", "sports equipment", "sporting goods", "bicycle", "bicycles", "yoga", "aerobics", "workout", "football"] },
  { category: "Agriculture & farming", keys: ["farm", "farming", "farmer", "agribusiness", "agricultural", "agrovet", "poultry", "livestock", "dairy", "rabbit", "rabbits", "fertilizer", "fertiliser", "animal feeds", "crops", "seedlings", "greenhouse", "irrigation", "tractor"] },
  { category: "Travel & tickets", keys: ["travel agency", "tours", "tour", "safari", "tickets", "ticketing", "air ticket", "flights", "tour guide"], weak: ["travel"] },
  { category: "Education & tutoring", keys: ["college", "academy", "tutor", "tutoring", "tuition", "training centre", "training center", "institute", "polytechnic", "university", "kindergarten"], weak: ["school"] },
  { category: "Printing & design", keys: ["printing", "printers", "graphic design", "graphics", "branding", "banners", "business cards", "photocopy", "lamination", "cyber", "binding", "publishers", "publishing", "signage"] },
  { category: "Professional services", keys: ["solicitor", "advocate", "lawyer", "legal", "accountant", "accounting", "consultancy", "consultants", "bookkeeping", "insurance", "surveyor", "architect"], weak: ["tax"] },
  { category: "Faith & community orgs", keys: ["church", "fellowship", "ministry", "ministries", "mosque", "parish", "self help group"] },
  { category: "Catering", keys: ["catering", "caterer", "cater"] },
  { category: "Events & entertainment", keys: ["event planning", "event planner", "events planner", "events management", "events service", "entertainment", "benga"], weak: ["event", "events", "party"] },
  { category: "Groceries & produce", keys: ["grocery", "groceries", "supermarket", "mini mart", "minimart", "mini-mart", "foodstuff", "cereals", "peanut butter", "honey", "vegetables", "fruits", "greengrocer", "flour", "bottled water", "mineral water", "drinking water", "purified water", "water refill"], weak: ["grocer"] },
  { category: "Butchery & fish", keys: ["butchery", "butcher", "fishmonger", "fresh fish", "dried fish", "fish supplier", "fish seller", "omena", "ochonga", "fulu"] },
  { category: "Food & restaurants", keys: ["restaurant", "eatery", "cafe", "café", "bakery", "bakers", "juice", "smoothie", "snacks", "fries", "mandazi", "nyama choma", "pizza", "burger", "takeaway", "fast food", "delicacies", "ready to eat", "smokies"], weak: ["food"] },
  { category: "Fashion & clothing", keys: ["school uniform", "football boots", "clothes", "clothing", "fashion", "boutique", "dress", "dresses", "shoes", "sneakers", "footwear", "handbags", "outfits", "attire", "attires", "apparel", "closet", "jeans", "t-shirts", "tshirts", "suits", "garments"], weak: ["wear"] },
  { category: "Retail / shops", keys: ["general store", "general shop", "general merchandise", "general goods", "general dealers", "convenience store", "stationery", "bookshop", "bookstore", "gift shop", "household items", "household goods", "utensils", "kitchenware", "toys", "kiosk"] },
];

/** How much a hit counts, by where in the shop's text it was found. */
const WEIGHT = { name: 4, bio: 3, offeringTitle: 2, offeringText: 1 } as const;
/** An offering field adds at most this many hits, so a long catalogue cannot outweigh the name. */
const OFFERING_CAP = 3;
/** Common words ("events", "food") count by this share in running text. */
const WEAK_SHARE = 0.5;
/** A category needs at least a name hit or a bio hit (or two offering titles). One passing mention is not enough. */
const MIN_SCORE = 3;
/**
 * A shop with listings has already told us its categories, so its words add one only when they are clear:
 * the name and something else, or the About text and two offering titles.
 */
const MIN_SCORE_WITH_LISTINGS = 5;
/** Other categories count when they are at least this share of the best score. */
const SECOND_SHARE = 0.6;
/** A shop is placed in at most this many categories from its words. */
const MAX_CATEGORIES = 3;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

type Key = { category: Category; key: string; weak: boolean; pattern: RegExp };

function keyPattern(key: string): RegExp {
  // The word, or the word with a plural ending. "pharm" does not match "pharmacy" on its own, so both are keys.
  return new RegExp(`(?<![a-z0-9])${escapeRegExp(key)}(?:s|es)?(?![a-z0-9])`, "g");
}

/** Every key, longest first, so a longer phrase uses up its words before a shorter one can match them. */
const KEYS: readonly Key[] = SHOP_CATEGORY_RULES.flatMap((rule) => [
  ...rule.keys.map((key) => ({ category: rule.category, key, weak: false, pattern: keyPattern(key) })),
  ...(rule.weak ?? []).map((key) => ({ category: rule.category, key, weak: true, pattern: keyPattern(key) })),
]).sort((left, right) => right.key.length - left.key.length);

/** "opposite the academy", "next to the church": where a shop is, not what it does. Runs to the end of the clause. */
const PLACE_PHRASE = /\b(?:opposite|opp|near|next to|behind|beside|adjacent to|along|off)\b[^.,;:\n()|]*/g;

function normalise(value: string): string {
  return value
    .toLowerCase()
    .replace(PLACE_PHRASE, " ")
    .normalize("NFC")
    .replace(/[\u2018\u2019\u201B]/g, "'")
    .replace(/'s\b/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

type Hit = "strong" | "weak";

/** The categories one piece of text points to, each once. A category is "weak" when only its common words matched. */
function hitsInField(input: string): Map<Category, Hit> {
  let text = ` ${normalise(input)} `;
  const found = new Map<Category, Hit>();
  for (const { category, weak, pattern } of KEYS) {
    pattern.lastIndex = 0;
    if (!pattern.test(text)) continue;
    pattern.lastIndex = 0;
    text = text.replace(pattern, (match) => " ".repeat(match.length));
    if (!weak || !found.has(category)) found.set(category, weak && found.get(category) !== "strong" ? "weak" : "strong");
  }
  return found;
}

/** The categories one piece of text points to. Each category counts once per piece of text. */
export function categoriesInShopField(input: string): Category[] {
  return [...hitsInField(input).keys()];
}

/**
 * The categories a shop's words point to, best first.
 * Empty when nothing is clear enough, so a shop with no clear category stays without one.
 */
export function shopTextCategories(shop: ShopText, options: { hasListings?: boolean } = {}): Category[] {
  const minScore = options.hasListings ? MIN_SCORE_WITH_LISTINGS : MIN_SCORE;
  const score = new Map<Category, number>();
  const add = (category: Category, points: number) => score.set(category, (score.get(category) ?? 0) + points);

  // Common words count in full in a name or an offering title, and by half in running text.
  const points = (weight: number, hit: Hit, running: boolean) => (hit === "weak" && running ? weight * WEAK_SHARE : weight);
  const named = new Set<Category>();
  for (const [category] of hitsInField(shop.name)) {
    add(category, WEIGHT.name);
    named.add(category);
  }
  for (const [category, hit] of hitsInField(shop.bio)) add(category, points(WEIGHT.bio, hit, true));

  const titleHits = new Map<Category, number>();
  const textHits = new Map<Category, number>();
  for (const offering of shop.offerings) {
    for (const [category] of hitsInField(offering.title)) titleHits.set(category, (titleHits.get(category) ?? 0) + 1);
    for (const [category, hit] of hitsInField(offering.description)) {
      textHits.set(category, (textHits.get(category) ?? 0) + (hit === "weak" ? WEAK_SHARE : 1));
    }
  }
  for (const [category, count] of titleHits) add(category, WEIGHT.offeringTitle * Math.min(count, OFFERING_CAP));
  for (const [category, count] of textHits) add(category, WEIGHT.offeringText * Math.min(count, OFFERING_CAP));

  const order = new Map(SHOP_CATEGORY_RULES.map((rule, index) => [rule.category, index]));
  const ranked = [...score.entries()]
    .filter(([, points]) => points >= minScore)
    .sort((left, right) => right[1] - left[1] || (order.get(left[0]) ?? 0) - (order.get(right[0]) ?? 0));
  if (ranked.length === 0) return [];
  const best = ranked[0][1];
  // A category in the shop's own name stays even when another is stronger ("Jano's Tailoring" sells clothing).
  return ranked
    .filter(([category, points]) => points >= best * SECOND_SHARE || named.has(category))
    .slice(0, MAX_CATEGORIES)
    .map(([category]) => category);
}
