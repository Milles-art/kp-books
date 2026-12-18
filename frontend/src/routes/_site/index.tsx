import { Link, createFileRoute } from "@tanstack/react-router";
import { localQuery } from "@/lib/local-client";
import { useSuspenseQuery } from "@tanstack/react-query";
import { ArrowRightIcon } from "lucide-react";
import { api } from "@/lib/api";
import BookCard from "@/components/book-card.tsx";
import SectionHeading from "@/components/section-heading.tsx";
import { Button } from "@/components/ui/button.tsx";
import Hero from "./-components/hero.tsx";
import { HowItWorks, Marquee } from "./-components/home-sections.tsx";

const shelfQuery = localQuery(api.books.listPublished, {});

export const Route = createFileRoute("/_site/")({
  loader: ({ context }) => context.queryClient.ensureQueryData(shelfQuery),
  head: () => ({
    meta: [{ title: "KP Book | Read the culture. Live the story." }],
  }),
  component: HomePage,
});

function HomePage() {
  const { data: books } = useSuspenseQuery(shelfQuery);
  const featured = books.filter((b) => b.featured);
  const fresh = [...books.filter((b) => b.isNew), ...books.filter((b) => !b.isNew)].slice(0, 4);
  return (
    <>
      <Hero books={featured.length >= 3 ? featured : books} />
      <Marquee />
      <section className="mx-auto max-w-[1400px] px-5 pt-20 sm:px-10">
        <SectionHeading
          eyebrow="Section 02 / New on the shelf"
          title="Fresh pages"
          action={
            <Button variant="forest" size="lg" className="px-4 text-xs" nativeButton={false} render={<Link to="/books" />}>
              All books <ArrowRightIcon />
            </Button>
          }
        />
        <div className="grid grid-cols-2 gap-x-5 gap-y-10 pt-10 md:grid-cols-3 lg:grid-cols-4">
          {fresh.map((book) => (
            <BookCard key={book._id} book={book} />
          ))}
        </div>
      </section>
      <HowItWorks />
    </>
  );
}
