// /marketplace/[id]: one listing. Photos, title, price, category,
// description and seller, then what this viewer can do:
// - another student: Contact seller (a mailto to the seller's Stanford email)
// - the seller: Mark as sold or Relist, and Delete listing
// - an admin: Remove listing
// A sold listing still opens from an old link, with a Sold notice and no
// Contact button. Every action is checked again on the server (actions.ts).

import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { CircleCheck, CircleX, Info, Mail, TriangleAlert } from 'lucide-react';
import { requireUser } from '@/lib/marketplace/foundation.ts';
import { getListingStore, type ListingDetail } from '@/lib/marketplace/store.ts';
import { availablePhotos } from '@/lib/marketplace/photos.ts';
import { deleteListing, markSold, relist } from '@/lib/marketplace/actions.ts';
import { canDelete, isAdmin, isSeller } from '@/lib/marketplace/permissions.js';
import { CATEGORY_LABELS } from '@/lib/marketplace/validation.js';
import { LISTING_LIMITS } from '@/lib/marketplace/limits.js';
import { contactSellerHref, formatPosted, formatPrice, photoAlt } from '@/lib/marketplace/format.js';
import { CategoryIcon } from '@/components/marketplace/CategoryIcon.tsx';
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
  sold: { variant: 'success', title: 'Marked as sold.', body: "It's no longer in the grid. You can relist it anytime." },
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
  const confirmingDelete = query.confirm === 'delete' && canDelete(user, listing);
  const done = typeof query.done === 'string' ? DONE[query.done] : undefined;
  const removeLabel = seller ? 'Delete listing' : 'Remove listing';

  return (
    <div className="gso-container">
      <div className="gso-pagehead">
        <div>
          <p className="gso-pagehead__eyebrow">
            <Link href="/marketplace" className="gso-link">
              Marketplace
            </Link>
            {seller && (
              <>
                {' · '}
                <Link href="/marketplace/mine" className="gso-link">
                  My listings
                </Link>
              </>
            )}
          </p>
        </div>
      </div>

      <div className={styles.listing}>
        <Photos listing={listing} />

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

          <div>
            <h1 className="gso-pagehead__title">{listing.title}</h1>
            <p className="gso-price">{formatPrice(listing.priceCents)}</p>
          </div>

          <p className={styles.meta}>
            {CATEGORY_LABELS[listing.category]} · Posted {formatPosted(listing.createdAt, new Date())} · {seller ? 'Your listing' : listing.sellerName}
            {sold && (
              <>
                {' '}
                <span className="gso-chip gso-chip--muted gso-chip--plain">Sold</span>
              </>
            )}
          </p>

          {listing.description && <p className={styles.description}>{listing.description}</p>}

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
            <div className={styles.actions}>
              {!seller && !sold && (
                <a href={contactSellerHref({ email: listing.sellerEmail, title: listing.title })} className="gso-btn gso-btn--primary">
                  <Mail aria-hidden="true" />
                  Contact seller
                </a>
              )}
              {seller && (
                <Link href={`/marketplace/${listing.id}/edit`} className="gso-btn gso-btn--secondary">
                  Edit listing
                </Link>
              )}
              {seller && (
                <form action={sold ? relist : markSold}>
                  <input type="hidden" name="id" value={listing.id} />
                  <button type="submit" className={`gso-btn ${sold ? 'gso-btn--secondary' : 'gso-btn--primary'}`}>
                    {sold ? 'Relist' : 'Mark as sold'}
                  </button>
                </form>
              )}
              {(seller || isAdmin(user)) && (
                <Link href={`/marketplace/${listing.id}?confirm=delete`} className="gso-btn gso-btn--danger">
                  {removeLabel}
                </Link>
              )}
            </div>
          )}

          {!seller && !sold && (
            <p className={styles.meta}>
              Or email{' '}
              {/* Encoded like Contact seller, so characters in an email can't add recipients (SA-29). */}
              <a href={contactSellerHref({ email: listing.sellerEmail, title: listing.title })} className="gso-link">
                {listing.sellerEmail}
              </a>
              . You meet up and pay outside GSB OS.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

function Photos({ listing }: { listing: ListingDetail }) {
  const urls = availablePhotos(listing.photoUrls);
  const [cover, ...rest] = urls;
  const count = urls.length;
  return (
    <div>
      <div className={styles.cover}>
        {cover ? <img src={cover} alt={photoAlt(listing.title, 0, count)} /> : <CategoryIcon category={listing.category} />}
      </div>
      {rest.length > 0 && (
        <ul className={styles.gallery} aria-label="More photos">
          {rest.map((url, i) => (
            <li key={url}>
              <a href={url} target="_blank" rel="noopener">
                <img className={styles.thumbImage} src={url} alt={photoAlt(listing.title, i + 1, count)} loading="lazy" />
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
