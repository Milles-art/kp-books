import { useRef, useState } from "react";
import { useMutation } from "@/lib/local-client";
import { FileUpIcon } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import type { Id } from "@/lib/models";
import { Button } from "@/components/ui/button.tsx";
import { Progress } from "@/components/ui/progress.tsx";
import { useUploadFile } from "@/hooks/use-upload-file.ts";
import { errorMessage } from "@/lib/errors.ts";
import { MAX_PDF_BYTES, renderPdfPages, type PdfProgress } from "../-lib/pdf.ts";

export default function PdfUploader({
  bookId,
  pagesUploaded,
}: {
  bookId: Id<"books">;
  pagesUploaded: number;
}) {
  const input = useRef<HTMLInputElement>(null);
  const upload = useUploadFile();
  const beginPages = useMutation(api.admin.books.beginPages);
  const addPage = useMutation(api.admin.books.addPage);
  const finishPages = useMutation(api.admin.books.finishPages);
  const [progress, setProgress] = useState<PdfProgress | null>(null);

  const handleFile = async (file: File) => {
    if (file.type !== "application/pdf") {
      toast.error("Please choose a PDF file");
      return;
    }
    if (file.size === 0 || file.size > MAX_PDF_BYTES) {
      toast.error("Choose a PDF between 1 byte and 100 MB");
      if (input.current) input.current.value = "";
      return;
    }
    setProgress({ done: 0, total: 0 });
    try {
      const { uploadId } = await beginPages({ id: bookId });
      const { total, contents } = await renderPdfPages(
        file,
        async (pageNumber, image) => {
          const storageId = await upload(image);
          await addPage({ id: bookId, uploadId, pageNumber, storageId });
        },
        setProgress,
      );
      await finishPages({ id: bookId, uploadId, count: total, contents });
      toast.success(`${total} pages uploaded`);
    } catch (e) {
      toast.error(errorMessage(e, "Upload stopped. Try again to publish the replacement pages."));
    } finally {
      setProgress(null);
      if (input.current) input.current.value = "";
    }
  };

  const busy = progress !== null;
  return (
    <div className="space-y-4 rounded-2xl border border-dashed border-border p-5">
      <div className="flex items-start gap-3">
        <FileUpIcon className="mt-0.5 size-5 shrink-0 text-primary" />
        <div className="text-sm">
          <p className="font-semibold">
            {pagesUploaded > 0 ? `${pagesUploaded} pages uploaded` : "No PDF uploaded yet"}
          </p>
          <p className="text-muted-foreground">
            Each page is turned into an image in your browser. The PDF file itself is never stored or shared with readers.
          </p>
        </div>
      </div>
      {busy ? (
        <div className="space-y-2">
          <Progress value={progress.total ? (progress.done / progress.total) * 100 : 0} />
          <p className="text-xs text-muted-foreground">
            {progress.total ? `Page ${progress.done} of ${progress.total}. Keep this tab open.` : "Opening PDF..."}
          </p>
        </div>
      ) : (
        <Button variant="forest" size="lg" className="px-4" onClick={() => input.current?.click()}>
          {pagesUploaded > 0 ? "Replace PDF" : "Upload PDF"}
        </Button>
      )}
      <input
        ref={input}
        type="file"
        accept="application/pdf"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void handleFile(file);
        }}
      />
    </div>
  );
}
