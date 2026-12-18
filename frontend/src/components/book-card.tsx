import { Link } from "@tanstack/react-router";
import { BookOpenIcon } from "lucide-react";
import type { FunctionReturnType } from "@/lib/local-client";
import type { api } from "@/lib/api";
import { formatTsh } from "@/lib/format.ts";
import SaveButton from "./save-button.tsx";

export type PublicBook = FunctionReturnType<typeof api.books.listPublished>[number];

export default function BookCard({ book }: { book: PublicBook }) {
  return (
    <Link
      to="/books/$slug"
      params={{ slug: book.slug }}
      className="group flex cursor-pointer flex-col"
    >
      <div className="relative aspect-[2/3] overflow-hidden rounded-2xl bg-muted shadow-[0_20px_40px_-24px_rgba(0,0,0,0.5)] ring-1 ring-border/60">
        {book.coverUrl ? (
          <img
            src={book.coverUrl}
            alt={`${book.title} cover`}
            loading="lazy"
            className="size-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
          />
        ) : (
          <div className="grid size-full place-items-center bg-[#0a3d27] p-4 text-center font-display text-2xl text-white uppercase">
            {book.title}
          </div>
        )}
        <div className="absolute inset-y-0 left-0 w-3 bg-gradient-to-r from-black/25 to-transparent" />
        {book.isNew && (
          <span className="absolute top-3 left-4 rounded-full bg-primary px-3 py-1 text-[10px] font-bold tracking-widest text-primary-foreground uppercase">
            New
          </span>
        )}
        <SaveButton
          bookId={book._id}
          className="absolute top-2.5 right-2.5 bg-background/85 text-foreground shadow-sm backdrop-blur hover:bg-background"
        />
      </div>
      <div className="flex flex-1 flex-col gap-1 pt-4">
        <p className="text-[11px] font-bold tracking-[0.2em] text-muted-foreground uppercase">
          {book.genre} · {book.language}
        </p>
        <h3 className="font-display text-2xl leading-tight uppercase">{book.title}</h3>
        <p className="text-sm text-muted-foreground">{book.author?.name}</p>
        <p className="line-clamp-2 pt-1 text-sm leading-6">{book.blurb}</p>
        <div className="mt-auto flex items-center justify-between gap-2 pt-3">
          <span className="font-bold">{formatTsh(book.priceTzs)}</span>
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#0a3d27] dark:text-[#7fd1a6]">
            <BookOpenIcon className="size-3.5" />
            From {formatTsh(book.minPaymentTzs)}
          </span>
        </div>
      </div>
    </Link>
  );
}
