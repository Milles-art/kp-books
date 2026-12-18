import { Link } from "@tanstack/react-router";
import { BookmarkIcon, LibraryBigIcon, MenuIcon, ShieldIcon } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import Logo from "@/components/logo.tsx";
import ThemeToggle from "@/components/theme-toggle.tsx";
import { SignInButton } from "@/components/ui/signin.tsx";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet.tsx";
import { site } from "@/lib/site.ts";

const NAV_LINK =
  "relative cursor-pointer rounded-full px-4 py-2 text-sm font-semibold tracking-wider text-foreground/75 uppercase transition-colors hover:text-foreground data-[status=active]:bg-secondary data-[status=active]:text-foreground";
const ICON_LINK =
  "inline-flex size-10 cursor-pointer items-center justify-center rounded-full transition-colors hover:bg-secondary";

function AdminLink() {
  if (useAuth().user?.role !== "admin") return null;
  return (
    <Link to="/admin" aria-label="Admin" className={ICON_LINK}>
      <ShieldIcon className="size-5" />
    </Link>
  );
}

export default function SiteHeader() {
  return (
    <header className="sticky top-0 z-50 px-3 pt-3 sm:px-5">
      <div className="mx-auto flex h-16 max-w-[1400px] items-center justify-between rounded-2xl border border-border/60 bg-background/80 px-3 shadow-sm backdrop-blur-md sm:px-5">
        <Logo />
        <nav className="hidden items-center gap-1 md:flex">
          {site.nav.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              activeOptions={{ exact: item.to === "/" }}
              className={NAV_LINK}
            >
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-0.5">
          <AdminLink />
          <Link to="/wishlist" aria-label="Saved books" className={`hidden sm:inline-flex ${ICON_LINK}`}>
            <BookmarkIcon className="size-5" />
          </Link>
          <Link to="/library" aria-label="My Library" className={ICON_LINK}>
            <LibraryBigIcon className="size-5" />
          </Link>
          <ThemeToggle />
          <SignInButton
            size="sm"
            variant="ghost"
            className="hidden rounded-full font-semibold sm:inline-flex"
          />
          <Sheet>
            <SheetTrigger
              aria-label="Open menu"
              className="inline-flex size-10 cursor-pointer items-center justify-center rounded-full bg-primary text-primary-foreground md:hidden"
            >
              <MenuIcon className="size-5" />
            </SheetTrigger>
            <SheetContent side="right" className="p-6">
              <SheetTitle className="font-display text-3xl uppercase">Menu</SheetTitle>
              <nav className="flex flex-col gap-1 pt-4">
                {site.nav.map((item) => (
                  <SheetClose
                    key={item.to}
                    render={
                      <Link
                        to={item.to}
                        activeOptions={{ exact: item.to === "/" }}
                        className="cursor-pointer rounded-xl px-4 py-3 font-display text-2xl uppercase data-[status=active]:bg-secondary"
                      />
                    }
                  >
                    {item.label}
                  </SheetClose>
                ))}
              </nav>
              <SignInButton className="mt-auto h-12 rounded-full font-bold uppercase" />
            </SheetContent>
          </Sheet>
        </div>
      </div>
    </header>
  );
}
