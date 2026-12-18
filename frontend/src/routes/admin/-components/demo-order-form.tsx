import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { errorMessage } from "@/lib/errors";
import { useMutation, useQuery } from "@/lib/local-client";

const ledger = z.record(z.string(), z.object({
  payments: z.array(z.object({
    reference: z.string().trim().min(1).max(80),
    amountTzs: z.number().int().positive(),
    method: z.string().optional(),
    paidAt: z.string().optional(),
  })).optional(),
}));

export default function DemoOrderForm({ onCreated }: { onCreated: () => void }) {
  const books = useQuery(api.admin.books.list, {});
  const createDemo = useMutation(api.admin.orders.createDemo);
  const importLedger = useMutation(api.admin.orders.importLedger);
  const [busy, setBusy] = useState(false);

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    setBusy(true);
    try {
      await createDemo({ bookSlug: String(values.get("book")), amountTzs: Number(values.get("amount")) });
      form.reset();
      toast.success("Demo order added");
      onCreated();
    } catch (error) {
      toast.error(errorMessage(error, "Could not add demo order"));
    } finally {
      setBusy(false);
    }
  }

  async function importBrowserLedger() {
    setBusy(true);
    try {
      const saved = ledger.safeParse(JSON.parse(localStorage.getItem("kp-book:ledger:v1") ?? "{}"));
      if (!saved.success) throw new Error("The browser ledger could not be read.");
      const payments = Object.entries(saved.data).flatMap(([bookSlug, record]) =>
        (record.payments ?? []).map((payment) => ({ ...payment, bookSlug })));
      let added = 0;
      for (let index = 0; index < payments.length; index += 250) {
        const result = await importLedger({ payments: payments.slice(index, index + 250) });
        added += result.added;
      }
      toast.success(added ? `Imported ${added} demo orders` : "No new demo orders in this browser");
      if (added) onCreated();
    } catch (error) {
      toast.error(errorMessage(error, "Could not import the ledger"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={add} className="space-y-4 rounded-3xl border border-border bg-card p-5">
      <h2 className="font-display text-2xl uppercase">Demo orders</h2>
      <label className="grid gap-1.5 text-sm font-semibold">
        Book
        <select name="book" className="h-9 rounded-md border border-input bg-background px-2 text-sm" required>
          <option value="">Choose a book</option>
          {books?.map((book) => <option key={book._id} value={book.slug}>{book.title}</option>)}
        </select>
      </label>
      <label className="grid gap-1.5 text-sm font-semibold">
        Amount (TSh)
        <Input name="amount" type="number" min={1} max={100000000} step={1} required />
      </label>
      <Button variant="secondary" type="submit" className="w-full" disabled={busy}>Add demo order</Button>
      <Button variant="ghost" type="button" className="w-full" disabled={busy} onClick={importBrowserLedger}>
        Import browser ledger
      </Button>
    </form>
  );
}
