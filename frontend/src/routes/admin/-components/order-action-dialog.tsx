import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import { errorMessage } from "@/lib/errors";
import { formatTsh } from "@/lib/format";
import { useMutation } from "@/lib/local-client";
import type { AdminOrder } from "@/lib/models";

export type OrderAction = "paid" | "refund" | "failed";

const ACTIONS: Record<OrderAction, { title: string; description: string; button: string; confirmation: string }> = {
  paid: {
    title: "Confirm payment",
    description: "Verify the transfer in the merchant account and compare its amount with the requested payment.",
    button: "Confirm received payment",
    confirmation: "I verified this transfer and its transaction reference.",
  },
  refund: {
    title: "Record full refund",
    description: "Return the full transfer through your payment provider before recording the refund here.",
    button: "Record refund",
    confirmation: "I completed the full refund outside KP Book and verified its transaction reference.",
  },
  failed: {
    title: "Mark order failed",
    description: "Close this order only after checking that no money was received for it.",
    button: "Mark failed",
    confirmation: "I checked that no payment was received for this order.",
  },
};

export default function OrderActionDialog({
  order, action, onClose,
}: {
  order: AdminOrder;
  action: OrderAction;
  onClose: () => void;
}) {
  const markPaid = useMutation(api.admin.orders.markPaid);
  const markFailed = useMutation(api.admin.orders.markFailed);
  const refund = useMutation(api.admin.orders.refund);
  const [paymentReference, setPaymentReference] = useState("");
  const [received, setReceived] = useState("");
  const [refundReference, setRefundReference] = useState("");
  const [reason, setReason] = useState("");
  const [verified, setVerified] = useState(false);
  const [busy, setBusy] = useState(false);

  const copy = ACTIONS[action];
  const uncreditedRefund = action === "refund" && (order.status === "pending" || order.status === "failed");
  const needsTransfer = action === "paid" || uncreditedRefund;
  const receivedTzs = Number(received);
  const amountValid = Number.isSafeInteger(receivedTzs) && receivedTzs > 0 && receivedTzs <= 100_000_000;
  const amountMismatch = action === "paid" && amountValid && receivedTzs !== order.amountTzs;
  const valid = verified
    && (!needsTransfer || (paymentReference.trim() !== "" && amountValid && !amountMismatch))
    && (action !== "refund" || (refundReference.trim() !== "" && reason.trim() !== ""));

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!valid || busy) return;
    setBusy(true);
    try {
      if (action === "paid") {
        const result = await markPaid({ orderId: order._id, paymentReference: paymentReference.trim(), receivedTzs });
        toast.success(`Payment confirmed. Reader now has pages 1 to ${result.openPages}.`);
      } else if (action === "refund") {
        await refund({
          orderId: order._id,
          refundReference: refundReference.trim(),
          reason: reason.trim(),
          ...(uncreditedRefund ? { paymentReference: paymentReference.trim(), receivedTzs } : {}),
        });
        toast.success("Refund recorded");
      } else {
        await markFailed({ orderId: order._id });
        toast.success("Order marked failed");
      }
      onClose();
    } catch (error) {
      toast.error(errorMessage(error, "Could not update the order"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto" showCloseButton={!busy}>
        <DialogHeader>
          <DialogTitle>{copy.title}</DialogTitle>
          <DialogDescription>{copy.description}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="rounded-xl bg-secondary p-3 text-sm">
            <p className="font-semibold">{order.bookTitle} · {formatTsh(order.amountTzs)}</p>
            <p className="mt-1 font-mono text-xs text-muted-foreground">{order.reference}</p>
          </div>

          {needsTransfer && (
            <>
              <label className="grid gap-1.5 text-sm font-semibold">
                Payment transaction reference
                <Input value={paymentReference} onChange={(event) => setPaymentReference(event.target.value)}
                  required maxLength={120} autoComplete="off" />
              </label>
              <label className="grid gap-1.5 text-sm font-semibold">
                Actual received amount (TSh)
                <Input type="number" inputMode="numeric" required min={1} max={100_000_000} step={1}
                  value={received} onChange={(event) => setReceived(event.target.value)} />
              </label>
            </>
          )}
          {amountMismatch && (
            <p className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive" role="alert">
              The received amount must equal the order amount. Use Record refund after returning a mismatched transfer in full.
            </p>
          )}
          {action === "refund" && (
            <>
              {uncreditedRefund ? (
                <p className="text-sm text-muted-foreground">
                  {amountValid ? `Full amount returned to the reader must be ${formatTsh(receivedTzs)}.` : "Enter the original amount received and return it in full."}
                </p>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Return {formatTsh(order.receivedTzs ?? order.amountTzs)} in full. The reader's paid page access will be recalculated.
                </p>
              )}
              <label className="grid gap-1.5 text-sm font-semibold">
                Refund transaction reference
                <Input required maxLength={120} autoComplete="off" value={refundReference}
                  onChange={(event) => setRefundReference(event.target.value)} />
              </label>
              <label className="grid gap-1.5 text-sm font-semibold">
                Refund reason
                <Textarea required maxLength={500} rows={2} value={reason}
                  onChange={(event) => setReason(event.target.value)} />
              </label>
            </>
          )}
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" checked={verified} required className="mt-0.5 size-4 shrink-0"
              onChange={(event) => setVerified(event.target.checked)} />
            {copy.confirmation}
          </label>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={onClose}>Cancel</Button>
            <Button type="submit" variant={action === "paid" ? "forest" : "destructive"} disabled={!valid || busy}>
              {busy ? "Saving..." : copy.button}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
