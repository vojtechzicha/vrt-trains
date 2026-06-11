import { redirect } from 'next/navigation';
import { gateEnabled } from '@/lib/serverAuth';
import { LoginForm } from './LoginForm';

export const dynamic = 'force-dynamic';

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string }>;
}) {
  // With no password configured the admin area is open — nothing to log in to.
  if (!gateEnabled()) {
    redirect('/admin');
  }

  const { from } = await searchParams;
  // Only allow same-app relative redirects.
  const target = from && from.startsWith('/') && !from.startsWith('//') ? from : '/admin';

  return (
    <div className="mx-auto max-w-sm py-16">
      <h1 className="mb-6 text-2xl font-semibold">Admin sign in</h1>
      <LoginForm from={target} />
    </div>
  );
}
