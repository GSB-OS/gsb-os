// TEMPORARY: replace when the foundation lands (Marketplace, Arjun).
import { ShoppingBag } from 'lucide-react';
import { ComingSoon } from '@/lib/dev-stubs/ComingSoon.tsx';

export const metadata = { title: 'Marketplace' };

export default function MarketplacePage() {
  return <ComingSoon title="Marketplace" icon={ShoppingBag} body="Listings from classmates buying and selling will show up here." />;
}
