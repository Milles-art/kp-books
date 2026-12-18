import { useForm, useWatch, type Control, type FieldPath } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery } from "@/lib/local-client";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button.tsx";
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form.tsx";
import { Input } from "@/components/ui/input.tsx";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select.tsx";
import { Spinner } from "@/components/ui/spinner.tsx";
import { Switch } from "@/components/ui/switch.tsx";
import { Textarea } from "@/components/ui/textarea.tsx";
import { formatTsh } from "@/lib/format.ts";
import { bookFormSchema, type BookFormInput, type BookFormValues } from "../-lib/book-form.ts";

type TextName = "title" | "subtitle" | "genre" | "language" | "sampleTitle";
type NumberName = "publishedYear" | "priceTzs" | "minPaymentTzs" | "samplePages" | "blockSize" | "pageCount";
type SwitchName = "published" | "featured" | "isNew";

function TextField({ control, name, label, placeholder }: { control: Control<BookFormInput, unknown, BookFormValues>; name: TextName; label: string; placeholder?: string }) {
  return (
    <FormField
      control={control}
      name={name}
      render={({ field }) => (
        <FormItem>
          <FormLabel>{label}</FormLabel>
          <FormControl><Input placeholder={placeholder} {...field} /></FormControl>
          <FormMessage />
        </FormItem>
      )}
    />
  );
}

function NumberField({ control, name, label, hint, disabled }: { control: Control<BookFormInput, unknown, BookFormValues>; name: NumberName; label: string; hint?: string; disabled?: boolean }) {
  return (
    <FormField
      control={control}
      name={name as FieldPath<BookFormInput>}
      render={({ field }) => (
        <FormItem>
          <FormLabel>{label}</FormLabel>
          <FormControl>
            <Input
              type="number"
              inputMode="numeric"
              disabled={disabled}
              name={field.name}
              ref={field.ref}
              onBlur={field.onBlur}
              value={String(field.value ?? "")}
              onChange={(e) => field.onChange(e.target.value)}
            />
          </FormControl>
          {hint && <FormDescription>{hint}</FormDescription>}
          <FormMessage />
        </FormItem>
      )}
    />
  );
}

function SwitchField({ control, name, label }: { control: Control<BookFormInput, unknown, BookFormValues>; name: SwitchName; label: string }) {
  return (
    <FormField
      control={control}
      name={name}
      render={({ field }) => (
        <FormItem className="flex items-center justify-between gap-4 rounded-xl border border-border/60 px-4 py-3">
          <FormLabel>{label}</FormLabel>
          <FormControl>
            <Switch checked={field.value} onCheckedChange={field.onChange} />
          </FormControl>
        </FormItem>
      )}
    />
  );
}

function PricingPreview({ control }: { control: Control<BookFormInput, unknown, BookFormValues> }) {
  const [price, min, sample, block, pages] = useWatch({
    control,
    name: ["priceTzs", "minPaymentTzs", "samplePages", "blockSize", "pageCount"],
  });
  const p = Number(price), m = Number(min), s = Number(sample), b = Number(block), n = Number(pages);
  if (![p, m, s, b, n].every((x) => Number.isFinite(x) && x > 0) || p < m) return null;
  const paid = Math.max(0, n - s);
  const blocks = Math.ceil(paid / b);
  const perBlock = blocks ? Math.round(p / blocks) : 0;
  return (
    <p className="rounded-xl bg-accent p-4 text-sm text-accent-foreground">
      Readers get {Math.min(s, n)} free pages. The other {paid} pages open in {blocks} blocks of {b},
      about {formatTsh(perBlock)} per block. A {formatTsh(m)} payment opens about {perBlock ? Math.floor(m / perBlock) * b : 0} pages.
    </p>
  );
}

export default function BookForm({
  defaultValues,
  pagesLocked,
  termsLocked = false,
  submitLabel,
  onSubmit,
}: {
  defaultValues: BookFormValues;
  pagesLocked: boolean;
  termsLocked?: boolean;
  submitLabel: string;
  onSubmit: (values: BookFormValues) => Promise<void>;
}) {
  const authors = useQuery(api.admin.authors.list, {});
  const form = useForm<BookFormInput, unknown, BookFormValues>({
    resolver: zodResolver(bookFormSchema),
    defaultValues,
  });
  const authorItems = Object.fromEntries((authors ?? []).map((a) => [a._id, a.name]));

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-8">
        <section className="space-y-4">
          <h2 className="font-display text-2xl uppercase">Details</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField control={form.control} name="title" label="Title" placeholder="Mtaa wa Kazi" />
            <TextField control={form.control} name="subtitle" label="Subtitle" placeholder="Masimulizi ya Dar" />
            <FormField
              control={form.control}
              name="authorId"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Author</FormLabel>
                  <Select items={authorItems} value={field.value} onValueChange={(v) => { if (v) field.onChange(v); }}>
                    <FormControl>
                      <SelectTrigger className="w-full"><SelectValue placeholder="Pick an author" /></SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {(authors ?? []).map((a) => <SelectItem key={a._id} value={a._id}>{a.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />
            <NumberField control={form.control} name="publishedYear" label="Year" />
            <TextField control={form.control} name="genre" label="Genre" placeholder="Fiction" />
            <TextField control={form.control} name="language" label="Language" placeholder="Kiswahili" />
          </div>
          <FormField
            control={form.control}
            name="blurb"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Short blurb</FormLabel>
                <FormControl><Textarea rows={2} placeholder="One street in Dar es Salaam, twelve people..." {...field} /></FormControl>
                <FormDescription>Shown on book cards.</FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="description"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Full description</FormLabel>
                <FormControl><Textarea rows={4} {...field} /></FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        </section>

        <section className="space-y-4">
          <h2 className="font-display text-2xl uppercase">Pricing and pages</h2>
          {termsLocked && (
            <p className="rounded-xl bg-secondary p-3 text-sm text-muted-foreground">
              This edition has pending orders or reader access. Its existing terms must be retained. Create a new book record for a different edition or price.
            </p>
          )}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <NumberField control={form.control} name="priceTzs" label="Full price (TSh)" hint="Opens the whole book" disabled={termsLocked} />
            <NumberField control={form.control} name="minPaymentTzs" label="Minimum payment (TSh)" disabled={termsLocked} />
            <NumberField control={form.control} name="pageCount" label="Page count" disabled={pagesLocked || termsLocked} hint={pagesLocked ? "Set by the uploaded PDF" : undefined} />
            <NumberField control={form.control} name="samplePages" label="Free sample pages" disabled={termsLocked} />
            <NumberField control={form.control} name="blockSize" label="Pages per block" hint="Pages open in groups of this size" disabled={termsLocked} />
            <TextField control={form.control} name="sampleTitle" label="Sample title" placeholder="Chapter One" />
          </div>
          <PricingPreview control={form.control} />
        </section>

        <section className="space-y-3">
          <h2 className="font-display text-2xl uppercase">Visibility</h2>
          <div className="grid gap-3 sm:grid-cols-3">
            <SwitchField control={form.control} name="published" label="Published" />
            <SwitchField control={form.control} name="featured" label="Featured on home" />
            <SwitchField control={form.control} name="isNew" label="New badge" />
          </div>
        </section>

        <Button type="submit" variant="pill" size="xl" disabled={form.formState.isSubmitting}>
          {form.formState.isSubmitting && <Spinner />} {submitLabel}
        </Button>
      </form>
    </Form>
  );
}
