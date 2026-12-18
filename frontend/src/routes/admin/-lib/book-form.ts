import { z } from "zod";
import type { Doc, Id } from "@/lib/models";

const whole = (label: string, min: number) =>
  z.coerce.number({ message: `${label} must be a number` }).int(`${label} must be a whole number`).min(min, `${label} must be at least ${min}`);

export const bookFormSchema = z
  .object({
    title: z.string().trim().min(1, "Title is required"),
    subtitle: z.string(),
    authorId: z.string().min(1, "Pick an author"),
    blurb: z.string().trim().min(1, "Short blurb is required").max(220, "Keep it under 220 characters"),
    description: z.string(),
    genre: z.string().trim().min(1, "Genre is required"),
    language: z.string().trim().min(1, "Language is required"),
    publishedYear: whole("Year", 1900),
    featured: z.boolean(),
    isNew: z.boolean(),
    published: z.boolean(),
    priceTzs: whole("Full price", 1),
    minPaymentTzs: whole("Minimum payment", 1),
    samplePages: whole("Free pages", 0),
    blockSize: whole("Pages per block", 1),
    sampleTitle: z.string(),
    pageCount: whole("Page count", 1),
  })
  .refine((v) => v.minPaymentTzs <= v.priceTzs, {
    path: ["minPaymentTzs"],
    message: "Cannot be more than the full price",
  })
  .refine((v) => v.samplePages <= v.pageCount, {
    path: ["samplePages"],
    message: "Cannot be more than the page count",
  });

export type BookFormInput = z.input<typeof bookFormSchema>;
export type BookFormValues = z.output<typeof bookFormSchema>;

export const EMPTY_BOOK: BookFormValues = {
  title: "",
  subtitle: "",
  authorId: "",
  blurb: "",
  description: "",
  genre: "Fiction",
  language: "English",
  publishedYear: new Date().getFullYear(),
  featured: false,
  isNew: true,
  published: false,
  priceTzs: 10000,
  minPaymentTzs: 1000,
  samplePages: 10,
  blockSize: 8,
  sampleTitle: "",
  pageCount: 100,
};

export function bookToForm(book: Doc<"books">): BookFormValues {
  return {
    title: book.title,
    subtitle: book.subtitle,
    authorId: book.authorId,
    blurb: book.blurb,
    description: book.description ?? "",
    genre: book.genre,
    language: book.language,
    publishedYear: book.publishedYear,
    featured: book.featured,
    isNew: book.isNew,
    published: book.status === "published",
    priceTzs: book.priceTzs,
    minPaymentTzs: book.minPaymentTzs,
    samplePages: book.samplePages,
    blockSize: book.blockSize,
    sampleTitle: book.sampleTitle,
    pageCount: book.pageCount,
  };
}

/** Form values to mutation args. The author id comes from the author picker, which only lists real ids; the server re-validates it. */
export function toMutationArgs(v: BookFormValues) {
  const { published, authorId, ...rest } = v;
  return {
    ...rest,
    authorId: authorId as Id<"authors">,
    status: published ? ("published" as const) : ("draft" as const),
  };
}
