import { Link } from "@tanstack/react-router";
import { cn } from "@/lib/utils.ts";

export default function Logo({ className }: { className?: string }) {
  return (
    <Link
      to="/"
      aria-label="KP Books home"
      className={cn("flex cursor-pointer items-center gap-2", className)}
    >
      <img src="/logo.png" alt="KP Books" className="h-11 w-auto" />
    </Link>
  );
}
