import { Link, Outlet } from "react-router";

export function Layout() {
  return (
    <>
      <header className="border-b px-6 py-3">
        <Link to="/" className="font-semibold">
          fidem dashboard
        </Link>
      </header>
      <main className="px-6 py-6">
        <Outlet />
      </main>
    </>
  );
}
