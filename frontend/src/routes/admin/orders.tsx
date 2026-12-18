import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQuery } from "@/lib/local-client";
import { format } from "date-fns";
import { CheckIcon, ReceiptIcon, XIcon } from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";
import { api } from "@/lib/api";
import type { AdminOrder, Id } from "@/lib/models";
import PageHeader from "@/components/page-header.tsx";
import { Badge } from "@/components/ui/badge.tsx";
import { Button } from "@/components/ui/button.tsx";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty.tsx";
import { Skeleton } from "@/components/ui/skeleton.tsx";
import { errorMessage } from "@/lib/errors.ts";
import { formatTsh } from "@/lib/format.ts";
import { cn } from "@/lib/utils.ts";
import DemoOrderForm from "./-components/demo-order-form";
import GrantAccessForm from "./-components/grant-access-form.tsx";
import OrderActionDialog, { type OrderAction } from "./-components/order-action-dialog.tsx";

const STATUSES = ["pending", "paid", "failed", "refunded"] as const;
const PAGE_SIZE = 25;
type Status = (typeof STATUSES)[number];

export const Route = createFileRoute("/admin/orders")({
  validateSearch: z.object({
    status: z.enum([...STATUSES, "all"]).optional().catch(undefined),
  }),
  component: AdminOrders,
});

const FILTERS: Array<{ label: string; value: Status | "all" }> = [
  { label: "Pending", value: "pending" },
  { label: "Paid", value: "paid" },
  { label: "Failed", value: "failed" },
  { label: "Refunded", value: "refunded" },
  { label: "All", value: "all" },
];

const STATUS_BADGE: Record<Status, { label: string; className: string }> = {
  pending: { label: "Pending", className: "bg-accent text-accent-foreground" },
  paid: { label: "Paid", className: "bg-[#0a3d27] text-white" },
  failed: { label: "Failed", className: "bg-destructive/15 text-destructive" },
  refunded: { label: "Refunded", className: "bg-secondary text-foreground" },
};

function AdminOrders() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  // Pending is what needs attention, so it is the default view.
  const filter = search.status ?? "pending";
  const status = filter === "all" ? undefined : filter;
  const [offset, setOffset] = useState(0);
  const page = useQuery(api.admin.orders.list, { status, limit: PAGE_SIZE, offset });
  const results = page?.items ?? [];
  const setDemoStatus = useMutation(api.admin.orders.setDemoStatus);
  const [selected, setSelected] = useState<{ order: AdminOrder; action: OrderAction } | null>(null);

  async function updateDemo(orderId: Id<"orders">, status: "paid" | "refunded") {
    try {
      await setDemoStatus({ orderId, status });
      toast.success("Demo order updated");
    } catch (error) {
      toast.error(errorMessage(error, "Could not update demo order"));
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={<span className="font-display text-4xl uppercase">Orders</span>}
        description="Review reader orders and confirm payments received outside KP Book."
      />
      <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
        <div className="min-w-0 space-y-4">
          <div className="flex flex-wrap gap-2">
            {FILTERS.map((f) => (
              <button
                key={f.label}
                type="button"
                onClick={() => { setOffset(0); void navigate({ search: { status: f.value }, replace: true }); }}
                className={cn(
                  "cursor-pointer rounded-full bg-secondary px-4 py-1.5 text-xs font-bold tracking-wider uppercase",
                  filter === f.value && "bg-primary text-primary-foreground",
                )}
              >
                {f.label}
              </button>
            ))}
          </div>

          {!page ? (
            <div className="space-y-3">
              {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-20 rounded-2xl" />)}
            </div>
          ) : results.length === 0 ? (
            <Empty className="rounded-3xl border border-dashed border-border">
              <EmptyHeader>
                <EmptyMedia variant="icon"><ReceiptIcon /></EmptyMedia>
                <EmptyTitle>No {status ?? ""} orders</EmptyTitle>
                <EmptyDescription>Orders appear here when readers choose an amount to pay.</EmptyDescription>
              </EmptyHeader>
              {offset > 0 && <Button variant="secondary" onClick={() => setOffset((previous) => Math.max(0, previous - PAGE_SIZE))}>Previous</Button>}
            </Empty>
          ) : (
            <div className="space-y-3">
              {results.map((o) => (
                <div key={o._id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-border/60 bg-card p-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-display text-2xl">{formatTsh(o.amountTzs)}</span>
                      <Badge className={STATUS_BADGE[o.status].className}>
                        {o.source === "admin_grant" && o.status === "paid" ? "Access granted" : STATUS_BADGE[o.status].label}
                      </Badge>
                      {o.source === "admin_grant" && <Badge variant="secondary">Gift credit</Badge>}
                      {o.source === "demo" && <Badge variant="secondary">Demo</Badge>}
                    </div>
                    <p className="truncate pt-1 text-sm">
                      <span className="font-semibold">{o.bookTitle}</span>
                      <span className="text-muted-foreground"> · {o.readerName || o.readerEmail || "Reader"}</span>
                    </p>
                    <p className="pt-0.5 text-xs text-muted-foreground">
                      <span className="font-mono">{o.reference}</span> · {format(new Date(o.createdAt), "d MMM yyyy, HH:mm")}
                      {o.readerEmail && o.readerName && <> · {o.readerEmail}</>}
                    </p>
                    {(o.paymentReference || o.refundReference || o.confirmedBy || o.refundedBy || o.saleTerms) && (
                      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs text-muted-foreground">
                        {o.saleTerms && (
                          <>
                            <dt>{o.saleTermsBackfilled ? "Recorded terms" : "Order terms"}</dt>
                            <dd>{formatTsh(o.saleTerms.priceTzs)} · {o.saleTerms.pageCount} pages</dd>
                          </>
                        )}
                        {o.confirmedBy && (
                          <>
                            <dt>Confirmed by</dt>
                            <dd className="break-words">{o.confirmedBy.name}</dd>
                          </>
                        )}
                        {o.paymentReference && (
                          <>
                            <dt>Verified payment</dt>
                            <dd className="break-all font-mono">{o.paymentReference}{o.receivedTzs != null && <> · {formatTsh(o.receivedTzs)}</>}</dd>
                          </>
                        )}
                        {o.refundReference && (
                          <>
                            <dt>Refund</dt>
                            <dd className="break-all font-mono">{o.refundReference}{o.refundedTzs != null && <> · {formatTsh(o.refundedTzs)}</>}</dd>
                          </>
                        )}
                        {o.refundReason && (
                          <>
                            <dt>Reason</dt>
                            <dd className="break-words">{o.refundReason}</dd>
                          </>
                        )}
                        {o.refundedBy && (
                          <>
                            <dt>Refunded by</dt>
                            <dd className="break-words">{o.refundedBy.name}</dd>
                          </>
                        )}
                      </dl>
                    )}
                  </div>
                  {o.source === "demo" && (
                    <Button variant="secondary" size="sm" onClick={() => updateDemo(o._id, o.status === "paid" ? "refunded" : "paid")}>
                      {o.status === "paid" ? "Mark refunded" : "Mark paid"}
                    </Button>
                  )}
                  {o.status === "pending" && o.source === "reader" && (
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" variant="ghost" className="rounded-full" onClick={() => setSelected({ order: o, action: "failed" })}>
                        <XIcon /> Failed
                      </Button>
                      <Button size="sm" variant="secondary" className="rounded-full"
                        onClick={() => setSelected({ order: o, action: "refund" })}>
                        Record refund
                      </Button>
                      <Button size="sm" variant="forest" className="rounded-full" onClick={() => setSelected({ order: o, action: "paid" })}>
                        <CheckIcon /> Confirm payment
                      </Button>
                    </div>
                  )}
                  {(o.status === "paid" || o.status === "failed") && o.source === "reader" && (
                    <Button size="sm" variant="secondary" className="rounded-full"
                      onClick={() => setSelected({ order: o, action: "refund" })}>
                      Record refund
                    </Button>
                  )}
                </div>
              ))}
              {(page?.hasMore || offset > 0) && (
                <div className="flex items-center justify-between gap-2">
                  <Button variant="secondary" disabled={offset === 0} onClick={() => setOffset((previous) => Math.max(0, previous - PAGE_SIZE))}>Previous</Button>
                  <span className="text-xs text-muted-foreground">{offset + 1}–{offset + results.length}</span>
                  <Button variant="secondary" disabled={!page?.hasMore} onClick={() => setOffset((previous) => previous + PAGE_SIZE)}>Next</Button>
                </div>
              )}
            </div>
          )}
        </div>
        <div className="space-y-4">
          <GrantAccessForm />
          <DemoOrderForm onCreated={() => {
            setOffset(0);
            void navigate({ search: { status: "paid" }, replace: true });
          }} />
        </div>
      </div>
      {selected && (
        <OrderActionDialog key={`${selected.order._id}-${selected.action}`} order={selected.order}
          action={selected.action} onClose={() => setSelected(null)} />
      )}
    </div>
  );
}
