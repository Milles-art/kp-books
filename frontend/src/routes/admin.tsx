import { Link, Outlet, createFileRoute } from "@tanstack/react-router";
import { ArrowLeftIcon, BookIcon, LayoutDashboardIcon, ReceiptIcon, SettingsIcon, ShieldAlertIcon, UserRoundIcon, UsersIcon } from "lucide-react";
import Logo from "@/components/logo.tsx";
import ThemeToggle from "@/components/theme-toggle.tsx";
import { Button } from "@/components/ui/button.tsx";
import { SignInButton } from "@/components/ui/signin.tsx";
import { Skeleton } from "@/components/ui/skeleton.tsx";
import { useAuth } from "@/hooks/use-auth.ts";
import AdminStepUp from "./admin/-components/admin-step-up";

export const Route = createFileRoute("/admin")({
  head: () => ({ meta: [{ title: "Admin | KP Book" }, { name: "robots", content: "noindex" }] }),
  component: AdminLayout,
});

const NAV = [
  { to: "/admin", label: "Overview", icon: LayoutDashboardIcon, exact: true, permission: "overview" },
  { to: "/admin/orders", label: "Orders", icon: ReceiptIcon, exact: false, permission: "finance" },
  { to: "/admin/books", label: "Books", icon: BookIcon, exact: false, permission: "catalog" },
  { to: "/admin/authors", label: "Authors", icon: UsersIcon, exact: false, permission: "catalog" },
  { to: "/admin/readers", label: "Readers", icon: UserRoundIcon, exact: false, permission: "readers" },
  { to: "/admin/settings", label: "Settings", icon: SettingsIcon, exact: false, permission: "settings" },
] as const;

function Centered({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-5 px-5 py-24 text-center">{children}</div>
  );
}

function AdminShell({ permissions }: { permissions: readonly string[] }) {
  const showControlLink = ["localhost", "127.0.0.1"].includes(window.location.hostname);
  return (
    <div className="mx-auto grid max-w-[1400px] gap-6 px-4 py-6 sm:px-6 md:grid-cols-[220px_1fr]">
      <nav className="flex gap-1 overflow-x-auto md:flex-col">
        {showControlLink && (
          <a href="http://127.0.0.1:5174/dashboard" className="flex shrink-0 items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold whitespace-nowrap text-muted-foreground hover:bg-secondary hover:text-foreground">
            <ArrowLeftIcon className="size-4" aria-hidden="true" /> Back to KP Control
          </a>
        )}
        {NAV.filter((entry) => entry.permission === "overview" || permissions.includes(entry.permission)).map(({ to, label, icon: Icon, exact }) => (
          <Link
            key={to}
            to={to}
            activeOptions={{ exact }}
            className="flex cursor-pointer items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold whitespace-nowrap text-muted-foreground hover:bg-secondary hover:text-foreground data-[status=active]:bg-secondary data-[status=active]:text-foreground"
          >
            <Icon className="size-4" /> {label}
          </Link>
        ))}
      </nav>
      <main className="min-w-0"><Outlet /></main>
      <AdminStepUp />
    </div>
  );
}

function AdminLayout() {
  const { user, loading } = useAuth();
  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border/60">
        <div className="mx-auto flex h-16 max-w-[1400px] items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <Logo />
            <span className="rounded-full bg-primary px-3 py-1 text-[10px] font-bold tracking-widest text-primary-foreground uppercase">Admin</span>
          </div>
          <div className="flex items-center gap-1">
            <Link to="/" className="cursor-pointer px-3 text-sm font-semibold text-muted-foreground hover:text-foreground">View site</Link>
            <ThemeToggle />
            <SignInButton size="sm" variant="ghost" />
          </div>
        </div>
      </header>
      {loading ? (
        <Skeleton className="mx-5 mt-10 h-64 rounded-3xl" />
      ) : user?.role === "admin" ? (
        <AdminShell permissions={user.permissions ?? []} />
      ) : (
        <Centered>
          <ShieldAlertIcon className="size-12 text-primary" />
          <h1 className="font-display text-5xl uppercase">Admin sign in</h1>
          <p className="text-muted-foreground">Sign in to manage books and authors.</p>
          <Button variant="pill" size="xl" nativeButton={false} render={<a href={`/auth/sign-in?${new URLSearchParams({ admin: "true", returnTo: location.pathname + location.search })}`} />}>
            Admin sign in
          </Button>
        </Centered>
      )}
    </div>
  );
}
