import { AdminSidebar } from '@/components/admin';
import { LogoutButton } from '@/components/auth';
import { gateEnabled } from '@/lib/serverAuth';

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-screen -mt-8 -mx-4">
      <AdminSidebar />
      <main className="flex-1 bg-gray-50 dark:bg-gray-950 p-8">
        {gateEnabled() && (
          <div className="mb-6 flex justify-end">
            <LogoutButton />
          </div>
        )}
        {children}
      </main>
    </div>
  );
}
