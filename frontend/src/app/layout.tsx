import { Link, Outlet } from "react-router";

import { ConnectionStatus } from "@/features/connection-status/components/connection-status";

export function Layout() {
  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 border-b px-6 py-3">
        <Link to="/" className="font-semibold">
          fidem dashboard
        </Link>
        <ConnectionStatus />
      </header>
      <main className="px-6 py-6">
        <Outlet />
      </main>
    </>
  );
}
