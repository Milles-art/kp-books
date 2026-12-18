import { LockIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatTsh } from "@/lib/format";

type LockedBook = {
  title: string;
  readablePages: number;
  totalPages: number;
  priceTzs: number;
  paidTzs: number;
  nextStepTzs: number | null;
  nextStepPages: number;
  isForSale: boolean;
};

export default function LockedPage({
  book, pageNumber, onBack, onPay,
}: {
  book: LockedBook;
  pageNumber: number;
  onBack: () => void;
  onPay: () => void;
}) {
  const balance = Math.max(0, book.priceTzs - book.paidTzs);
  return (
    <section className="reader-message grid justify-items-center gap-4 rounded-xl border p-5 text-center sm:p-8">
      <span className="grid size-12 place-items-center rounded-full bg-[var(--reader-control)] text-[var(--reader-accent)]">
        <LockIcon className="size-5" aria-hidden="true" />
      </span>
      <h2 className="text-xl font-semibold">Page {pageNumber} is locked</h2>
      <p className="reader-subtitle text-sm leading-6">
        {book.readablePages > 0
          ? `You can read pages 1–${book.readablePages} of ${book.totalPages}.`
          : book.isForSale && `Choose an amount to unlock pages of ${book.title}.`}
        {book.isForSale && book.nextStepTzs !== null && book.nextStepPages > 0 && book.nextStepTzs < balance && (
          <> {formatTsh(book.nextStepTzs)} opens the next {book.nextStepPages} pages.</>
        )}
        {book.isForSale && balance > 0 && <> {formatTsh(balance)} opens the rest of the book.</>}
        {!book.isForSale && <> This book is currently unavailable for new purchases.</>}
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        {book.isForSale && (
          <Button variant="ghost" className="reader-control reader-primary px-4" onClick={onPay}>
            Pay to keep reading
          </Button>
        )}
        {book.readablePages > 0 && (
          <Button variant="ghost" className="reader-control px-4" onClick={onBack}>
            Back to page {book.readablePages}
          </Button>
        )}
      </div>
    </section>
  );
}
