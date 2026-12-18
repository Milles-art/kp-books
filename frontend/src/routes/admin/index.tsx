import { Link, createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@/lib/local-client";
import { PlusIcon } from "lucide-react";
import { api } from "@/lib/api";
import PageHeader from "@/components/page-header.tsx";
import { Button } from "@/components/ui/button.tsx";
import { Skeleton } from "@/components/ui/skeleton.tsx";

export const Route = createFileRoute("/admin/")({
  component: Overview,
});

function Overview() {
  const stats = useQuery(api.admin.access.overview, {});
  const cards = stats
    ? [
        { label: "Books", value: stats.books },
        { label: "Published", value: stats.published },
        { label: "With PDF pages", value: stats.withPages },
        { label: "Authors", value: stats.authors },
        { label: "Readers", value: stats.readers },
        { label: "Pending orders", value: stats.pendingOrders },
      ]
    : [];
  return (
    <div className="space-y-8">
      <PageHeader
        title={<span className="font-display text-4xl uppercase">Overview</span>}
        description="Your shelf at a glance."
        actions={
          <Button variant="pill" size="lg" className="px-4" nativeButton={false} render={<Link to="/admin/books/new" />}>
            <PlusIcon /> New book
          </Button>
        }
      />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
        {stats === undefined
          ? Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-28 rounded-2xl" />)
          : cards.map((c) => (
              <div key={c.label} className="rounded-2xl border border-border/60 bg-card p-5">
                <p className="text-xs font-bold tracking-widest text-muted-foreground uppercase">{c.label}</p>
                <p className="pt-2 font-display text-5xl">{c.value}</p>
              </div>
            ))}
      </div>
      {stats && stats.withPages < stats.books && (
        <div className="rounded-2xl bg-accent p-5 text-sm text-accent-foreground">
          {stats.books - stats.withPages} book(s) still need their full PDF pages.
          Open a book in <Link to="/admin/books" className="cursor-pointer font-bold underline">Books</Link> and upload its PDF.
        </div>
      )}
      {stats && (
        <section className="rounded-2xl border border-border bg-card p-5">
          <h2 className="font-display text-2xl uppercase">Recent activity</h2>
          <ul className="mt-3 divide-y divide-border">
            {stats.activity.map((event) => (
              <li key={event.id} className="flex flex-wrap justify-between gap-2 py-2 text-sm">
                <span>{event.detail}</span>
                <span className="text-muted-foreground">{event.by} · {new Date(event.at).toLocaleString()}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
