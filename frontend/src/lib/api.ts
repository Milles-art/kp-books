import type { BookPricing } from "../../../backend/pricing.mjs";
import type {
  Account, ActivityEntry, AdminOrder, Author, AuthorFields, Book, BookChapter, BookFields, DemoOrder, Id, LibraryItem,
  Order, PublicAuthor, PublicBook, Reader, ReaderBook, ReaderPage, ReadingPosition, SiteSettings,
} from "./models";

export type Endpoint<Args, Result> = {
  path: string;
  method: "GET" | "POST";
  types?: (args: Args) => Result;
};
const read = <Args, Result>(path: string): Endpoint<Args, Result> => ({ path, method: "GET" });
const write = <Args, Result = null>(path: string): Endpoint<Args, Result> => ({ path, method: "POST" });
type Empty = Record<string, never>;
type Slug = { slug: string };
type BookId = { bookId: Id<"books"> };
type OrderId = { orderId: Id<"orders"> };
type BookEdit = { id: Id<"books"> };
type AuthorEdit = { id: Id<"authors"> };
type Storage = { storageId: Id<"_storage"> };
type Settlement = { paidTzs: number; cashPaidTzs: number; grantedTzs: number; openPages: number };

export const api = {
  session: read<Empty, { user: Account | null; binding: string }>("session"),
  settings: read<Empty, SiteSettings>("settings"),
  books: {
    listPublished: read<Empty, PublicBook[]>("books"),
    getBySlug: read<Slug, (PublicBook & { moreByAuthor: PublicBook[] }) | null>("books/detail"),
  },
  authors: {
    list: read<Empty, (PublicAuthor & { bookCount: number })[]>("authors"),
    getBySlug: read<Slug, (PublicAuthor & { books: PublicBook[] }) | null>("authors/detail"),
  },
  reader: {
    getBook: read<Slug, ReaderBook | null>("reader/book"),
    getPages: read<Slug & { start: number }, ReaderPage[]>("reader/pages"),
    getPageBookmarks: read<BookId, number[]>("reader/bookmarks"),
    setPageBookmark: write<BookId & { page: number; saved: boolean }, number[]>("reader/bookmarks/update"),
  },
  saved: {
    mySaved: read<Empty, PublicBook[]>("saved"),
    mySavedIds: read<Empty, Id<"books">[]>("saved/ids"),
    toggle: write<BookId, boolean>("saved/toggle"),
  },
  library: {
    myLibrary: read<Empty, LibraryItem[]>("library"),
    saveProgress: write<BookId & ReadingPosition, ReadingPosition>("library/progress"),
  },
  payments: {
    quote: read<BookId, ({ pricing: BookPricing; paymentsEnabled: boolean; paymentInstructions: string } & Settlement) | null>("payments/quote"),
    myOrdersForBook: read<BookId, Order[]>("payments/orders"),
    createOrder: write<BookId & { amountTzs: number }, { orderId: Id<"orders">; amountTzs: number; reference: string; paymentInstructions: string }>("payments/orders"),
  },
  admin: {
    access: {
      overview: read<Empty, { books: number; published: number; withPages: number; authors: number; readers: number; pendingOrders: number; activity: ActivityEntry[] }>("admin/overview"),
    },
    authors: {
      list: read<Empty, Author[]>("admin/authors"),
      create: write<AuthorFields, Id<"authors">>("admin/authors/create"),
      update: write<AuthorEdit & AuthorFields>("admin/authors/update"),
      remove: write<AuthorEdit>("admin/authors/remove"),
      setPortrait: write<AuthorEdit & Storage>("admin/authors/portrait"),
    },
    books: {
      list: read<Empty, (Book & { coverUrl: string | null; authorName: string })[]>("admin/books"),
      get: read<{ id: string }, Book | null>("admin/books/detail"),
      create: write<BookFields, Id<"books">>("admin/books/create"),
      update: write<BookEdit & BookFields>("admin/books/update"),
      remove: write<BookEdit>("admin/books/remove"),
      setCover: write<BookEdit & Storage>("admin/books/cover"),
      beginPages: write<BookEdit, { uploadId: string }>("admin/books/pages/begin"),
      addPage: write<BookEdit & Storage & { uploadId: string; pageNumber: number }>("admin/books/pages/add"),
      finishPages: write<BookEdit & { uploadId: string; count: number; contents?: BookChapter[] }>("admin/books/pages/finish"),
    },
    readers: {
      list: read<Empty, Reader[]>("admin/readers"),
      create: write<{ name: string; email: string; password: string }, string>("admin/readers/create"),
      update: write<Pick<Reader, "id" | "name" | "email" | "status"> & { password?: string }>("admin/readers/update"),
    },
    settings: {
      get: read<Empty, SiteSettings>("admin/settings"),
      update: write<Omit<SiteSettings, "currency">, SiteSettings>("admin/settings/update"),
    },
    orders: {
      books: read<Empty, { _id: Id<"books">; title: string; priceTzs: number }[]>("admin/orders/books"),
      createDemo: write<DemoOrder, AdminOrder>("admin/orders/demo"),
      importLedger: write<{ payments: DemoOrder[] }, { added: number }>("admin/orders/import"),
      setDemoStatus: write<OrderId & { status: "paid" | "refunded" }>("admin/orders/demo/status"),
      list: read<{ status?: AdminOrder["status"]; limit: number; offset?: number }, { items: AdminOrder[]; hasMore: boolean }>("admin/orders"),
      markPaid: write<OrderId & { paymentReference: string; receivedTzs: number }, Settlement>("admin/orders/paid"),
      refund: write<OrderId & { refundReference: string; reason: string; paymentReference?: string; receivedTzs?: number }, Settlement>("admin/orders/refund"),
      markFailed: write<OrderId>("admin/orders/failed"),
      grantAccess: write<BookId & { email: string; amountTzs: number; requestId: string }, Settlement & { reference: string }>("admin/orders/grant"),
    },
  },
};
