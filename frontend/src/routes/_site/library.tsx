import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Authenticated, AuthLoading, useQuery } from "@/lib/local-client";
import { LibraryBigIcon } from "lucide-react";
import { api } from "@/lib/api";
import type { Id } from "@/lib/models";
import PayDialog from "@/components/pay-dialog.tsx";
import ShelfEmpty from "@/components/shelf-empty.tsx";
import ShelfPageTitle from "@/components/shelf-page-title.tsx";
import { Skeleton } from "@/components/ui/skeleton.tsx";
import { useAuth } from "@/hooks/use-auth.ts";
import LibraryRow from "./-components/library-row.tsx";

export const Route = createFileRoute("/_site/library")({
  head: () => ({ meta: [{ title: "My Library | KP Book" }, { name: "robots", content: "noindex" }] }),
  component: LibraryPage,
});

function LibrarySkeleton() {
  return (
    <div className="space-y-4 pt-10">
      {Array.from({ length: 3 }).map((_, i) => (
        <Skeleton key={i} className="h-44 rounded-3xl sm:h-52" />
      ))}
    </div>
  );
}

function LibraryPage() {
  const { user } = useAuth();
  return (
    <section className="mx-auto max-w-[1100px] px-5 pt-12 sm:px-10">
      <ShelfPageTitle eyebrow="Your shelf" title="My Library" />
      {!user ? (
        <ShelfEmpty
          icon={LibraryBigIcon}
          title="Sign in to see your books"
          text="Books you pay for and start reading are kept here, with where you stopped."
          signIn
        />
      ) : (
        <>
          <AuthLoading><LibrarySkeleton /></AuthLoading>
          <Authenticated><LibraryList /></Authenticated>
        </>
      )}
    </section>
  );
}

function LibraryList() {
  const items = useQuery(api.library.myLibrary, {});
  const [paying, setPaying] = useState<{ id: Id<"books">; title: string } | null>(null);
  if (items === undefined) return <LibrarySkeleton />;
  if (items.length === 0) {
    return (
      <ShelfEmpty
        icon={LibraryBigIcon}
        title="Your library is empty"
        text="Open a free sample or pay for pages, and the book will appear here."
      />
    );
  }
  return (
    <div className="space-y-4 pt-10">
      {items.map((item) => (
        <LibraryRow key={item.bookId} item={item} onPay={() => setPaying({ id: item.bookId, title: item.title })} />
      ))}
      {paying && (
        <PayDialog
          bookId={paying.id}
          bookTitle={paying.title}
          open
          onOpenChange={(open) => {
            if (!open) setPaying(null);
          }}
        />
      )}
    </div>
  );
}
