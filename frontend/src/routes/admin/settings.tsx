import { useEffect, useState, type FormEvent } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { toast } from "sonner";
import PageHeader from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import { errorMessage } from "@/lib/errors";
import { useMutation, useQuery } from "@/lib/local-client";
import type { SiteSettings } from "@/lib/models";

export const Route = createFileRoute("/admin/settings")({ component: SettingsPage });

function SettingsPage() {
  const settings = useQuery(api.admin.settings.get, {});
  return (
    <div className="space-y-6">
      <PageHeader title={<span className="font-display text-4xl uppercase">Settings</span>} />
      {settings ? <SettingsForm settings={settings} /> : <Skeleton className="h-72 rounded-2xl" />}
    </div>
  );
}

const FIELDS = [
  { name: "siteName", label: "Site name", type: "text" },
  { name: "tagline", label: "Tagline", type: "text" },
  { name: "contactEmail", label: "Contact email", type: "email" },
  { name: "contactPhone", label: "Contact phone", type: "tel" },
  { name: "location", label: "Location", type: "text" },
  { name: "minPaymentTzs", label: "Default minimum payment for new books (TSh)", type: "number" },
] as const;

function SettingsForm({ settings }: { settings: SiteSettings }) {
  const [draft, setDraft] = useState(settings);
  const [busy, setBusy] = useState(false);
  const update = useMutation(api.admin.settings.update);
  useEffect(() => setDraft(settings), [settings]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    try {
      const { currency: _currency, ...fields } = draft;
      await update({ ...fields, paymentInstructions: fields.paymentInstructions?.trim() ?? "" });
      toast.success("Settings saved");
    } catch (error) {
      toast.error(errorMessage(error, "Could not save settings"));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit} className="space-y-5 rounded-2xl border border-border bg-card p-5">
      <div className="grid gap-4 md:grid-cols-2">
        {FIELDS.map(({ name, label, type }) => (
          <label key={name} className="grid gap-1.5 text-sm font-semibold">
            {label}
            <Input
              type={type}
              min={type === "number" ? 1 : undefined}
              required={name === "siteName" || type === "number"}
              value={Number.isNaN(draft[name]) ? "" : draft[name]}
              onChange={(event) => {
                const value = type === "number" ? event.target.valueAsNumber : event.target.value;
                setDraft((previous) => ({ ...previous, [name]: value }));
              }}
            />
          </label>
        ))}
      </div>
      <section className="space-y-3 border-t border-border pt-5">
        <h2 className="font-display text-2xl uppercase">Manual payments</h2>
        <label className="grid gap-1.5 text-sm font-semibold">
          Payment instructions
          <Textarea
            rows={5}
            maxLength={2000}
            value={draft.paymentInstructions ?? ""}
            onChange={(event) => setDraft({ ...draft, paymentInstructions: event.target.value })}
            placeholder="Enter the merchant's bank or mobile money details, payment reference instructions and support contact."
          />
          <span className="text-xs font-normal text-muted-foreground">
            Readers will see these public instructions. Enter the verified merchant details and how to include the order reference. Requests stay paused until instructions are saved.
          </span>
        </label>
        <label className="flex items-center gap-2 text-sm font-semibold">
          <input type="checkbox" checked={draft.paymentsEnabled}
            onChange={(event) => setDraft({ ...draft, paymentsEnabled: event.target.checked })} />
          Allow reader payment requests
        </label>
        {draft.paymentsEnabled && !draft.paymentInstructions?.trim() && (
          <p className="rounded-xl bg-secondary p-3 text-sm text-muted-foreground">
            Payment instructions are missing. Readers cannot submit new requests until they are configured.
          </p>
        )}
      </section>
      <Button variant="pill" type="submit" disabled={busy}>Save settings</Button>
    </form>
  );
}
