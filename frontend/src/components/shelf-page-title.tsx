/** Page title block shared by the reader's personal pages (My Library, Saved). */
export default function ShelfPageTitle({
  eyebrow,
  title,
  children,
}: {
  eyebrow: string;
  title: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <p className="text-xs font-bold tracking-[0.25em] text-primary uppercase">{eyebrow}</p>
        <h1 className="pt-2 font-display text-6xl leading-[0.9] uppercase sm:text-8xl">{title}</h1>
      </div>
      {children}
    </div>
  );
}
