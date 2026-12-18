import { useState, type FormEvent } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { PlusIcon } from "lucide-react";
import { toast } from "sonner";
import PageHeader from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api";
import { formatTsh } from "@/lib/format";
import { errorMessage } from "@/lib/errors";
import { useMutation, useQuery } from "@/lib/local-client";
import type { Reader } from "@/lib/models";

export const Route = createFileRoute("/admin/readers")({ component: ReadersPage });

function ReadersPage() {
  const readers = useQuery(api.admin.readers.list, {});
  const [editing, setEditing] = useState<{ reader: Reader | null } | null>(null);
  return (
    <div className="space-y-6">
      <PageHeader
        title={<span className="font-display text-4xl uppercase">Readers</span>}
        actions={<Button variant="pill" onClick={() => setEditing({ reader: null })}><PlusIcon /> Add reader</Button>}
      />
      {readers === undefined ? <Skeleton className="h-72 rounded-2xl" /> : (
        <ul className="divide-y divide-border rounded-2xl border border-border bg-card">
          {readers.map((reader) => (
            <li key={reader.id} className="flex flex-wrap items-center justify-between gap-4 p-4">
              <div className="min-w-0">
                <p className="truncate font-semibold">{reader.name || reader.email}</p>
                <p className="truncate text-sm text-muted-foreground">{reader.email}</p>
                <p className="pt-1 text-xs text-muted-foreground">
                  {reader.orders} paid orders · {formatTsh(reader.spentTzs)} received
                  {reader.grantedTzs > 0 && <> · {formatTsh(reader.grantedTzs)} gift credit</>}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {!reader.hasPassword && <Badge variant="outline">Password needed</Badge>}
                {!reader.emailVerified && <Badge variant="outline">Email unverified</Badge>}
                <Badge variant="secondary">{reader.status}</Badge>
                <Button variant="ghost" onClick={() => setEditing({ reader })}>Edit reader</Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {editing && <ReaderDialog reader={editing.reader} close={() => setEditing(null)} />}
    </div>
  );
}

function ReaderDialog({ reader, close }: { reader: Reader | null; close: () => void }) {
  const create = useMutation(api.admin.readers.create);
  const update = useMutation(api.admin.readers.update);
  const [busy, setBusy] = useState(false);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = String(form.get("name"));
    const email = String(form.get("email"));
    const password = String(form.get("password"));
    const status = form.get("suspended") ? "suspended" : "active";
    setBusy(true);
    try {
      if (reader) await update({ id: reader.id, name, email, password: password || undefined, status });
      else await create({ name, email, password });
      toast.success("Reader saved");
      close();
    } catch (error) {
      toast.error(errorMessage(error, "Could not save reader"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !busy) close(); }}>
      <DialogContent>
        <DialogHeader><DialogTitle>{reader ? "Edit reader" : "Add reader"}</DialogTitle></DialogHeader>
        <form onSubmit={save} className="space-y-4">
          <label className="grid gap-1.5 text-sm font-semibold">
            Name
            <Input name="name" defaultValue={reader?.name} maxLength={100} required />
          </label>
          <label className="grid gap-1.5 text-sm font-semibold">
            Email
            <Input name="email" type="email" defaultValue={reader?.email} required />
          </label>
          <label className="grid gap-1.5 text-sm font-semibold">
            {reader ? "New password" : "Password"}
            <Input name="password" type="password" autoComplete="new-password" minLength={15} maxLength={128} required={!reader} />
          </label>
          {reader && (
            <label className="flex items-center gap-2 text-sm font-semibold">
              <input name="suspended" type="checkbox" defaultChecked={reader.status === "suspended"} />
              Suspend sign-in
            </label>
          )}
          <DialogFooter><Button type="submit" variant="pill" disabled={busy}>Save reader</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
