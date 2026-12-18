import { Link, createFileRoute } from "@tanstack/react-router";
import { localQuery } from "@/lib/local-client";
import { useSuspenseQuery } from "@tanstack/react-query";
import { MapPinIcon } from "lucide-react";
import { api } from "@/lib/api";

const authorsQuery = localQuery(api.authors.list, {});

export const Route = createFileRoute("/_site/authors/")({
  loader: ({ context }) => context.queryClient.ensureQueryData(authorsQuery),
  head: () => ({
    meta: [
      { title: "Authors | KP Book" },
      { name: "description", content: "Meet the writers and artists on the KP Book shelf." },
    ],
  }),
  component: AuthorsPage,
});

function AuthorsPage() {
  const { data: authors } = useSuspenseQuery(authorsQuery);
  return (
    <section className="mx-auto max-w-[1400px] px-5 pt-12 sm:px-10">
      <p className="text-xs font-bold tracking-[0.25em] text-primary uppercase">The people behind the pages</p>
      <h1 className="pt-2 font-display text-6xl leading-[0.9] uppercase sm:text-8xl">Authors</h1>
      <div className="grid gap-6 pt-10 sm:grid-cols-2 lg:grid-cols-3">
        {authors.map((author) => (
          <Link
            key={author._id}
            to="/authors/$slug"
            params={{ slug: author.slug }}
            className="group cursor-pointer overflow-hidden rounded-3xl border border-border/60 bg-card"
          >
            <div className="aspect-[4/3] overflow-hidden bg-muted">
              {author.portraitUrl && (
                <img
                  src={author.portraitUrl}
                  alt={author.name}
                  loading="lazy"
                  className="size-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                />
              )}
            </div>
            <div className="p-6">
              <p className="text-[11px] font-bold tracking-[0.2em] text-muted-foreground uppercase">{author.role}</p>
              <h2 className="pt-1 font-display text-3xl uppercase">{author.name}</h2>
              <div className="flex items-center justify-between pt-3 text-sm text-muted-foreground">
                <span className="inline-flex items-center gap-1"><MapPinIcon className="size-4" />{author.location}</span>
                <span className="font-semibold text-foreground">
                  {author.bookCount} {author.bookCount === 1 ? "book" : "books"}
                </span>
              </div>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}
