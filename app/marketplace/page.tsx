// /marketplace: the grid of active listings, newest first or by price
// (?sort=). Summary tiles, then a search (?q=, title or description) and
// category tabs with counts (?category=books), all in the URL so a reload or
// a shared link keeps them. GRID_PAGE_SIZE at a time, on numbered pages
// (?page=2) with Previous and Next, so you always see where you are and can
// jump back. Signed-in students only.
// Layout follows the Academics catalog (eyebrow, stat tiles, filter panel,
// result count). Copy follows design-system/voice-and-writing.md.

import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ChevronLeft, ChevronRight, CircleCheck, CircleX, Info, SearchX, ShoppingBag } from 'lucide-react';
import { requireUser } from '@/lib/marketplace/foundation.ts';
import { getListingStore, GRID_PAGE_SIZE, type GridPage, type GridStats } from '@/lib/marketplace/store.ts';
import { pageCount, pageItems, parsePageParam } from '@/lib/marketplace/paging.js';
import type { ListingCategory } from '@/lib/types.ts';
import { photosArePlaceholder } from '@/lib/marketplace/photos.ts';
import {
  CATEGORY_LABELS,
  SEARCH_MAX,
  parseCategoryParam,
  parseSearchParam,
  parseSortParam,
  type Category,
  type Sort,
} from '@/lib/marketplace/validation.js';
import { ListingCard } from '@/components/marketplace/ListingCard.tsx';
import { CategoryFilter, SortLinks, gridHref } from '@/components/marketplace/CategoryFilter.tsx';
import styles from '@/components/marketplace/marketplace.module.css';

export const metadata: Metadata = { title: 'Marketplace' };

// Always rendered per request: it depends on who's signed in.
export const dynamic = 'force-dynamic';

type Loaded = ({ state: 'ok'; stats: GridStats; counts: Record<ListingCategory, number> } & GridPage) | { state: 'error' };

async function load(category: Category | null, query: string | null, sort: Sort, page: number): Promise<Loaded> {
  try {
    const store = getListingStore();
    const [listed, stats, counts] = await Promise.all([
      store.listActive({ category, query, sort, offset: (page - 1) * GRID_PAGE_SIZE }),
      store.stats(),
      store.categoryCounts(query),
    ]);
    return { state: 'ok', stats, counts, ...listed };
  } catch (e) {
    console.error('Loading /marketplace failed:', e);
    return { state: 'error' };
  }
}

export default async function MarketplacePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const category = parseCategoryParam(params.category);
  const query = parseSearchParam(params.q);
  const sort = parseSortParam(params.sort);
  await requireUser(gridHref({ category, query, sort }));
  // A malformed ?page= is page 1; one past the end goes to the last page.
  const page = parsePageParam(params.page);
  const result = await load(category, query, sort, page);
  const pages = result.state === 'ok' ? pageCount(result.total, GRID_PAGE_SIZE) : 1;
  if (result.state === 'ok' && page > pages) redirect(gridHref({ category, query, sort, page: pages }));
  const now = new Date();

  return (
    <div className="gso-container">
      <div className="gso-pagehead">
        <div>
          <p className="gso-pagehead__eyebrow">MARKETPLACE</p>
          <h1 className="gso-pagehead__title">Buy and sell</h1>
          <p className="gso-pagehead__lede">
            Furniture, books, tickets and more from classmates. You meet up and pay outside GSB OS.
          </p>
        </div>
        <div className="gso-pagehead__actions">
          <Link href="/marketplace/mine" className="gso-btn gso-btn--secondary">
            My listings
          </Link>
          <Link href="/marketplace/new" className="gso-btn gso-btn--primary">
            Create listing
          </Link>
        </div>
      </div>

      <div className={styles.stack}>
        {params.done === 'removed' && (
          <div className="gso-alert gso-alert--success" role="status">
            <CircleCheck aria-hidden="true" />
            <div>
              <p className="gso-alert__title">Listing removed.</p>
            </div>
          </div>
        )}

        {result.state === 'error' && (
          <div className="gso-alert gso-alert--error" role="alert">
            <CircleX aria-hidden="true" />
            <div>
              <p className="gso-alert__title">We couldn&apos;t load listings</p>
              <p className="gso-alert__body">Try again in a minute.</p>
            </div>
          </div>
        )}

        {result.state === 'ok' && (
          <>
            <Stats stats={result.stats} />

            {photosArePlaceholder() && (
              <div className="gso-alert gso-alert--info">
                <Info aria-hidden="true" />
                <div>
                  <p className="gso-alert__title">Photos are temporary for now</p>
                  <p className="gso-alert__body">
                    Listings are saved, but photos are cleared whenever the site restarts until photo storage is set up.
                  </p>
                </div>
              </div>
            )}

            <div className={styles.toolbar} role="search">
              <form action="/marketplace" method="get" className={styles.searchRow}>
                <label className={styles.visuallyHidden} htmlFor="q">
                  Search listings
                </label>
                <input
                  id="q"
                  name="q"
                  type="search"
                  className="gso-input"
                  placeholder="Search listings"
                  defaultValue={query ?? ''}
                  maxLength={SEARCH_MAX}
                />
                {category && <input type="hidden" name="category" value={category} />}
                {sort !== 'newest' && <input type="hidden" name="sort" value={sort} />}
                <button type="submit" className="gso-btn gso-btn--secondary">
                  Search
                </button>
              </form>
              <CategoryFilter selected={category} query={query} sort={sort} counts={result.counts} />
            </div>

            <section id="listings" className={styles.stack} aria-labelledby="listings-count">
              <div className={styles.resultsBar}>
                <p id="listings-count" className={`${styles.count} body-sm`} aria-live="polite">
                  {resultCount(result.total, category, query)}
                  {query && (
                    <>
                      {' · '}
                      <Link href={gridHref({ category, query: null, sort })} className="gso-link">
                        Clear search
                      </Link>
                    </>
                  )}
                </p>
                {result.total > 1 && <SortLinks category={category} query={query} sort={sort} />}
              </div>

              {result.listings.length === 0 ? (
                <EmptyGrid category={category} query={query} />
              ) : (
                <>
                  <div className={styles.grid}>
                    {result.listings.map((listing) => (
                      <ListingCard key={listing.id} listing={listing} now={now} />
                    ))}
                  </div>
                  {pages > 1 && (
                    <Pager page={page} pages={pages} total={result.total} href={(n) => `${gridHref({ category, query, sort, page: n })}#listings`} />
                  )}
                </>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  );
}

/**
 * Numbered pages under the grid: Previous, the page numbers (the current one
 * marked), Next, and which listings this page shows. Each link lands on the
 * grid (#listings), not the top of the page.
 */
function Pager({ page, pages, total, href }: { page: number; pages: number; total: number; href: (page: number) => string }) {
  const first = (page - 1) * GRID_PAGE_SIZE + 1;
  const last = Math.min(page * GRID_PAGE_SIZE, total);
  return (
    <nav className={styles.pager} aria-label="Pages">
      <p className={`${styles.pagerStatus} body-sm`}>
        Page {page} of {pages} · listings {first}–{last} of {total}
      </p>
      <div className={styles.pagerRow}>
        {page > 1 ? (
          <Link href={href(page - 1)} rel="prev" className="gso-btn gso-btn--secondary gso-btn--sm">
            <ChevronLeft aria-hidden="true" />
            Previous
          </Link>
        ) : (
          <span className={`gso-btn gso-btn--secondary gso-btn--sm ${styles.pagerOff}`} aria-hidden="true">
            <ChevronLeft aria-hidden="true" />
            Previous
          </span>
        )}
        <ol className={styles.pageList}>
          {pageItems(page, pages).map((item, i) =>
            item === 'gap' ? (
              <li key={`gap-${i}`} className={styles.pageGap} aria-hidden="true">
                …
              </li>
            ) : (
              <li key={item}>
                {item === page ? (
                  <span className="gso-btn gso-btn--primary gso-btn--sm" aria-current="page">
                    <span className={styles.visuallyHidden}>Page </span>
                    {item}
                  </span>
                ) : (
                  <Link href={href(item)} className="gso-btn gso-btn--ghost gso-btn--sm">
                    <span className={styles.visuallyHidden}>Page </span>
                    {item}
                  </Link>
                )}
              </li>
            ),
          )}
        </ol>
        {page < pages ? (
          <Link href={href(page + 1)} rel="next" className="gso-btn gso-btn--secondary gso-btn--sm">
            Next
            <ChevronRight aria-hidden="true" />
          </Link>
        ) : (
          <span className={`gso-btn gso-btn--secondary gso-btn--sm ${styles.pagerOff}`} aria-hidden="true">
            Next
            <ChevronRight aria-hidden="true" />
          </span>
        )}
      </div>
    </nav>
  );
}

/** "12 listings", "3 furniture listings", '2 listings match "desk"'. */
function resultCount(total: number, category: Category | null, query: string | null): string {
  const noun = `${category ? `${CATEGORY_LABELS[category].toLowerCase()} ` : ''}${total === 1 ? 'listing' : 'listings'}`;
  if (query) return `${total} ${noun} ${total === 1 ? 'matches' : 'match'} “${query}”`;
  return `${total} ${noun} for sale`;
}

function Stats({ stats }: { stats: GridStats }) {
  const tiles = [
    { value: stats.active, label: 'For sale now' },
    { value: stats.newThisWeek, label: 'New this week' },
    { value: stats.free, label: 'Free' },
    { value: stats.sellers, label: stats.sellers === 1 ? 'Classmate selling' : 'Classmates selling' },
  ];
  return (
    <ul className={styles.stats} aria-label="Marketplace at a glance">
      {tiles.map(({ value, label }) => (
        <li key={label} className={styles.stat}>
          <span className={`${styles.statValue} heading-1`}>{value.toLocaleString('en-US')}</span>
          <span className="body-sm">{label}</span>
        </li>
      ))}
    </ul>
  );
}

function EmptyGrid({ category, query }: { category: Category | null; query: string | null }) {
  if (query) {
    return (
      <div className="gso-empty">
        <SearchX aria-hidden="true" />
        <h2 className="gso-empty__title">No listings match &ldquo;{query}&rdquo;</h2>
        <p className="gso-empty__body">Check the spelling, try fewer words, or look in every category.</p>
        <Link href={gridHref({ category: null, query: null })} className="gso-btn gso-btn--secondary">
          Clear search
        </Link>
      </div>
    );
  }
  if (category) {
    return (
      <div className="gso-empty">
        <ShoppingBag aria-hidden="true" />
        <h2 className="gso-empty__title">No {CATEGORY_LABELS[category].toLowerCase()} listed right now.</h2>
        <p className="gso-empty__body">Check back later, or see everything for sale.</p>
        <Link href="/marketplace" className="gso-btn gso-btn--secondary">
          Show all listings
        </Link>
      </div>
    );
  }
  return (
    <div className="gso-empty">
      <ShoppingBag aria-hidden="true" />
      <h2 className="gso-empty__title">Nothing for sale yet</h2>
      <p className="gso-empty__body">Moving out or upgrading? Create the first listing.</p>
      <Link href="/marketplace/new" className="gso-btn gso-btn--primary">
        Create listing
      </Link>
    </div>
  );
}
