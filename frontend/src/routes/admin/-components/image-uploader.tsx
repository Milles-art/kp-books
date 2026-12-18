import { useRef, useState } from "react";
import { ImageUpIcon } from "lucide-react";
import { toast } from "sonner";
import type { Id } from "@/lib/models";
import { Button } from "@/components/ui/button.tsx";
import { Spinner } from "@/components/ui/spinner.tsx";
import { useUploadFile } from "@/hooks/use-upload-file.ts";
import { errorMessage } from "@/lib/errors.ts";
import { cn } from "@/lib/utils.ts";

export default function ImageUploader({
  imageUrl,
  label,
  aspect,
  onUploaded,
}: {
  imageUrl: string | null;
  label: string;
  aspect: "cover" | "portrait";
  onUploaded: (storageId: Id<"_storage">) => Promise<unknown>;
}) {
  const input = useRef<HTMLInputElement>(null);
  const upload = useUploadFile();
  const [busy, setBusy] = useState(false);

  const handleFile = async (file: File) => {
    if (!file.type.startsWith("image/")) {
      toast.error("Please choose an image");
      return;
    }
    setBusy(true);
    try {
      await onUploaded(await upload(file));
      toast.success(`${label} updated`);
    } catch (e) {
      toast.error(errorMessage(e, `Could not upload ${label.toLowerCase()}`));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  };

  return (
    <div className="space-y-3">
      <div className={cn("overflow-hidden rounded-2xl bg-muted ring-1 ring-border/60", aspect === "cover" ? "aspect-[2/3]" : "aspect-[4/5]")}>
        {imageUrl ? (
          <img src={imageUrl} alt={label} className="size-full object-cover" />
        ) : (
          <div className="grid size-full place-items-center text-muted-foreground"><ImageUpIcon className="size-8" /></div>
        )}
      </div>
      <Button variant="secondary" className="w-full" disabled={busy} onClick={() => input.current?.click()}>
        {busy ? <Spinner /> : <ImageUpIcon />} {imageUrl ? `Change ${label.toLowerCase()}` : `Upload ${label.toLowerCase()}`}
      </Button>
      <input
        ref={input}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void handleFile(file);
        }}
      />
    </div>
  );
}
