import { useState } from "react";
import { Link, createFileRoute, notFound, rootRouteId } from "@tanstack/react-router";
import { localQuery, useAuth } from "@/lib/local-client";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { ArrowLeftIcon, BookOpenIcon, CoinsIcon, LockIcon, ShieldCheckIcon } from "lucide-react";
import { api } from "@/lib/api";
import BookCard from "@/components/book-card.tsx";
import PayDialog from "@/components/pay-dialog.tsx";
import SaveButton from "@/components/save-button.tsx";
import SectionHeading from "@/components/section-heading.tsx";
import { Button } from "@/components/ui/button.tsx";
import { formatTsh } from "@/lib/format.ts";
import { localReadingPosition, readerScope } from "@/lib/reading-position";

const bookQuery = (slug: string) => localQuery(api.books.getBySlug, { slug });

export const Route = createFileRoute("/_site/books/$slug")({
  loader: async ({ context, params }) => {
    const book = await context.queryClient.ensureQueryData(bookQuery(params.slug));
    if (!book) throw notFound();
    return { title: book.title, description: book.blurb, cover: book.coverUrl };
  },
  head: ({ loaderData }) => ({
    meta: [
      { title: loaderData ? `${loaderData.title} | KP Book` : "Book not found" },
      { name: "description", content: loaderData?.description ?? "" },
      { property: "og:title", content: loaderData?.title ?? "" },
      ...(loaderData?.cover ? [{ property: "og:image", content: loaderData.cover }] : []),
    ],
  }),
  component: BookPage,
});

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-border/60 py-3 text-sm last:border-0">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-right font-semibold">{value}</span>
    </div>
  );
}

function BookPage() {
  const { slug } = Route.useParams();
  const { data: book } = useSuspenseQuery(bookQuery(slug));
  const [payOpen, setPayOpen] = useState(false);
  const { user, loading } = useAuth();
  const { data: readerBook } = useQuery({ ...localQuery(api.reader.getBook, { slug }), enabled: user?.role === "reader" });
  const continuing = !loading && (Boolean(localReadingPosition(readerScope(user), slug)) || Boolean(readerBook?.lastPage));
  if (!book) throw notFound({ routeId: rootRouteId });

  return (
    <div className="mx-auto max-w-[1400px] px-5 pt-8 sm:px-10">
      <Link to="/books" className="inline-flex cursor-pointer items-center gap-2 text-sm font-semibold text-muted-foreground hover:text-foreground">
        <ArrowLeftIcon className="size-4" /> All books
      </Link>
      <div className="grid gap-10 pt-8 lg:grid-cols-[minmax(0,420px)_1fr] lg:gap-16">
        <div className="mx-auto w-full max-w-[420px]">
          <div className="relative overflow-hidden rounded-2xl shadow-[0_40px_60px_-30px_rgba(0,0,0,0.6)] ring-1 ring-border/60">
            {book.coverUrl ? (
              <img src={book.coverUrl} alt={`${book.title} cover`} className="aspect-[2/3] w-full object-cover" />
            ) : (
              <div className="grid aspect-[2/3] place-items-center bg-[#0a3d27] font-display text-4xl text-white uppercase">{book.title}</div>
            )}
            <div className="absolute inset-y-0 left-0 w-4 bg-gradient-to-r from-black/30 to-transparent" />
          </div>
        </div>
        <div className="min-w-0">
          <p className="text-[11px] font-bold tracking-[0.25em] text-muted-foreground uppercase">
            {book.genre} · {book.language} · {book.publishedYear}
          </p>
          <h1 className="pt-3 font-display text-6xl leading-[0.9] text-balance uppercase sm:text-7xl">{book.title}</h1>
          {book.subtitle && <p className="pt-2 font-serif text-xl text-muted-foreground italic">{book.subtitle}</p>}
          {book.author && (
            <Link to="/authors/$slug" params={{ slug: book.author.slug }} className="mt-5 inline-block cursor-pointer">
              <span className="font-bold underline-offset-4 hover:underline">{book.author.name}</span>
              <span className="block text-sm text-muted-foreground">{book.author.role}</span>
            </Link>
          )}
          <p className="max-w-2xl pt-6 font-serif text-lg leading-8">{book.description}</p>

          <div className="mt-8 grid gap-5 xl:grid-cols-[1.2fr_1fr]">
            <div className="rounded-3xl bg-primary p-6 text-primary-foreground sm:p-8">
              <p className="flex items-center gap-2 text-xs font-bold tracking-[0.2em] uppercase opacity-85">
                <CoinsIcon className="size-4" /> Pay any amount
              </p>
              <p className="pt-2 font-display text-5xl uppercase">{formatTsh(book.minPaymentTzs)} and up</p>
              <p className="pt-3 text-sm leading-6 opacity-90">
                The first {book.samplePages} pages are free. Your payment decides how many more open, in order.{" "}
                {formatTsh(book.priceTzs)} opens the whole book.
              </p>
              <div className="flex flex-wrap gap-3 pt-6">
                <Button
                  size="xl"
                  className="rounded-full bg-white font-bold tracking-wider text-[#0a3d27] uppercase hover:bg-white/90"
                  nativeButton={false}
                  render={<Link to="/read/$slug" params={{ slug: book.slug }} />}
                >
                  <BookOpenIcon /> {continuing ? "Continue reading" : "Read free sample"}
                </Button>
                <Button
                  size="xl"
                  className="rounded-full bg-black/20 font-bold tracking-wider text-white uppercase hover:bg-black/30"
                  onClick={() => setPayOpen(true)}
                >
                  <LockIcon /> Pay to open pages
                </Button>
                <SaveButton bookId={book._id} withLabel className="bg-white/10 text-white hover:bg-white/20" />
              </div>
              <PayDialog bookId={book._id} bookTitle={book.title} open={payOpen} onOpenChange={setPayOpen} />
            </div>
            <div className="rounded-3xl border border-border/60 bg-card p-6">
              <Fact label="Full book" value={`${formatTsh(book.priceTzs)} · ${book.pageCount} pages`} />
              <Fact label="Free sample" value={`First ${book.samplePages} pages`} />
              <Fact label="Minimum payment" value={formatTsh(book.minPaymentTzs)} />
              <Fact label="Pages open in" value={`Blocks of ${book.blockSize} pages`} />
              <p className="flex items-center gap-2 pt-4 text-xs font-semibold text-[#0a3d27] dark:text-[#7fd1a6]">
                <ShieldCheckIcon className="size-4" /> Read online only · no download, no delivery
              </p>
            </div>
          </div>
        </div>
      </div>

      {book.moreByAuthor.length > 0 && book.author && (
        <section className="pt-24">
          <SectionHeading eyebrow="Same author" title={`More from ${book.author.name}`} />
          <div className="grid grid-cols-2 gap-x-5 gap-y-10 pt-10 md:grid-cols-3 lg:grid-cols-4">
            {book.moreByAuthor.map((b) => (
              <BookCard key={b._id} book={b} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
