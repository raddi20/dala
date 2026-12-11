import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { BrowseHits } from "@/components/browse-hits";
import { Pager } from "@/components/pager";
import { FilterSheet, ListingFilterForm, ResultsSearchBar, UnderstoodRow } from "@/components/results-chrome";
import { EmptyState, btnSecondary, chipActiveClass, chipClass } from "@/components/ui";
import { AUDIENCE_LINE, appName } from "@/lib/brand";
import { CategoryCrawlHub } from "@/components/category-crawl-hub";
import { categoryHref, isCategory } from "@/lib/categories";
import { hubDescription } from "@/lib/crawl-copy";
import { categoryHubCounts } from "@/lib/crawl-data";
import { crawlPage, hubIndexable, hubRobots } from "@/lib/crawl-index";
import { activeBrowseRegion, browseRegionChipHref, chosenBrowseCity } from "@/lib/browse-filters";
import { cityChipLabel, cityInPhrase, isCityName } from "@/lib/constants";
import { wantsDiasporaOrders } from "@/lib/diaspora";
import { publicOrigin } from "@/lib/payments/origin";
import { buildShareMetadata } from "@/lib/share-metadata";
import { parseShopBadgeFilter } from "@/lib/shop-badges";
import { visitorActorHash } from "@/lib/ai/actor";
import { interpretSearch } from "@/lib/ai/search-parse";
import { browsePage, searchCatalogue } from "@/lib/search";
import { searchWithFallback } from "@/lib/search-fallback";
import { getSessionUser } from "@/lib/session";
import { browseHref, chipBag, matchCountLabel, toggleFilterHref, understoodChips } from "@/lib/understood-chips";
import { requestLang } from "@/lib/i18n/request-lang";
import { uiFill, uiText } from "@/lib/i18n/strings";
import { one } from "@/lib/utils";

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<Metadata> {
  const sp = await searchParams;
  const meta = await browseMetadata(sp);
  // Searches, pages 2+, sorts and stacked filters are views of the same results. Google may follow
  // their links but should index only /listings, a category, or a town view.
  return isIndexableBrowse(sp) ? meta : { ...meta, robots: { index: false, follow: true } };
}

const INDEXABLE_BROWSE_KEYS = new Set(["category", "city", "region"]);

function isIndexableBrowse(sp: Record<string, string | string[] | undefined>) {
  const keys = Object.keys(sp).filter((key) => one(sp[key]).trim() !== "");
  if (keys.some((key) => !INDEXABLE_BROWSE_KEYS.has(key))) return false;
  // A category combined with a town or region is canonicalised to the category page.
  return !(keys.includes("category") && keys.length > 1);
}

async function browseMetadata(sp: Record<string, string | string[] | undefined>): Promise<Metadata> {
  const category = one(sp.category);
  const city = chosenBrowseCity(one(sp.city));
  const origin = await publicOrigin();
  const name = appName();
  if (isCategory(category)) {
    const counts = await categoryHubCounts(category);
    const meta = buildShareMetadata({
      origin,
      path: categoryHref(category),
      title: category,
      description: hubDescription({
        placeName: category,
        siteName: name,
        shopCount: counts.shops,
        listingCount: counts.listings,
        sampleTitles: counts.sampleTitles,
      }),
      image: `/og/category/${encodeURIComponent(category)}`,
      imageAlt: `${category} on ${name}`,
    });
    return hubIndexable(counts.shops, counts.listings) ? meta : { ...meta, robots: hubRobots(counts.shops, counts.listings) };
  }
  const title = isCityName(city) ? cityChipLabel(city) : "Browse";
  const description = isCityName(city)
    ? `Luo shops and classifieds ${cityInPhrase(city)} on ${name}.`
    : `Directory and classifieds in ${AUDIENCE_LINE} on ${name}.`;
  const region = one(sp.region);
  const path = isCityName(city)
    ? `/listings?city=${encodeURIComponent(city)}${region === "homeland" || region === "diaspora" ? `&region=${region}` : ""}`
    : "/listings";
  return buildShareMetadata({
    origin,
    path,
    title,
    description,
    image: "/listings/opengraph-image",
    imageAlt: `${title} on ${name}`,
  });
}

export default async function ListingsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const nlRaw = one(sp.nl).trim();
  const jar = await cookies();
  const actorHash = visitorActorHash(jar.get("rangach_visitor")?.value ?? "") ?? undefined;
  const parsed = nlRaw ? await interpretSearch(nlRaw, { actorHash }) : null;
  const explicitQ = one(sp.q).trim();
  const filters = {
    q: explicitQ,
    city: chosenBrowseCity(one(sp.city), parsed?.city || ""),
    region: one(sp.region) || parsed?.region || "",
    category: one(sp.category) || parsed?.category || "",
    type: one(sp.type) || parsed?.type || "",
    verified: one(sp.verified) === "1" || parsed?.verified === true,
    badge: parseShopBadgeFilter(one(sp.badge)) ?? "",
    diaspora: wantsDiasporaOrders(one(sp.diaspora)),
    occasion: one(sp.occasion) || parsed?.occasion || "",
  };
  const hints = explicitQ ? [] : parsed?.hints ?? [];
  const structured = Boolean(
    filters.city || filters.region || filters.category || filters.type || filters.verified || filters.badge || filters.diaspora || filters.occasion,
  );
  const optionalWords = !explicitQ && !structured ? hints : [];
  const chipBase = chipBag({ ...filters, nl: nlRaw });
  const user = await getSessionUser();
  const page = browsePage(one(sp.page));
  const outcome = await searchWithFallback(
    { ...filters, words: optionalWords, hints: structured ? hints : [], page },
    (next) => searchCatalogue({ ...next, viewerId: user?.id }),
  );
  const result = outcome.result;
  const droppedWords = outcome.droppedWords;
  const origin = await publicOrigin();
  const lang = await requestLang();
  const closeNote = outcome.widened
    ? filters.city
      ? uiFill(lang, "close_matches", { place: filters.city })
      : uiText(lang, "close_matches_any")
    : "";
  const closeHref = browseHref("/listings", chipBase);
  const sheetActive = Boolean(
    filters.city || filters.category || filters.badge || filters.diaspora || filters.occasion || (filters.type && filters.type !== "business"),
  );
  const chips = parsed ? understoodChips("/listings", chipBase, hints) : [];

  const categoryHub =
    isCategory(filters.category) && !nlRaw && !filters.q && !filters.city && !filters.region && !filters.type;

  return (
    <div className="dock-scroll-pad mx-auto grid max-w-5xl gap-4 px-4 py-4">
      <h1 className="sr-only">{uiText(lang, "browse_title")}</h1>
      {categoryHub ? <CategoryCrawlHub category={filters.category} shopPage={crawlPage(one(sp.shops))} /> : null}
      <ResultsSearchBar
        action="/listings"
        inputId="nl"
        inputName="nl"
        defaultValue={nlRaw}
        label={uiText(lang, "home_search_label")}
        lang={lang}
        sheet={
          <FilterSheet active={sheetActive} closeHref={closeHref} lang={lang} tour="filters">
            <ListingFilterForm
              action="/listings"
              clearHref="/listings"
              hidden={{ nl: nlRaw, q: filters.q, occasion: filters.occasion }}
              region={filters.region}
              city={filters.city}
              category={filters.category}
              type={filters.type}
              badge={filters.badge}
              verified={filters.verified}
              diaspora={filters.diaspora}
              lang={lang}
            />
          </FilterSheet>
        }
        pills={
          <>
            <Link
              href={browseRegionChipHref(chipBase, "homeland")}
              className={activeBrowseRegion(filters.city, filters.region) === "homeland" ? chipActiveClass : chipClass}
            >
              {uiText(lang, "homeland")}
            </Link>
            <Link
              href={browseRegionChipHref(chipBase, "diaspora")}
              className={activeBrowseRegion(filters.city, filters.region) === "diaspora" ? chipActiveClass : chipClass}
            >
              {uiText(lang, "diaspora")}
            </Link>
            <Link
              href={toggleFilterHref("/listings", chipBase, "verified", "1")}
              className={filters.verified ? chipActiveClass : chipClass}
            >
              {uiText(lang, "pill_checked")}
            </Link>
            <Link
              href={toggleFilterHref("/listings", chipBase, "type", "business")}
              className={filters.type === "business" ? chipActiveClass : chipClass}
            >
              {uiText(lang, "chip_shops")}
            </Link>
          </>
        }
      />

      {parsed ? (
        <UnderstoodRow
          chips={chips}
          spark={parsed.assist === "smart"}
          assist={parsed.assist}
          droppedWords={droppedWords}
          lang={lang}
        />
      ) : null}

      {closeNote ? (
        <p role="status" className="rounded-xl bg-amber-soft px-3.5 py-2.5 text-sm text-ink">
          {closeNote}
        </p>
      ) : null}
      <p className="text-sm text-ink/60">
        {filters.q ? <>{uiFill(lang, "matches_for", { q: filters.q })} </> : null}
        {matchCountLabel(result.total, result.page, result.pageSize)}
      </p>
      {result.hits.length === 0 ? (
        <EmptyState
          title={uiText(lang, "nothing_matches")}
          body={uiText(lang, "nothing_matches_body")}
          action={
            <Link href="/listings" className={btnSecondary}>
              {uiText(lang, "clear_filters")}
            </Link>
          }
        />
      ) : (
        <BrowseHits hits={result.hits} origin={origin} occasionSlug={filters.occasion} />
      )}
      {closeNote ? null : (
        <Pager page={result.page} pageCount={result.pageCount} hrefFor={(next) => browseHref("/listings", chipBase, next)} />
      )}
    </div>
  );
}
