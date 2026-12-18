import type { BookPricing } from "../../../backend/pricing.mjs";

export type Id<Table extends string> = string & { readonly table: Table };

export type Account = {
  id: string;
  name: string;
  email: string | null;
  role: "admin" | "reader";
  sessionBinding: string;
  emailVerified?: boolean;
  permissions?: string[];
  stepUpUntil?: number;
};

export type BookFields = BookPricing & {
  title: string;
  subtitle: string;
  description: string;
  blurb: string;
  authorId: Id<"authors">;
  genre: string;
  language: string;
  publishedYear: number;
  featured: boolean;
  isNew: boolean;
  sampleTitle: string;
  status: "draft" | "published";
};
export type Book = BookFields & {
  _id: Id<"books">;
  slug: string;
  pagesUploaded: number;
  coverDisplayUrl: string | null;
  termsLocked: boolean;
  editionId: string;
};
export type AuthorFields = { name: string; role: string; location: string; bio: string[] };
export type Author = AuthorFields & {
  _id: Id<"authors">;
  slug: string;
  portraitDisplayUrl: string | null;
};
export type Doc<Table extends "books" | "authors"> = { books: Book; authors: Author }[Table];

export type PublicBook = Omit<BookFields, "authorId" | "status"> & {
  _id: Id<"books">;
  slug: string;
  coverUrl: string | null;
  author: Pick<Author, "slug" | "name" | "role"> | null;
};
export type PublicAuthor = Omit<Author, "portraitDisplayUrl"> & { portraitUrl: string | null };

export type LibraryItem = {
  bookId: Id<"books">;
  slug: string;
  title: string;
  authorName: string | null;
  coverUrl: string | null;
  totalPages: number;
  readablePages: number;
  paidTzs: number;
  cashPaidTzs: number;
  grantedTzs: number;
  priceTzs: number;
  lastPage: number | null;
  pagesReady: boolean;
  isForSale: boolean;
};
export type ReadingPosition = { page: number; fraction: number; readAt: number };
export type BookChapter = { title: string; page: number };

export type ReaderBook = Omit<LibraryItem, "pagesReady"> & {
  readingPosition: ReadingPosition | null;
  contents: BookChapter[];
  samplePages: number;
  minPaymentTzs: number;
  blockSize: number;
  nextStepTzs: number | null;
  nextStepPages: number;
  isAdminPreview: boolean;
};
export type ReaderPage = { pageNumber: number; url: string };
export type Order = {
  _id: Id<"orders">;
  amountTzs: number;
  status: "pending" | "paid" | "failed" | "refunded";
  reference: string;
  createdAt: string;
  paymentInstructions?: string;
  refundedTzs?: number;
  source?: "reader" | "admin_grant" | "demo";
  saleTerms?: BookPricing & { editionId: string };
  saleTermsBackfilled?: boolean;
};
export type AdminOrder = Order & {
  bookTitle: string;
  readerName: string | null;
  readerEmail: string | null;
  source: "reader" | "admin_grant" | "demo";
  paymentReference?: string;
  receivedTzs?: number;
  refundReference?: string;
  refundReason?: string;
  confirmedBy?: { id: string; name: string };
  refundedBy?: { id: string; name: string };
};

export type Reader = {
  id: string;
  name: string;
  email: string;
  status: "active" | "suspended";
  joined: string;
  orders: number;
  spentTzs: number;
  hasPassword: boolean;
  emailVerified: boolean;
  grantedTzs: number;
};

export type SiteSettings = {
  siteName: string;
  tagline: string;
  contactEmail: string;
  contactPhone: string;
  location: string;
  currency: string;
  minPaymentTzs: number;
  paymentsEnabled: boolean;
  paymentInstructions?: string;
};

export type ActivityEntry = { id: string; at: string; action: string; detail: string; by: string };
export type DemoOrder = { bookSlug: string; amountTzs: number; reference?: string; method?: string; paidAt?: string };
