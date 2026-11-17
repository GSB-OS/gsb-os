// Who can do what to a listing (docs/modules/marketplace.md, "Server rules").
// Pure functions: server actions call these before changing anything, and
// pages use the same ones to decide which buttons to show.

/** @typedef {{ id: number, role: string }} Viewer */
/** @typedef {{ sellerId: number }} Owned */

/**
 * The seller can edit, mark as sold, relist and delete their own listing.
 * @param {Viewer | null} user
 * @param {Owned} listing
 */
export function isSeller(user, listing) {
  return !!user && user.id === listing.sellerId;
}

/**
 * An admin can remove any listing (a hard delete, like the seller's).
 * @param {Viewer | null} user
 */
export function isAdmin(user) {
  return !!user && user.role === 'admin';
}

/**
 * Whether the user may delete this listing: its seller, or an admin.
 * @param {Viewer | null} user
 * @param {Owned} listing
 */
export function canDelete(user, listing) {
  return isSeller(user, listing) || isAdmin(user);
}
