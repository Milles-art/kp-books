import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery } from "@/lib/local-client";
import { ExternalLinkIcon, Trash2Icon } from "lucide-react";
import { toast } from "sonner";
import { Link } from "@tanstack/react-router";
import { api } from "@/lib/api";
import PageHeader from "@/components/page-header.tsx";
import { Button } from "@/components/ui/button.tsx";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog.tsx";
import { Empty, EmptyHeader, EmptyTitle } from "@/components/ui/empty.tsx";
import { Skeleton } from "@/components/ui/skeleton.tsx";
import { errorMessage } from "@/lib/errors.ts";
import BookForm from "../-components/book-form.tsx";
import ImageUploader from "../-components/image-uploader.tsx";
import PdfUploader from "../-components/pdf-uploader.tsx";
import { bookToForm, toMutationArgs } from "../-lib/book-form.ts";

export const Route = createFileRoute("/admin/books/$id")({
  component: EditBook,
});

function EditBook() {
  const { id } = Route.useParams();
  const navigate = Route.useNavigate();
  const book = useQuery(api.admin.books.get, { id });
  const update = useMutation(api.admin.books.update);
  const setCover = useMutation(api.admin.books.setCover);
  const remove = useMutation(api.admin.books.remove);

  if (book === undefined) return <Skeleton className="h-96 rounded-3xl" />;
  if (book === null) {
    return (
      <Empty>
        <EmptyHeader><EmptyTitle>Book not found</EmptyTitle></EmptyHeader>
      </Empty>
    );
  }

  return (
    <div className="space-y-8">
      <PageHeader
        title={<span className="font-display text-4xl uppercase">{book.title}</span>}
        description={book.status === "published" ? "Published" : "Draft, hidden from the shop"}
        actions={
          <>
            {book.status === "published" && (
              <Button variant="secondary" nativeButton={false} render={<Link to="/books/$slug" params={{ slug: book.slug }} />}>
                <ExternalLinkIcon /> View
              </Button>
            )}
            <Dialog>
              <DialogTrigger render={<Button variant="destructive" />}>
                <Trash2Icon /> Delete
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Delete this book?</DialogTitle>
                  <DialogDescription>The book, its cover and all uploaded pages are removed for good.</DialogDescription>
                </DialogHeader>
                <DialogFooter>
                  <DialogClose render={<Button variant="secondary" />}>Cancel</DialogClose>
                  <Button
                    variant="destructive"
                    onClick={async () => {
                      try {
                        await remove({ id: book._id });
                        toast.success("Book deleted");
                        await navigate({ to: "/admin/books" });
                      } catch (e) {
                        toast.error(errorMessage(e, "Could not delete book"));
                      }
                    }}
                  >
                    Delete book
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </>
        }
      />
      <div className="grid gap-8 lg:grid-cols-[240px_1fr]">
        <div className="space-y-6">
          <ImageUploader
            label="Cover"
            aspect="cover"
            imageUrl={book.coverDisplayUrl}
            onUploaded={(storageId) => setCover({ id: book._id, storageId })}
          />
        </div>
        <div className="min-w-0 space-y-8">
          <section className="space-y-3">
            <h2 className="font-display text-2xl uppercase">Book PDF</h2>
            {book.termsLocked && book.pagesUploaded > 0 ? (
              <p className="rounded-xl bg-secondary p-3 text-sm text-muted-foreground">
                The original {book.pagesUploaded} pages are retained for existing readers. Upload revised content to a separate book record.
              </p>
            ) : <PdfUploader bookId={book._id} pagesUploaded={book.pagesUploaded} />}
          </section>
          <BookForm
            key={`${book._id}-${book.pageCount}-${book.termsLocked}`}
            defaultValues={bookToForm(book)}
            pagesLocked={book.pagesUploaded > 0}
            termsLocked={book.termsLocked}
            submitLabel="Save changes"
            onSubmit={async (values) => {
              try {
                await update({ id: book._id, ...toMutationArgs(values) });
                toast.success("Saved");
              } catch (e) {
                toast.error(errorMessage(e, "Could not save"));
              }
            }}
          />
        </div>
      </div>
    </div>
  );
}
