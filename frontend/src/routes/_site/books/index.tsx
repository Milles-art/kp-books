import { createFileRoute } from "@tanstack/react-router";
import { localQuery } from "@/lib/local-client";
import { useSuspenseQuery } from "@tanstack/react-query";
import { BookXIcon, SearchIcon } from "lucide-react";
import { z } from "zod";
import { api } from "@/lib/api";
import BookCard from "@/components/book-card.tsx";
import { Input } from "@/components/ui/input.tsx";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty.tsx";
import { cn } from "@/lib/utils.ts";

const shelfQuery = localQuery(api.books.listPublished, {});

export const Route = createFileRoute("/_site/books/")({
  validateSearch: z.object({
    q: z.string().optional().catch(undefined),
    genre: z.string().optional().catch(undefined),
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(shelfQuery),
  head: () => ({
    meta: [
      { title: "All books | KP Book" },
      { name: "description", content: "Browse every book on the KP Book shelf. Free samples, pay any amount from TSh 1,000." },
    ],
  }),
  component: BooksPage,
});

function BooksPage() {
  const { data: books } = useSuspenseQuery(shelfQuery);
  const { q = "", genre } = Route.useSearch();
  const navigate = Route.useNavigate();
  const genres = Array.from(new Set(books.map((b) => b.genre))).sort();
  const term = q.trim().toLowerCase();
  const visible = books.filter(
    (b) =>
      (!genre || b.genre === genre) &&
      (!term ||
        b.title.toLowerCase().includes(term) ||
        (b.author?.name.toLowerCase().includes(term) ?? false)),
  );

  const chip = (active: boolean) =>
    cn(
      "cursor-pointer rounded-full px-4 py-2 text-xs font-bold tracking-wider uppercase transition-colors",
      active ? "bg-primary text-primary-foreground" : "bg-secondary text-secondary-foreground hover:bg-accent",
    );

  return (
    <section className="mx-auto max-w-[1400px] px-5 pt-12 sm:px-10">
      <p className="text-xs font-bold tracking-[0.25em] text-primary uppercase">The shelf</p>
      <h1 className="pt-2 font-display text-6xl leading-[0.9] uppercase sm:text-8xl">All books</h1>
      <div className="flex flex-col gap-4 pt-8 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap gap-2">
          <button type="button" className={chip(!genre)} onClick={() => navigate({ search: { q: q || undefined } })}>
            All
          </button>
          {genres.map((g) => (
            <button
              key={g}
              type="button"
              className={chip(genre === g)}
              onClick={() => navigate({ search: { q: q || undefined, genre: g } })}
            >
              {g}
            </button>
          ))}
        </div>
        <div className="relative w-full lg:w-80">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => navigate({ search: { q: e.target.value || undefined, genre }, replace: true })}
            placeholder="Search title or author"
            className="h-11 rounded-full pl-10"
          />
        </div>
      </div>
      {visible.length === 0 ? (
        <Empty className="pt-16">
          <EmptyHeader>
            <EmptyMedia variant="icon"><BookXIcon /></EmptyMedia>
            <EmptyTitle>No books match</EmptyTitle>
            <EmptyDescription>Try another search or genre.</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <div className="grid grid-cols-2 gap-x-5 gap-y-10 pt-10 md:grid-cols-3 lg:grid-cols-4">
          {visible.map((book) => (
            <BookCard key={book._id} book={book} />
          ))}
        </div>
      )}
    </section>
  );
}
