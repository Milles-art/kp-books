import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery } from "@/lib/local-client";
import { toast } from "sonner";
import { api } from "@/lib/api";
import PageHeader from "@/components/page-header.tsx";
import { errorMessage } from "@/lib/errors.ts";
import BookForm from "../-components/book-form.tsx";
import { EMPTY_BOOK, toMutationArgs } from "../-lib/book-form.ts";

export const Route = createFileRoute("/admin/books/new")({
  component: NewBook,
});

function NewBook() {
  const create = useMutation(api.admin.books.create);
  const settings = useQuery(api.settings, {});
  const navigate = Route.useNavigate();
  return (
    <div className="space-y-6">
      <PageHeader
        title={<span className="font-display text-4xl uppercase">New book</span>}
        description="Save the details first, then upload the cover and PDF."
      />
      <BookForm
        key={settings?.minPaymentTzs ?? EMPTY_BOOK.minPaymentTzs}
        defaultValues={{ ...EMPTY_BOOK, minPaymentTzs: settings?.minPaymentTzs ?? EMPTY_BOOK.minPaymentTzs,
          priceTzs: Math.max(EMPTY_BOOK.priceTzs, settings?.minPaymentTzs ?? 0) }}
        pagesLocked={false}
        submitLabel="Create book"
        onSubmit={async (values) => {
          try {
            const id = await create(toMutationArgs(values));
            toast.success("Book created. Now upload the cover and PDF.");
            await navigate({ to: "/admin/books/$id", params: { id } });
          } catch (e) {
            toast.error(errorMessage(e, "Could not create book"));
          }
        }}
      />
    </div>
  );
}
