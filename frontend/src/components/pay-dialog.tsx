import { useEffect, useState } from "react";
import { post, useMutation, useQuery } from "@/lib/local-client";
import { ClockIcon, CoinsIcon, LockOpenIcon } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import type { Id, Order } from "@/lib/models";
import { amountToReach, pagesOpenedByPayment } from "../../../backend/pricing.mjs";
import type { BookPricing } from "../../../backend/pricing.mjs";
import { Button } from "@/components/ui/button.tsx";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog.tsx";
import { Input } from "@/components/ui/input.tsx";
import { SignInButton } from "@/components/ui/signin.tsx";
import { Skeleton } from "@/components/ui/skeleton.tsx";
import { useAuth } from "@/hooks/use-auth.ts";
import { errorMessage } from "@/lib/errors.ts";
import { formatTsh } from "@/lib/format.ts";
import { cn } from "@/lib/utils.ts";

type PayDialogProps = {
  bookId: Id<"books">;
  bookTitle: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

/** Lets a reader choose any amount and see which pages it opens before paying. */
export default function PayDialog({ bookId, bookTitle, open, onOpenChange }: PayDialogProps) {
  const { user } = useAuth();
  const guestQuote = useQuery(api.payments.quote, open && !user ? { bookId } : "skip");
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto rounded-3xl sm:max-w-lg">
        <DialogHeader>
          <p className="flex items-center gap-2 text-[11px] font-bold tracking-[0.25em] text-primary uppercase">
            <CoinsIcon className="size-4" /> Pay any amount
          </p>
          <DialogTitle className="font-display text-4xl leading-none uppercase">{bookTitle}</DialogTitle>
          <DialogDescription>Choose an amount, receive transfer instructions and wait for KP Book to confirm your payment.</DialogDescription>
        </DialogHeader>
        {user ? (
          open && <PayForm key={bookId} bookId={bookId} />
        ) : guestQuote?.paymentsEnabled === false ? (
          <p className="rounded-2xl bg-secondary p-4 text-sm text-muted-foreground">
            Payment requests are paused. Please check again later.
          </p>
        ) : (
          <div className="flex flex-col items-start gap-4 rounded-2xl bg-secondary p-5">
            <p className="text-sm">Sign in so the pages you pay for stay open on every device.</p>
            <SignInButton variant="pill" size="xl" signInText="Sign in to pay" />
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function PayForm({ bookId }: { bookId: Id<"books"> }) {
  const { user } = useAuth();
  const quote = useQuery(api.payments.quote, user ? { bookId } : "skip");
  const orders = useQuery(api.payments.myOrdersForBook, user ? { bookId } : "skip");
  const [placed, setPlaced] = useState<Order | null>(null);
  useEffect(() => {
    if (placed && orders?.some((order) => order._id === placed._id)) setPlaced(null);
  }, [orders, placed]);
  if (quote === undefined || orders === undefined) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-14 rounded-2xl" />
        <Skeleton className="h-24 rounded-2xl" />
        <Skeleton className="h-12 rounded-full" />
      </div>
    );
  }
  // Keep the new reference visible while the server's order list refreshes.
  const visibleOrders = placed && !orders.some((order) => order._id === placed._id)
    ? [placed, ...orders] : orders;
  const pending = visibleOrders.filter((order) => order.status === "pending");
  const paymentDetailsChanged = quote != null && pending.some((order) =>
    order.amountTzs > quote.pricing.priceTzs - quote.paidTzs ||
    Boolean(order.paymentInstructions && order.paymentInstructions !== quote.paymentInstructions));
  return (
    <div className="space-y-5">
      {pending.length > 0 ? (
        <PendingPayments orders={pending} paused={!quote?.paymentsEnabled} paymentDetailsChanged={paymentDetailsChanged} />
      ) : quote === null ? (
        <p className="text-sm text-muted-foreground">This book is unavailable for purchase.</p>
      ) : !quote.paymentsEnabled ? (
        <p className="rounded-2xl bg-secondary p-4 text-sm text-muted-foreground">
          Payment requests are paused. Please check again later.
        </p>
      ) : user?.role !== "reader" ? (
        <p className="text-sm text-muted-foreground">Sign in to a reader account to request a payment.</p>
      ) : !user.emailVerified ? (
        <VerifyReaderEmail email={user.email} />
      ) : (
        <PayFormInner bookId={bookId} pricing={quote.pricing} paidTzs={quote.paidTzs}
          cashPaidTzs={quote.cashPaidTzs} grantedTzs={quote.grantedTzs}
          openPages={quote.openPages} onPlaced={setPlaced} />
      )}
      <PaymentHistory orders={visibleOrders.filter((order) => order.status !== "pending")} />
    </div>
  );
}

function VerifyReaderEmail({ email }: { email: string | null }) {
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  async function resend() {
    if (!email || busy) return;
    setBusy(true);
    try {
      await post("session/resend", { email });
      setSent(true);
    } catch (error) {
      toast.error(errorMessage(error, "Could not send verification email."));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-3 rounded-2xl bg-secondary p-4 text-sm">
      <p>Verify your email address before making a new payment.</p>
      {sent && <p role="status" className="text-muted-foreground">Check your inbox for the verification link, then reopen this dialog.</p>}
      <Button type="button" variant="pill" disabled={!email || busy} onClick={() => void resend()}>
        {busy ? "Sending…" : sent ? "Send another verification email" : "Send verification email"}
      </Button>
    </div>
  );
}

function PendingPayments({ orders, paused, paymentDetailsChanged }: { orders: Order[]; paused: boolean; paymentDetailsChanged: boolean }) {
  const needsSupport = paused || paymentDetailsChanged || orders.length > 1;
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 text-sm font-semibold text-primary">
        <ClockIcon className="size-5" /> Awaiting payment confirmation
      </div>
      {needsSupport ? (
        <p className="rounded-2xl bg-secondary p-4 text-sm">
          {orders.length > 1
            ? "You have several pending requests. Contact KP Book with your order references before sending more money."
            : paymentDetailsChanged
              ? "The payment details have changed. Contact KP Book with your order reference before sending money."
              : "New payment requests are paused. Contact KP Book with your order reference before sending money."}
        </p>
      ) : null}
      {orders.map((order) => (
        <section key={order._id} className="space-y-4 rounded-2xl border border-border p-4">
          <dl className="grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-2 rounded-xl bg-secondary p-3 text-sm">
            <dt className="text-muted-foreground">Transfer amount</dt>
            <dd className="text-right text-lg font-bold tabular-nums">{formatTsh(order.amountTzs)}</dd>
            <dt className="text-muted-foreground">Order reference</dt>
            <dd className="break-all text-right font-mono font-semibold text-primary select-all">{order.reference}</dd>
          </dl>
          {order.saleTerms && (
            <p className="text-xs text-muted-foreground">
              {order.saleTermsBackfilled ? "Recorded edition" : "Order edition"} · {order.saleTerms.pageCount} pages · {formatTsh(order.saleTerms.priceTzs)} full price
            </p>
          )}
          {order.paymentInstructions?.trim() ? (
            <div className="space-y-1.5">
              <h3 className="text-sm font-semibold">Payment instructions</h3>
              <p className="text-sm leading-relaxed whitespace-pre-wrap break-words">{order.paymentInstructions}</p>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              Contact KP Book with the order reference to confirm where to make your transfer.
            </p>
          )}
          {!needsSupport && order.paymentInstructions?.trim() && (
            <p className="text-sm text-muted-foreground">
              Send the exact amount once using this order reference. Keep your transfer receipt. Your pages open after KP Book verifies the payment.
            </p>
          )}
        </section>
      ))}
    </div>
  );
}

const PAYMENT_STATUS: Record<Order["status"], string> = {
  pending: "Pending", paid: "Paid", failed: "Failed", refunded: "Refunded",
};

function PaymentHistory({ orders }: { orders: Order[] }) {
  if (orders.length === 0) return null;
  return (
    <div className="space-y-2 border-t border-border pt-3">
      <h3 className="text-xs font-semibold text-muted-foreground">Payment and access history</h3>
      {orders.map((order) => (
        <div key={order._id} className="flex flex-wrap items-center justify-between gap-1.5 rounded-xl bg-secondary p-3 text-xs">
          <div className="min-w-0">
            <p className="font-semibold">{formatTsh(order.refundedTzs ?? order.amountTzs)}</p>
            <p className="mt-0.5 break-all font-mono text-muted-foreground">{order.reference}</p>
          </div>
          <span className={cn("font-semibold", order.status === "paid" && "text-primary")}>
            {order.source === "admin_grant" && order.status === "paid" ? "Gift credit" : PAYMENT_STATUS[order.status]}
          </span>
        </div>
      ))}
    </div>
  );
}

function PayFormInner({
  bookId,
  pricing,
  paidTzs,
  cashPaidTzs,
  grantedTzs,
  openPages,
  onPlaced,
}: {
  bookId: Id<"books">;
  pricing: BookPricing;
  paidTzs: number;
  cashPaidTzs: number;
  grantedTzs: number;
  openPages: number;
  onPlaced: (order: Order) => void;
}) {
  const createOrder = useMutation(api.payments.createOrder);
  const total = pricing.pageCount;
  const current = paidTzs >= pricing.priceTzs ? total : Math.min(total, Math.max(openPages, pricing.samplePages));
  const remaining = Math.max(0, pricing.priceTzs - paidTzs);

  const picks = buildQuickPicks(pricing, paidTzs, current);
  const [amount, setAmount] = useState<number>(picks[0]?.amount ?? pricing.minPaymentTzs);
  const [submitting, setSubmitting] = useState(false);

  if (current >= total) {
    return (
      <div className="flex items-center gap-3 rounded-2xl bg-secondary p-5 text-sm font-semibold">
        <LockOpenIcon className="size-5 text-primary" /> You have the whole book open. Enjoy reading.
      </div>
    );
  }

  const minimum = Math.min(pricing.minPaymentTzs, remaining);
  const valid = Number.isInteger(amount) && amount >= minimum && amount <= remaining;
  const after = valid ? Math.max(current, pagesOpenedByPayment(pricing, paidTzs + amount)) : current;
  const opensNew = after > current;
  const nextBlockAmount = amountToReach(pricing, paidTzs, Math.min(total, current + 1));

  const submit = async () => {
    setSubmitting(true);
    try {
      const order = await createOrder({ bookId, amountTzs: amount });
      onPlaced({
        _id: order.orderId,
        reference: order.reference,
        amountTzs: order.amountTzs,
        paymentInstructions: order.paymentInstructions,
        status: "pending",
        createdAt: new Date().toISOString(),
      });
    } catch (e) {
      toast.error(errorMessage(e, "Could not start the payment. Try again."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between rounded-2xl bg-secondary px-4 py-3 text-sm">
        <span className="text-muted-foreground">Open now</span>
        <span className="font-semibold">
          Pages 1 to {current} of {total}
          {cashPaidTzs > 0 && <span className="text-muted-foreground"> · paid {formatTsh(cashPaidTzs)}</span>}
          {grantedTzs > 0 && <span className="text-muted-foreground"> · {formatTsh(grantedTzs)} gift credit</span>}
        </span>
      </div>

      <div className="grid grid-cols-3 gap-2">
        {picks.map((pick) => (
          <button
            key={pick.label}
            type="button"
            onClick={() => setAmount(pick.amount)}
            className={cn(
              "flex cursor-pointer flex-col items-start gap-0.5 rounded-2xl border border-border p-3 text-left transition-colors hover:border-primary",
              amount === pick.amount && "border-primary bg-primary/10",
            )}
          >
            <span className="text-[10px] font-bold tracking-widest text-muted-foreground uppercase">{pick.label}</span>
            <span className="font-bold">{formatTsh(pick.amount)}</span>
          </button>
        ))}
      </div>

      <label className="block space-y-2">
        <span className="text-sm font-semibold">Or enter your own amount</span>
        <div className="relative">
          <span className="absolute top-1/2 left-4 -translate-y-1/2 text-sm font-bold text-muted-foreground">TSh</span>
          <Input
            type="number"
            inputMode="numeric"
            min={minimum}
            max={remaining}
            step={1}
            value={Number.isNaN(amount) ? "" : amount}
            onChange={(e) => setAmount(e.target.value === "" ? Number.NaN : Number(e.target.value))}
            className="h-14 rounded-2xl pl-14 text-xl font-bold"
            aria-describedby="pay-result"
          />
        </div>
      </label>

      <div
        id="pay-result"
        aria-live="polite"
        className={cn("rounded-2xl p-4 text-sm", opensNew ? "bg-primary text-primary-foreground" : "bg-accent text-accent-foreground")}
      >
        {!valid ? (
          <>Enter an amount from {formatTsh(minimum)} to {formatTsh(remaining)}.</>
        ) : opensNew ? (
          <>
            <span className="block font-display text-2xl uppercase">
              {after >= total ? "Opens the whole book" : `Opens pages ${current + 1} to ${after}`}
            </span>
            <span className="opacity-85">
              {after >= total ? `All ${total} pages, yours to read online.` : `${after - current} more pages · ${total - after} still locked after this.`}
            </span>
          </>
        ) : (
          <>
            This amount does not open a new block yet. {formatTsh(nextBlockAmount)} opens the next {pricing.blockSize} pages.
          </>
        )}
      </div>

      <Button variant="pill" size="xl" className="w-full" disabled={!valid || !opensNew || submitting} onClick={submit}>
        {submitting ? "Submitting..." : `Request ${valid ? formatTsh(amount) : "payment"}`}
      </Button>
      <p className="text-center text-xs text-muted-foreground">
        Remaining for the whole book: {formatTsh(remaining)} · read online only, no download
      </p>
    </div>
  );
}

function buildQuickPicks(p: BookPricing, paidTzs: number, current: number) {
  const total = p.pageCount;
  const nextBlock = amountToReach(p, paidTzs, Math.min(total, current + 1));
  const half = amountToReach(p, paidTzs, Math.max(current + 1, Math.ceil(total / 2)));
  const whole = Math.max(0, p.priceTzs - paidTzs);
  const picks = [
    { label: "Next pages", amount: nextBlock },
    { label: "Half book", amount: half },
    { label: "Whole book", amount: whole },
  ];
  // Drop duplicates (e.g. when the next block already finishes the book).
  return picks.filter((pick, i) => picks.findIndex((o) => o.amount === pick.amount) === i);
}
