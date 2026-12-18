import { Link } from "@tanstack/react-router";
import type { FunctionReturnType } from "@/lib/local-client";
import { BookOpenIcon, PlayIcon } from "lucide-react";
import type { api } from "@/lib/api";
import { Button } from "@/components/ui/button.tsx";
import { Progress } from "@/components/ui/progress.tsx";
import { formatTsh } from "@/lib/format.ts";

export type LibraryItem = FunctionReturnType<typeof api.library.myLibrary>[number];

export default function LibraryRow({ item, onPay }: { item: LibraryItem; onPay: () => void }) {
  const fullyOpen = item.readablePages >= item.totalPages;
  const progress = item.lastPage ? Math.round((item.lastPage / Math.max(1, item.totalPages)) * 100) : 0;

  return (
    <article className="flex gap-4 rounded-3xl border border-border/60 bg-card p-3 sm:gap-6 sm:p-4">
      <Link
        to={item.isForSale ? "/books/$slug" : "/read/$slug"}
        params={{ slug: item.slug }}
        className="relative w-24 shrink-0 cursor-pointer overflow-hidden rounded-xl bg-muted shadow-md sm:w-32"
      >
        {item.coverUrl ? (
          <img src={item.coverUrl} alt={`${item.title} cover`} className="aspect-[2/3] w-full object-cover" />
        ) : (
          <div className="grid aspect-[2/3] place-items-center bg-[#0a3d27] p-2 text-center font-display text-white uppercase">{item.title}</div>
        )}
      </Link>
      <div className="flex min-w-0 flex-1 flex-col gap-2 py-1">
        <div className="min-w-0">
          <h2 className="truncate font-display text-2xl leading-tight uppercase sm:text-3xl">{item.title}</h2>
          {item.authorName && <p className="truncate text-sm text-muted-foreground">{item.authorName}</p>}
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs font-semibold text-muted-foreground">
          <span>{fullyOpen ? "Whole book open" : `Pages 1 to ${item.readablePages} of ${item.totalPages} open`}</span>
          <span>{item.cashPaidTzs > 0 ? `Paid ${formatTsh(item.cashPaidTzs)}` : item.grantedTzs > 0 ? "Access granted" : "Free sample"}</span>
          {item.grantedTzs > 0 && <span>Granted {formatTsh(item.grantedTzs)}</span>}
        </div>
        {item.pagesReady && (
          <div className="flex items-center gap-3 pt-1">
            <Progress value={progress} className="flex-1" />
            <span className="shrink-0 text-xs font-semibold tabular-nums">
              {item.lastPage ? `Page ${item.lastPage}` : "Not started"}
            </span>
          </div>
        )}
        <div className="mt-auto flex flex-wrap gap-2 pt-2">
          {item.pagesReady ? (
            <Button
              variant="pill"
              size="lg"
              className="px-5"
              nativeButton={false}
              render={<Link to="/read/$slug" params={{ slug: item.slug }} />}
            >
              <PlayIcon /> {item.lastPage ? "Continue reading" : "Start reading"}
            </Button>
          ) : (
            <span className="inline-flex items-center gap-2 rounded-full bg-secondary px-4 py-2 text-xs font-semibold">
              <BookOpenIcon className="size-4" /> Pages coming soon
            </span>
          )}
          {!fullyOpen && item.isForSale && (
            <Button variant="ghost" size="lg" className="rounded-full px-4 font-bold tracking-wider uppercase" onClick={onPay}>
              Open more pages
            </Button>
          )}
        </div>
      </div>
    </article>
  );
}
