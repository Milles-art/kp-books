import type { ReactNode } from "react";
import { cn } from "@/lib/utils.ts";

export default function SectionHeading({
  eyebrow,
  title,
  action,
  className,
}: {
  eyebrow: string;
  title: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between", className)}>
      <div>
        <p className="text-xs font-bold tracking-[0.25em] text-primary uppercase">{eyebrow}</p>
        <h2 className="pt-2 font-display text-5xl leading-[0.9] text-balance uppercase sm:text-6xl">
          {title}
        </h2>
      </div>
      {action}
    </div>
  );
}
