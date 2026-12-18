import { useRef, useState } from "react";
import { useMutation, useQuery } from "@/lib/local-client";
import { GiftIcon } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button.tsx";
import { Input } from "@/components/ui/input.tsx";
import { Label } from "@/components/ui/label.tsx";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select.tsx";
import { errorMessage } from "@/lib/errors.ts";
import { formatTsh } from "@/lib/format.ts";

/** Records an administrator's direct access grant. */
export default function GrantAccessForm() {
  const books = useQuery(api.admin.orders.books, {});
  const grant = useMutation(api.admin.orders.grantAccess);
  const [email, setEmail] = useState("");
  const [bookId, setBookId] = useState<string>("");
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const attempt = useRef<{ input: string; requestId: string } | null>(null);

  const items = Object.fromEntries((books ?? []).map((b) => [b._id, b.title]));
  const selected = books?.find((b) => b._id === bookId);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    if (!selected) {
      toast.error("Choose a book");
      return;
    }
    const normalizedEmail = email.trim().toLowerCase();
    const amountTzs = Number(amount);
    const input = JSON.stringify([normalizedEmail, selected._id, amountTzs]);
    if (attempt.current?.input !== input) {
      attempt.current = { input, requestId: crypto.randomUUID() };
    }
    setBusy(true);
    try {
      const result = await grant({
        email: normalizedEmail,
        bookId: selected._id,
        amountTzs,
        requestId: attempt.current.requestId,
      });
      toast.success(`Access given. Pages 1 to ${result.openPages} are open.`, { description: result.reference });
      attempt.current = null;
      setEmail("");
      setAmount("");
    } catch (e) {
      toast.error(errorMessage(e, "Could not give access"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4 rounded-3xl border border-border/60 bg-card p-5">
      <div className="flex items-center gap-2">
        <GiftIcon className="size-5 text-primary" />
        <h2 className="font-display text-2xl uppercase">Give access</h2>
      </div>
      <p className="text-sm text-muted-foreground">
        Give complimentary reading credit to an active reader with a verified email address. Received payments are confirmed in Orders.
      </p>
      <div className="space-y-2">
        <Label htmlFor="grant-email">Reader email</Label>
        <Input id="grant-email" type="email" autoComplete="off" required placeholder="reader@example.com" value={email} onChange={(e) => setEmail(e.target.value)} disabled={busy} />
      </div>
      <div className="space-y-2">
        <Label>Book</Label>
        <Select items={items} value={bookId} disabled={busy} onValueChange={(value) => { if (value) setBookId(value); }}>
          <SelectTrigger className="w-full"><SelectValue placeholder="Choose a book" /></SelectTrigger>
          <SelectContent>
            {(books ?? []).map((b) => (
              <SelectItem key={b._id} value={b._id}>{b.title}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-2">
        <Label htmlFor="grant-amount">Gift credit (TSh)</Label>
        <Input id="grant-amount" type="number" inputMode="numeric" min={1} step={1} required placeholder="5000" value={amount} onChange={(e) => setAmount(e.target.value)} disabled={busy} />
        {selected && <p className="text-xs text-muted-foreground">Full book: {formatTsh(selected.priceTzs)}</p>}
      </div>
      <Button type="submit" variant="pill" size="lg" className="w-full" disabled={busy}>
        {busy ? "Giving access..." : "Give access"}
      </Button>
    </form>
  );
}
