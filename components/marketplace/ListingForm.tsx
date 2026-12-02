'use client';
// The listing form, for /marketplace/new and /marketplace/[id]/edit. Photos
// upload as soon as they're picked, two at a time (POST /marketplace/photos);
// the form then submits their URLs with the other fields to the createListing
// or updateListing server action, which checks everything again. What the
// student typed is kept if the server finds a problem.

import Link from 'next/link';
import { ImagePlus } from 'lucide-react';
import { useActionState, useEffect, useRef, useState } from 'react';
import { createListing, updateListing, type ListingFormState } from '@/lib/marketplace/actions.ts';
import { priceInputValue } from '@/lib/marketplace/format.js';
import { CATEGORIES, CATEGORY_LABELS, LIMITS, PHOTO_TYPES, validatePhotos } from '@/lib/marketplace/validation.js';
import { makeThumbnail, shrinkPhoto } from '@/lib/marketplace/compress.ts';
import styles from './marketplace.module.css';

type Photo = {
  key: string;
  name: string;
  previewUrl: string;
  status: 'uploading' | 'done';
  url: string | null;
  /** Uploaded in this form and not saved on a listing yet, so Remove deletes it from the server. */
  fresh: boolean;
};

const UPLOAD_FAILED = "That photo didn't upload. Try again or pick a smaller file.";

/** The listing being edited. Leave it out to create a new one. */
export type EditableListing = {
  id: number;
  title: string;
  description: string;
  category: string;
  priceCents: number;
  photoUrls: string[];
};

export function ListingForm({ listing }: { listing?: EditableListing }) {
  const editing = !!listing;
  const [state, formAction, submitting] = useActionState<ListingFormState, FormData>(editing ? updateListing : createListing, null);
  const [photos, setPhotos] = useState<Photo[]>(() =>
    (listing?.photoUrls ?? []).map((url, i) => ({ key: url, name: `Photo ${i + 1}`, previewUrl: url, status: 'done', url, fresh: false })),
  );
  const [photoError, setPhotoError] = useState<string | null>(null);
  // Controlled: React resets a form after each action, and a <select> doesn't
  // reliably go back to its defaultValue, so a server error would clear it.
  const [category, setCategory] = useState(listing?.category ?? '');
  const fileInput = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  // Free the in-browser previews when the form goes away.
  const previews = useRef(new Set<string>());
  useEffect(() => {
    const urls = previews.current;
    return () => urls.forEach((u) => URL.revokeObjectURL(u));
  }, []);

  const values = state?.values ?? (listing && {
    title: listing.title,
    description: listing.description,
    category: listing.category,
    price: priceInputValue(listing.priceCents),
  });
  const errors = state?.errors ?? {};
  const [preparing, setPreparing] = useState(false);
  const uploading = preparing || photos.some((p) => p.status === 'uploading');

  async function addPhotos(picked: File[]) {
    setPhotoError(null);
    if (picked.length === 0) return;
    const room = LIMITS.photosMax - photos.length;
    if (picked.length > room) {
      setPhotoError(room === 0 ? `You've added ${LIMITS.photosMax} photos, the most a listing can have.` : `Add up to ${LIMITS.photosMax} photos. Pick ${room} or fewer.`);
      return;
    }
    // Check the types first, so only photos are opened and shrunk.
    const typeProblem = validatePhotos(picked.map((f) => ({ type: f.type, size: 1 })));
    if (typeProblem) {
      setPhotoError(typeProblem);
      return;
    }
    // Shrink before checking the size: a large phone photo is fine once shrunk.
    setPreparing(true);
    const files = await Promise.all(picked.map(shrinkPhoto)).finally(() => setPreparing(false));
    const problem = validatePhotos(files);
    if (problem) {
      setPhotoError(problem);
      return;
    }

    const added: Photo[] = files.map((file) => {
      const previewUrl = URL.createObjectURL(file);
      previews.current.add(previewUrl);
      return { key: crypto.randomUUID(), name: file.name, previewUrl, status: 'uploading', url: null, fresh: true };
    });
    setPhotos((current) => [...current, ...added]);

    // Only the cover (the listing's first photo) gets a grid thumbnail: the
    // grid shows nothing else, and each thumbnail costs a Blob operation.
    const coverFirst = photos.length === 0;
    await Promise.all(
      added.map(async (photo, i) => {
        const url = await upload(files[i], coverFirst && i === 0).catch((e: Error) => {
          setPhotoError(e.message || UPLOAD_FAILED);
          return null;
        });
        setPhotos((current) =>
          url
            ? current.map((p) => (p.key === photo.key ? { ...p, status: 'done', url } : p))
            : current.filter((p) => p.key !== photo.key),
        );
      }),
    );
  }

  function removePhoto(key: string) {
    setPhotoError(null);
    const photo = photos.find((p) => p.key === key);
    // Free the student's unattached-photo limit. If this fails, the photo
    // still expires on its own after an hour.
    if (photo?.fresh && photo.url) {
      void fetch(`/marketplace/photos?url=${encodeURIComponent(photo.url)}`, { method: 'DELETE' }).catch(() => {});
    }
    setPhotos((current) => current.filter((p) => p.key !== key));
  }

  const photoMessage = photoError ?? errors.photos ?? null;

  return (
    <form action={formAction} className={styles.form} noValidate>
      {listing && <input type="hidden" name="id" value={listing.id} />}
      {errors.form && (
        <div className="gso-alert gso-alert--error" role="alert">
          <div>
            <p className="gso-alert__title">{errors.form}</p>
          </div>
        </div>
      )}

      <Field id="title" label="Title" error={errors.title} help={'What you\'re selling, like "IKEA desk, white".'}>
        {(describedBy) => (
          <input
            id="title"
            name="title"
            className="gso-input"
            maxLength={LIMITS.titleMax}
            defaultValue={values?.title}
            aria-invalid={errors.title ? true : undefined}
            aria-describedby={describedBy}
            required
          />
        )}
      </Field>

      <div className={styles.row}>
        <Field id="category" label="Category" error={errors.category}>
          {(describedBy) => (
            <select
              id="category"
              name="category"
              className="gso-select"
              value={category}
              onChange={(e) => setCategory(e.currentTarget.value)}
              aria-invalid={errors.category ? true : undefined}
              aria-describedby={describedBy}
              required
            >
              <option value="" disabled>
                Choose a category
              </option>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_LABELS[c]}
                </option>
              ))}
            </select>
          )}
        </Field>

        <Field id="price" label="Price" error={errors.price} help="Price in dollars. Leave empty if it's free.">
          {(describedBy) => (
            <input
              id="price"
              name="price"
              className="gso-input"
              inputMode="decimal"
              autoComplete="off"
              placeholder="40"
              defaultValue={values?.price}
              aria-invalid={errors.price ? true : undefined}
              aria-describedby={describedBy}
            />
          )}
        </Field>
      </div>

      <Field
        id="description"
        label="Description"
        optional
        error={errors.description}
        help="Condition, size, when you can meet. Don't include your phone number, email, address or payment details. Buyers will email you."
      >
        {(describedBy) => (
          <textarea
            id="description"
            name="description"
            className="gso-textarea"
            rows={5}
            maxLength={LIMITS.descriptionMax}
            defaultValue={values?.description}
            aria-invalid={errors.description ? true : undefined}
            aria-describedby={describedBy}
          />
        )}
      </Field>

      <Field
        id="photos"
        label="Photos"
        optional
        error={photoMessage ?? undefined}
        help="Add up to 5 photos. The first one is the cover. JPG, PNG, WebP or HEIC. Large photos are made smaller before they upload."
        after={
          photos.length > 0 && (
            <ul className={styles.thumbs} aria-label="Photos added">
              {photos.map((photo, i) => (
                <li key={photo.key} className={styles.thumb}>
                  <img className={styles.thumbImage} src={photo.previewUrl} alt={`Photo ${i + 1}`} />
                  <p className={styles.thumbCaption}>
                    {photo.status === 'uploading' ? 'Uploading…' : i === 0 ? 'Cover photo' : `Photo ${i + 1}`}
                  </p>
                  {photo.url && <input type="hidden" name="photoUrl" value={photo.url} />}
                  <button
                    type="button"
                    className="gso-btn gso-btn--ghost gso-btn--sm"
                    onClick={() => removePhoto(photo.key)}
                    disabled={photo.status === 'uploading'}
                    aria-label={`Remove photo ${i + 1}`}
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          )
        }
      >
        {(describedBy) => {
          const full = photos.length >= LIMITS.photosMax;
          return (
            <div
              className={[styles.picker, dragging && styles.pickerOver, full && styles.pickerDisabled].filter(Boolean).join(' ')}
              onClick={(e) => {
                if (!full && e.target !== fileInput.current) fileInput.current?.click();
              }}
              onDragOver={(e) => {
                if (full) return;
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                if (!full) void addPhotos(Array.from(e.dataTransfer.files));
              }}
            >
              <ImagePlus aria-hidden="true" />
              <p className={`${styles.pickerTitle} body-sm`}>
                {full ? `You've added ${LIMITS.photosMax} photos` : 'Add photos'}
              </p>
              <p className="body-sm" aria-hidden="true">
                {full ? 'Remove one to add another.' : 'Choose photos from your phone or computer, or drag them here.'}
              </p>
              <input
                ref={fileInput}
                id="photos"
                type="file"
                className={styles.visuallyHidden}
                accept={PHOTO_TYPES.join(',')}
                multiple
                disabled={full}
                aria-invalid={photoMessage ? true : undefined}
                aria-describedby={describedBy}
                onChange={(e) => {
                  const files = Array.from(e.currentTarget.files ?? []);
                  e.currentTarget.value = '';
                  void addPhotos(files);
                }}
              />
            </div>
          );
        }}
      </Field>

      <div className={styles.actions}>
        <button type="submit" className="gso-btn gso-btn--primary" disabled={submitting || uploading}>
          {editing ? (submitting ? 'Saving…' : 'Save changes') : submitting ? 'Creating listing…' : 'Create listing'}
        </button>
        {listing && (
          <Link href={`/marketplace/${listing.id}`} className="gso-btn gso-btn--secondary">
            Cancel
          </Link>
        )}
      </div>
      {preparing && <p className="gso-help">Preparing your photos…</p>}
      {uploading && !preparing && <p className="gso-help">Wait for your photos to finish uploading.</p>}
    </form>
  );
}

/** A labeled field in the TextField pattern (design-system/components/TextField.md). */
function Field({
  id,
  label,
  optional,
  help,
  error,
  after,
  children,
}: {
  id: string;
  label: string;
  optional?: boolean;
  help?: string;
  error?: string;
  /** Shown after the help text and error, e.g. the photo thumbnails. */
  after?: React.ReactNode;
  children: (describedBy: string | undefined) => React.ReactNode;
}) {
  const ids = [help && `${id}-help`, error && `${id}-error`].filter(Boolean).join(' ') || undefined;
  return (
    <div className="gso-field">
      <label className="gso-label" htmlFor={id}>
        {label}
        {optional && <span className="gso-optional"> (optional)</span>}
      </label>
      {children(ids)}
      {help && (
        <p className="gso-help" id={`${id}-help`}>
          {help}
        </p>
      )}
      {error && (
        <p className="gso-error" id={`${id}-error`} role="alert">
          {error}
        </p>
      )}
      {after}
    </div>
  );
}

/**
 * The server takes at most two uploads per student at a time (security audit
 * SA-31), so the form queues the rest. Shared by every pick in this tab.
 */
const UPLOADS_AT_ONCE = 2;
let uploadsRunning = 0;
const uploadsWaiting: Array<() => void> = [];

async function upload(file: File, withThumbnail: boolean): Promise<string> {
  if (uploadsRunning < UPLOADS_AT_ONCE) uploadsRunning++;
  else await new Promise<void>((start) => uploadsWaiting.push(start)); // the finished upload hands over its slot
  try {
    return await send(file, withThumbnail);
  } finally {
    const next = uploadsWaiting.shift();
    if (next) next();
    else uploadsRunning--;
  }
}

async function send(file: File, withThumbnail: boolean): Promise<string> {
  const body = new FormData();
  body.append('photo', file);
  // The grid's small copy (free-plan data transfer). Optional: without it the grid shows the photo.
  const thumb = withThumbnail ? await makeThumbnail(file) : null;
  if (thumb) body.append('thumb', thumb);
  const response = await fetch('/marketplace/photos', { method: 'POST', body });
  const data = (await response.json().catch(() => ({}))) as { url?: string; error?: string };
  if (!response.ok || !data.url) throw new Error(data.error ?? UPLOAD_FAILED);
  return data.url;
}
