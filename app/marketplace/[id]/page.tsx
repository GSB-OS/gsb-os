// /marketplace/[id]: one listing. Photos, title, price, category,
// description and seller, then what this viewer can do:
// - another student: Contact seller (a mailto to the seller's Stanford email),
//   or, on a made-up sample listing, a note that there's no one to contact
// - the seller: Mark as sold or Relist, and Delete listing
// - an admin: Remove listing
// A sold listing still opens from an old link, with a Sold notice and no
// Contact button. Every action is checked again on the server (actions.ts).
// Photos: ?photo=N picks the one shown large (links, so no script is needed).
// Below: tips for meeting up, more from the same seller and the same category.

import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ChevronLeft, ChevronRight, CircleCheck, CircleUser, CircleX, Info, Mail, ShieldCheck, TriangleAlert } from 'lucide-react';
import { requireUser } from '@/lib/marketplace/foundation.ts';
import { getListingStore, type ListingCardData, type ListingDetail } from '@/lib/marketplace/store.ts';
import { availablePhotos, gridCover } from '@/lib/marketplace/photos.ts';
import { CoverImage } from '@/components/marketplace/CoverImage.tsx';
import { deleteListing, markSold, relist } from '@/lib/marketplace/actions.ts';
import { canDelete, isAdmin, isSeller } from '@/lib/marketplace/permissions.js';
import { CATEGORY_LABELS } from '@/lib/marketplace/validation.js';
import { LISTING_LIMITS, PHOTO_RETENTION } from '@/lib/marketplace/limits.js';
import { contactSellerHref, formatPosted, formatPrice, hasPriceChanges, photoAlt, priceHistoryRows } from '@/lib/marketplace/format.js';
import { CategoryIcon } from '@/components/marketplace/CategoryIcon.tsx';
import { Crumbs } from '@/components/marketplace/Crumbs.tsx';
import { ListingCard } from '@/components/marketplace/ListingCard.tsx';
import { CopyLinkButton } from '@/components/marketplace/CopyLinkButton.tsx';
import styles from '@/components/marketplace/marketplace.module.css';

export const dynamic = 'force-dynamic';

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

async function load(idParam: string): Promise<ListingDetail | null> {
  if (!/^\d{1,9}$/.test(idParam)) return null;
  return getListingStore().get(Number(idParam));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const listing = await load((await params).id);
  return { title: listing ? listing.title : 'Listing not found' };
}

const DONE: Record<string, { variant: 'success' | 'error'; title: string; body?: string }> = {
  created: { variant: 'success', title: 'Listing created.', body: "It's in the Marketplace grid now." },
  sold: {
    variant: 'success',
    title: 'Marked as sold.',
    body: `It's no longer in the grid. You can relist it anytime. Its photos are deleted ${PHOTO_RETENTION.soldDays} days after it's sold.`,
  },
  relisted: { variant: 'success', title: 'Listing relisted.', body: "It's back in the grid." },
  updated: { variant: 'success', title: 'Changes saved.' },
  'not-allowed': { variant: 'error', title: 'Only the seller can change this listing.' },
  'too-many': {
    variant: 'error',
    title: `You have ${LISTING_LIMITS.activeMax} listings for sale, the most we allow.`,
    body: 'Mark one as sold or delete it, then relist this one.',
  },
};

export default async function ListingPage({ params, searchParams }: Props) {
  const { id } = await params;
  const query = await searchParams;
  const user = await requireUser(`/marketplace/${id}`);
  const listing = await load(id);
  if (!listing) notFound();

  const seller = isSeller(user, listing);
  const sold = listing.status === 'sold';
  // Someone else's sample listing: nobody to contact or meet.
  const sampleOnly = listing.sample && !seller;
  const confirmingDelete = query.confirm === 'delete' && canDelete(user, listing);
  const done = typeof query.done === 'string' ? DONE[query.done] : undefined;
  const removeLabel = seller ? 'Delete listing' : 'Remove listing';
  const now = new Date();
  const photoCount = availablePhotos(listing.photoUrls).length;
  const photoParam = typeof query.photo === 'string' && /^\d$/.test(query.photo) ? Number(query.photo) : 0;
  const fromSeller = sold || seller ? [] : await moreFromSeller(listing);
  const shownIds = new Set([listing.id, ...fromSeller.map((l) => l.id)]);
  const related = sold ? [] : (await moreInCategory(listing)).filter((l) => !shownIds.has(l.id)).slice(0, 4);

  return (
    <div className="gso-container">
      <Crumbs
        trail={[
          { href: '/marketplace', label: 'Marketplace' },
          ...(seller
            ? [{ href: '/marketplace/mine', label: 'My listings' }]
            : [{ href: `/marketplace?category=${listing.category}`, label: CATEGORY_LABELS[listing.category] }]),
        ]}
        current={listing.title}
      />

      <div className={styles.listing}>
        <Photos listing={listing} selected={photoParam} />

        <div className={styles.details}>
          {done && (
            <div className={`gso-alert gso-alert--${done.variant}`} role={done.variant === 'error' ? 'alert' : 'status'}>
              {done.variant === 'error' ? <CircleX aria-hidden="true" /> : <CircleCheck aria-hidden="true" />}
              <div>
                <p className="gso-alert__title">{done.title}</p>
                {done.body && <p className="gso-alert__body">{done.body}</p>}
              </div>
            </div>
          )}

          {sold && !seller && (
            <div className="gso-alert gso-alert--info">
              <Info aria-hidden="true" />
              <div>
                <p className="gso-alert__title">Sold</p>
                <p className="gso-alert__body">This item isn&apos;t available anymore.</p>
              </div>
            </div>
          )}

          <div className={styles.heading}>
            <p className="gso-pagehead__eyebrow">
              {CATEGORY_LABELS[listing.category].toUpperCase()} · POSTED {formatPosted(listing.createdAt, now).toUpperCase()}
            </p>
            <h1 className={`${styles.title} gso-pagehead__title`}>{listing.title}</h1>
            <p className={`${styles.price} heading-2`}>{formatPrice(listing.priceCents)}</p>
            <div className={styles.chips}>
              {sold ? (
                <span className="gso-chip gso-chip--plain gso-chip--muted">Sold</span>
              ) : (
                !listing.sample && <span className="gso-chip gso-chip--plain gso-chip--success">For sale</span>
              )}
              {listing.sample && <span className="gso-chip gso-chip--plain gso-chip--muted">Sample</span>}
              {isNew(listing.createdAt, now) && !sold && <span className="gso-chip gso-chip--plain gso-chip--info">New this week</span>}
              <span className="gso-chip gso-chip--plain gso-chip--muted">
                {photoCount === 0 ? 'No photos' : photoCount === 1 ? '1 photo' : `${photoCount} photos`}
              </span>
            </div>
          </div>

          {confirmingDelete ? (
            <div className="gso-alert gso-alert--warning" role="alert">
              <TriangleAlert aria-hidden="true" />
              <div className={styles.confirm}>
                <p className="gso-alert__title">{seller ? 'Delete this listing?' : 'Remove this listing?'}</p>
                <p className="gso-alert__body">It and its photos are deleted for good. This can&apos;t be undone.</p>
                <form action={deleteListing} className={styles.actions}>
                  <input type="hidden" name="id" value={listing.id} />
                  <button type="submit" className="gso-btn gso-btn--danger">
                    {removeLabel}
                  </button>
                  <Link href={`/marketplace/${listing.id}`} className="gso-btn gso-btn--secondary">
                    Cancel
                  </Link>
                </form>
              </div>
            </div>
          ) : (
            <div className={styles.panel}>
              <div className={styles.seller}>
                <CircleUser aria-hidden="true" />
                <div>
                  <p className={styles.sellerName}>{seller ? 'Your listing' : listing.sellerName}</p>
                  <p className={`${styles.note} body-sm`}>{seller ? 'You\u2019re the seller' : 'Seller'}</p>
                </div>
              </div>

              <div className={styles.panelActions}>
                {!seller && !sold && !sampleOnly && (
                  <a href={contactSellerHref({ email: listing.sellerEmail, title: listing.title })} className="gso-btn gso-btn--primary">
                    <Mail aria-hidden="true" />
                    Contact seller
                  </a>
                )}
                {seller && (
                  <form action={sold ? relist : markSold}>
                    <input type="hidden" name="id" value={listing.id} />
                    <button type="submit" className={`gso-btn ${sold ? 'gso-btn--secondary' : 'gso-btn--primary'}`}>
                      {sold ? 'Relist' : 'Mark as sold'}
                    </button>
                  </form>
                )}
                {seller && (
                  <Link href={`/marketplace/${listing.id}/edit`} className="gso-btn gso-btn--secondary">
                    Edit listing
                  </Link>
                )}
                {!sold && <CopyLinkButton path={`/marketplace/${listing.id}`} />}
                {(seller || isAdmin(user)) && (
                  <Link href={`/marketplace/${listing.id}?confirm=delete`} className="gso-btn gso-btn--danger">
                    {removeLabel}
                  </Link>
                )}
              </div>

              {sampleOnly && !sold && (
                <div className="gso-alert gso-alert--info">
                  <Info aria-hidden="true" />
                  <div>
                    <p className="gso-alert__title">Sample listing</p>
                    <p className="gso-alert__body">
                      It shows what the Marketplace looks like. It isn&apos;t for sale and there&apos;s no seller to contact.
                    </p>
                  </div>
                </div>
              )}

              {!seller && !sold && !sampleOnly && (
                <p className={`${styles.note} body-sm`}>
                  Or email{' '}
                  {/* Encoded like Contact seller, so characters in an email can't add recipients (SA-29). */}
                  <a href={contactSellerHref({ email: listing.sellerEmail, title: listing.title })} className="gso-link">
                    {listing.sellerEmail}
                  </a>
                  . You meet up and pay outside GSB OS.
                </p>
              )}
            </div>
          )}

          {listing.description && (
            <section className={styles.section} aria-labelledby="listing-details">
              <h2 id="listing-details" className="heading-3">
                Details
              </h2>
              <p className={styles.description}>{listing.description}</p>
            </section>
          )}

          {hasPriceChanges(listing.priceHistory) && <PastPrices listing={listing} />}
          {!seller && !sold && !sampleOnly && (
            <section className={styles.section} aria-labelledby="meeting-up">
              <h2 id="meeting-up" className={`heading-3 ${styles.iconHeading}`}>
                <ShieldCheck aria-hidden="true" />
                Meeting up
              </h2>
              <ul className={styles.tips}>
                <li>Meet on campus in daylight, somewhere public like the GSB courtyard.</li>
                <li>See the item before you pay, and pay when you pick it up.</li>
                <li>Never send money or a deposit before you&apos;ve met.</li>
              </ul>
            </section>
          )}
        </div>
      </div>

      {fromSeller.length > 0 && (
        <section className={styles.more} aria-labelledby="seller-heading">
          <div className={styles.moreHead}>
            <h2 id="seller-heading" className="heading-2">
              More from {listing.sellerName}
            </h2>
          </div>
          <div className={styles.grid}>
            {fromSeller.map((l) => (
              <ListingCard key={l.id} listing={l} now={now} />
            ))}
          </div>
        </section>
      )}

      {related.length > 0 && (
        <section className={styles.more} aria-labelledby="more-heading">
          <div className={styles.moreHead}>
            <h2 id="more-heading" className="heading-2">
              More in {CATEGORY_LABELS[listing.category]}
            </h2>
            <Link href={`/marketplace?category=${listing.category}`} className="gso-link body-sm">
              See all in {CATEGORY_LABELS[listing.category]}
            </Link>
          </div>
          <div className={styles.grid}>
            {related.map((l) => (
              <ListingCard key={l.id} listing={l} now={now} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

function PastPrices({ listing }: { listing: ListingDetail }) {
  const rows = priceHistoryRows(listing.priceHistory);
  return (
    <section className={styles.section} aria-labelledby="past-prices">
      <h2 id="past-prices" className="heading-3">
        Past prices
      </h2>
      <ol className={styles.prices}>
        {rows.map((r, i) => (
          <li key={i} className={styles.priceRow}>
            <span className={styles.priceWhen}>{i === 0 ? `Now · ${r.when}` : r.when}</span>
            <span className={styles.priceAmount}>{r.price}</span>
            <span
              className={`gso-chip gso-chip--plain ${
                r.direction === 'down' ? 'gso-chip--success' : r.direction === 'up' ? 'gso-chip--muted' : 'gso-chip--info'
              }`}
            >
              {r.change}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

function isNew(createdAt: Date, now: Date): boolean {
  return now.getTime() - createdAt.getTime() < WEEK_MS;
}

/** Up to 4 of this seller's other active listings, newest first. Empty if loading them fails. */
async function moreFromSeller(listing: ListingDetail): Promise<ListingCardData[]> {
  try {
    const theirs = await getListingStore().listBySeller(listing.sellerId, 'active');
    return theirs.filter((l) => l.id !== listing.id).slice(0, 4);
  } catch (e) {
    console.error("Loading the seller's other listings failed:", e);
    return [];
  }
}

/** Up to 8 other active listings in the same category, newest first (the page shows 4). Empty if loading them fails. */
async function moreInCategory(listing: ListingDetail): Promise<ListingCardData[]> {
  try {
    const { listings } = await getListingStore().listActive({ category: listing.category, limit: 9 });
    return listings.filter((l) => l.id !== listing.id);
  } catch (e) {
    console.error('Loading related listings failed:', e);
    return [];
  }
}

function Photos({ listing, selected }: { listing: ListingDetail; selected: number }) {
  const urls = availablePhotos(listing.photoUrls);
  const count = urls.length;
  if (count === 0) {
    return (
      <div className={`${styles.cover} ${styles.coverEmpty}`}>
        <CategoryIcon category={listing.category} caption="No photos" />
      </div>
    );
  }
  const index = Math.min(selected, count - 1);
  const href = (i: number) => (i === 0 ? `/marketplace/${listing.id}` : `/marketplace/${listing.id}?photo=${i}`);
  return (
    <div id="photos">
      <div className={styles.cover}>
        <a href={urls[index]} target="_blank" rel="noopener" className={styles.coverLink} aria-label={`Open photo ${index + 1} full size`}>
          <img src={urls[index]} alt={photoAlt(listing.title, index, count)} />
        </a>
        {count > 1 && (
          <>
            <Link
              href={href((index - 1 + count) % count)}
              scroll={false}
              className={`${styles.photoNav} ${styles.photoPrev}`}
              aria-label="Previous photo"
            >
              <ChevronLeft aria-hidden="true" />
            </Link>
            <Link
              href={href((index + 1) % count)}
              scroll={false}
              className={`${styles.photoNav} ${styles.photoNext}`}
              aria-label="Next photo"
            >
              <ChevronRight aria-hidden="true" />
            </Link>
            <span className={styles.photoCounter}>
              {index + 1} of {count}
            </span>
          </>
        )}
      </div>
      {count > 1 && (
        <ul className={styles.gallery} aria-label="Photos">
          {urls.map((url, i) => (
            <li key={url}>
              <Link href={href(i)} scroll={false} aria-current={i === index ? 'true' : undefined} aria-label={`Show photo ${i + 1}`}>
                <span className={styles.thumbImage}>
                  <CoverImage {...gridCover(url)} alt="" />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
