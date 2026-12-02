// /sign-up: there's no sign-up anymore. The first Google sign-in creates the
// account, so old links go to the sign-in page.

import { redirect } from 'next/navigation';

export const dynamic = 'force-dynamic';

export default function SignUpPage() {
  redirect('/sign-in');
}
