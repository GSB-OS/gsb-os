// Shared types used across modules. Owned by the foundation (Yerbatyr).
// Changes here are shared changes: announce them in the group chat first.

export type Role = 'student' | 'group_leader' | 'admin';

export const ROLES: readonly Role[] = ['student', 'group_leader', 'admin'];

/** A signed-in student, as returned by currentUser(). Never includes the password hash. */
export type User = { id: number; email: string; name: string; role: Role };

// ---- Marketplace (Arjun) ----
// Announced in the group chat with the Marketplace migration
// (db/migrations/marketplace/001_create_listings.sql). Other modules (for
// example a "New in Marketplace" tile on Home) can use these.

export type ListingCategory =
  | 'furniture' | 'electronics' | 'books' | 'clothing'
  | 'tickets' | 'housing' | 'other';

export type ListingStatus = 'active' | 'sold';

export type Listing = {
  id: number;
  sellerId: number;
  title: string;
  description: string;
  category: ListingCategory;
  priceCents: number;
  status: ListingStatus;
  soldAt: string | null;
  createdAt: string;
  updatedAt: string;
  photos: { url: string; position: number }[];
};
