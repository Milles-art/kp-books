import { createFileRoute } from "@tanstack/react-router";
import { Authenticated, AuthLoading, useQuery } from "@/lib/local-client";
import { HeartIcon } from "lucide-react";
import { api } from "@/lib/api";
import BookCard from "@/components/book-card.tsx";
import ShelfEmpty from "@/components/shelf-empty.tsx";
import ShelfPageTitle from "@/components/shelf-page-title.tsx";
import { Skeleton } from "@/components/ui/skeleton.tsx";
import { useAuth } from "@/hooks/use-auth.ts";

export const Route = createFileRoute("/_site/wishlist")({
  head: () => ({ meta: [{ title: "Saved | KP Book" }, { name: "robots", content: "noindex" }] }),
  component: SavedPage,
});

const GRID = "grid grid-cols-2 gap-x-5 gap-y-10 pt-10 md:grid-cols-3 lg:grid-cols-4";

function SavedSkeleton() {
  return (
    <div className={GRID}>
      {Array.from({ length: 4 }).map((_, i) => (
        <Skeleton key={i} className="aspect-[2/3] rounded-2xl" />
      ))}
    </div>
  );
}

function SavedPage() {
  const { user } = useAuth();
  return (
    <section className="mx-auto max-w-[1400px] px-5 pt-12 sm:px-10">
      <ShelfPageTitle eyebrow="For later" title="Saved" />
      {!user ? (
        <ShelfEmpty
          icon={HeartIcon}
          title="Sign in to save books"
          text="Tap the heart on any book to keep it here for later."
          signIn
        />
      ) : (
        <>
          <AuthLoading><SavedSkeleton /></AuthLoading>
          <Authenticated><SavedGrid /></Authenticated>
        </>
      )}
    </section>
  );
}

function SavedGrid() {
  const books = useQuery(api.saved.mySaved, {});
  if (books === undefined) return <SavedSkeleton />;
  if (books.length === 0) {
    return (
      <ShelfEmpty icon={HeartIcon} title="Nothing saved yet" text="Tap the heart on any book to keep it here for later." />
    );
  }
  return (
    <div className={GRID}>
      {books.map((book) => (
        <BookCard key={book._id} book={book} />
      ))}
    </div>
  );
}
