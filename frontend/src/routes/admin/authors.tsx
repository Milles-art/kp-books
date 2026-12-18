import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery } from "@/lib/local-client";
import { PencilIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import type { Doc } from "@/lib/models";
import PageHeader from "@/components/page-header.tsx";
import { Button } from "@/components/ui/button.tsx";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog.tsx";
import { Input } from "@/components/ui/input.tsx";
import { Label } from "@/components/ui/label.tsx";
import { Skeleton } from "@/components/ui/skeleton.tsx";
import { Spinner } from "@/components/ui/spinner.tsx";
import { Textarea } from "@/components/ui/textarea.tsx";
import { errorMessage } from "@/lib/errors.ts";
import ImageUploader from "./-components/image-uploader.tsx";

export const Route = createFileRoute("/admin/authors")({
  component: AdminAuthors,
});

type AuthorRow = Doc<"authors"> & { portraitDisplayUrl: string | null };
type Draft = { name: string; role: string; location: string; bio: string };

function AuthorDialog({ author, open, onOpenChange }: { author: AuthorRow | null; open: boolean; onOpenChange: (o: boolean) => void }) {
  const create = useMutation(api.admin.authors.create);
  const update = useMutation(api.admin.authors.update);
  const setPortrait = useMutation(api.admin.authors.setPortrait);
  const [draft, setDraft] = useState<Draft>(() => ({
    name: author?.name ?? "",
    role: author?.role ?? "",
    location: author?.location ?? "",
    bio: author?.bio.join("\n\n") ?? "",
  }));
  const [saving, setSaving] = useState(false);
  const set = (k: keyof Draft) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setDraft((d) => ({ ...d, [k]: e.target.value }));

  const save = async () => {
    if (!draft.name.trim()) {
      toast.error("Name is required");
      return;
    }
    setSaving(true);
    const args = { name: draft.name, role: draft.role, location: draft.location, bio: draft.bio.split(/\n\s*\n/) };
    try {
      if (author) await update({ id: author._id, ...args });
      else await create(args);
      toast.success("Author saved");
      onOpenChange(false);
    } catch (e) {
      toast.error(errorMessage(e, "Could not save author"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader><DialogTitle>{author ? "Edit author" : "New author"}</DialogTitle></DialogHeader>
        <div className="grid gap-4 sm:grid-cols-[140px_1fr]">
          {author ? (
            <ImageUploader
              label="Portrait"
              aspect="portrait"
              imageUrl={author.portraitDisplayUrl}
              onUploaded={(storageId) => setPortrait({ id: author._id, storageId })}
            />
          ) : (
            <p className="text-xs text-muted-foreground">Save first, then add a portrait.</p>
          )}
          <div className="space-y-3">
            <div className="space-y-1.5"><Label>Name</Label><Input value={draft.name} onChange={set("name")} placeholder="Masoud Kipanya" /></div>
            <div className="space-y-1.5"><Label>Role</Label><Input value={draft.role} onChange={set("role")} placeholder="Novelist" /></div>
            <div className="space-y-1.5"><Label>Location</Label><Input value={draft.location} onChange={set("location")} placeholder="Dar es Salaam" /></div>
          </div>
        </div>
        <div className="space-y-1.5">
          <Label>Bio</Label>
          <Textarea rows={6} value={draft.bio} onChange={set("bio")} />
          <p className="text-xs text-muted-foreground">Leave an empty line between paragraphs.</p>
        </div>
        <DialogFooter>
          <Button variant="pill" size="lg" className="px-5" disabled={saving} onClick={save}>
            {saving && <Spinner />} Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function AdminAuthors() {
  const authors = useQuery(api.admin.authors.list, {});
  const remove = useMutation(api.admin.authors.remove);
  const [editing, setEditing] = useState<{ author: AuthorRow | null } | null>(null);

  return (
    <div className="space-y-6">
      <PageHeader
        title={<span className="font-display text-4xl uppercase">Authors</span>}
        actions={
          <Button variant="pill" size="lg" className="px-4" onClick={() => setEditing({ author: null })}>
            <PlusIcon /> New author
          </Button>
        }
      />
      {authors === undefined ? (
        <div className="space-y-3">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-20 rounded-2xl" />)}</div>
      ) : (
        <div className="space-y-3">
          {authors.map((a) => (
            <div key={a._id} className="flex items-center gap-4 rounded-2xl border border-border/60 bg-card p-3">
              <div className="size-14 shrink-0 overflow-hidden rounded-full bg-muted">
                {a.portraitDisplayUrl && <img src={a.portraitDisplayUrl} alt="" className="size-full object-cover" />}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate font-display text-xl uppercase">{a.name}</p>
                <p className="truncate text-sm text-muted-foreground">{a.role} · {a.location}</p>
              </div>
              <Button variant="ghost" size="icon" aria-label="Edit" onClick={() => setEditing({ author: a })}><PencilIcon /></Button>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Delete"
                onClick={async () => {
                  try {
                    await remove({ id: a._id });
                    toast.success("Author deleted");
                  } catch (e) {
                    toast.error(errorMessage(e, "Could not delete author"));
                  }
                }}
              >
                <Trash2Icon />
              </Button>
            </div>
          ))}
        </div>
      )}
      {editing && (
        <AuthorDialog
          key={editing.author?._id ?? "new"}
          author={editing.author}
          open
          onOpenChange={(o) => { if (!o) setEditing(null); }}
        />
      )}
    </div>
  );
}
