import { Link, createFileRoute, notFound, rootRouteId } from "@tanstack/react-router";
import { localQuery } from "@/lib/local-client";
import { useSuspenseQuery } from "@tanstack/react-query";
import { ArrowLeftIcon, MapPinIcon } from "lucide-react";
import { api } from "@/lib/api";
import BookCard from "@/components/book-card.tsx";
import SectionHeading from "@/components/section-heading.tsx";

const authorQuery = (slug: string) => localQuery(api.authors.getBySlug, { slug });

export const Route = createFileRoute("/_site/authors/$slug")({
  loader: async ({ context, params }) => {
    const author = await context.queryClient.ensureQueryData(authorQuery(params.slug));
    if (!author) throw notFound();
    return { name: author.name, role: author.role };
  },
  head: ({ loaderData }) => ({
    meta: [
      { title: loaderData ? `${loaderData.name} | KP Book` : "Author not found" },
      { name: "description", content: loaderData ? `${loaderData.name}, ${loaderData.role}. Read their books on KP Book.` : "" },
    ],
  }),
  component: AuthorPage,
});

function AuthorPage() {
  const { slug } = Route.useParams();
  const { data: author } = useSuspenseQuery(authorQuery(slug));
  if (!author) throw notFound({ routeId: rootRouteId });
  return (
    <div className="mx-auto max-w-[1400px] px-5 pt-8 sm:px-10">
      <Link to="/authors" className="inline-flex cursor-pointer items-center gap-2 text-sm font-semibold text-muted-foreground hover:text-foreground">
        <ArrowLeftIcon className="size-4" /> All authors
      </Link>
      <div className="grid gap-10 pt-8 md:grid-cols-[320px_1fr] lg:gap-16">
        <div className="overflow-hidden rounded-3xl bg-muted ring-1 ring-border/60">
          {author.portraitUrl && <img src={author.portraitUrl} alt={author.name} className="aspect-[4/5] w-full object-cover" />}
        </div>
        <div>
          <p className="text-[11px] font-bold tracking-[0.25em] text-primary uppercase">{author.role}</p>
          <h1 className="pt-2 font-display text-6xl leading-[0.9] uppercase sm:text-8xl">{author.name}</h1>
          <p className="inline-flex items-center gap-1 pt-4 text-sm text-muted-foreground">
            <MapPinIcon className="size-4" /> {author.location}
          </p>
          <div className="max-w-2xl space-y-4 pt-6 font-serif text-lg leading-8">
            {author.bio.map((p, i) => <p key={i}>{p}</p>)}
          </div>
        </div>
      </div>
      {author.books.length > 0 && (
        <section className="pt-20">
          <SectionHeading eyebrow="On the shelf" title={`Books by ${author.name}`} />
          <div className="grid grid-cols-2 gap-x-5 gap-y-10 pt-10 md:grid-cols-3 lg:grid-cols-4">
            {author.books.map((b) => <BookCard key={b._id} book={b} />)}
          </div>
        </section>
      )}
    </div>
  );
}
