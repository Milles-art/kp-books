import { Link } from "@tanstack/react-router";
import { cn } from "@/lib/utils.ts";

export default function Logo({ className }: { className?: string }) {
  return (
    <Link
      to="/"
      aria-label="KP Book home"
      className={cn("flex cursor-pointer items-center gap-2", className)}
    >
      <span className="inline-flex h-9 items-center rounded-xl bg-[#0a3d27] px-2.5 font-display text-xl leading-none tracking-wide text-white shadow-sm">
        KP
      </span>
      <span className="font-display text-xl leading-none tracking-wide uppercase">
        Book
      </span>
    </Link>
  );
}
