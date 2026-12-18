import { Link, createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@/lib/local-client";
import { BookIcon, FileWarningIcon, PlusIcon } from "lucide-react";
import { api } from "@/lib/api";
import PageHeader from "@/components/page-header.tsx";
import { Badge } from "@/components/ui/badge.tsx";
import { Button } from "@/components/ui/button.tsx";
import { Empty, EmptyContent, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty.tsx";
import { Skeleton } from "@/components/ui/skeleton.tsx";
import { formatTsh } from "@/lib/format.ts";

export const Route = createFileRoute("/admin/books/")({
  component: AdminBooks,
});

function AdminBooks() {
  const books = useQuery(api.admin.books.list, {});
  const newButton = (
    <Button variant="pill" size="lg" className="px-4" nativeButton={false} render={<Link to="/admin/books/new" />}>
      <PlusIcon /> New book
    </Button>
  );
  return (
    <div className="space-y-6">
      <PageHeader title={<span className="font-display text-4xl uppercase">Books</span>} actions={newButton} />
      {books === undefined ? (
        <div className="space-y-3">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-24 rounded-2xl" />)}</div>
      ) : books.length === 0 ? (
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon"><BookIcon /></EmptyMedia>
            <EmptyTitle>No books yet</EmptyTitle>
          </EmptyHeader>
          <EmptyContent>{newButton}</EmptyContent>
        </Empty>
      ) : (
        <div className="space-y-3">
          {books.map((b) => (
            <Link
              key={b._id}
              to="/admin/books/$id"
              params={{ id: b._id }}
              className="flex cursor-pointer items-center gap-4 rounded-2xl border border-border/60 bg-card p-3 transition-colors hover:bg-secondary"
            >
              <div className="h-20 w-14 shrink-0 overflow-hidden rounded-lg bg-muted">
                {b.coverUrl && <img src={b.coverUrl} alt="" className="size-full object-cover" />}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate font-display text-xl uppercase">{b.title}</p>
                <p className="truncate text-sm text-muted-foreground">{b.authorName} · {formatTsh(b.priceTzs)}</p>
                <div className="flex flex-wrap gap-2 pt-1.5">
                  <Badge variant={b.status === "published" ? "default" : "secondary"}>{b.status === "published" ? "Published" : "Draft"}</Badge>
                  {b.pagesUploaded > 0 ? (
                    <Badge variant="secondary">{b.pagesUploaded} pages uploaded</Badge>
                  ) : (
                    <Badge variant="outline" className="gap-1"><FileWarningIcon className="size-3" /> No PDF yet</Badge>
                  )}
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
