import { Link } from "@tanstack/react-router";
import { motion } from "motion/react";
import { ArrowRightIcon } from "lucide-react";
import { Button } from "@/components/ui/button.tsx";
import type { PublicBook } from "@/components/book-card.tsx";

const FAN = [
  { left: "23%", z: 1, rotate: -8 },
  { left: "50%", z: 3, rotate: 0 },
  { left: "77%", z: 1, rotate: 8 },
];

export default function Hero({ books }: { books: PublicBook[] }) {
  const fanned = books.filter((b) => b.coverUrl).slice(0, 3);
  return (
    <section className="relative overflow-hidden">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 mx-auto grid max-w-[1400px] grid-cols-4 px-5 sm:px-10"
      >
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="border-l border-border/60 last:border-r" />
        ))}
      </div>
      <div className="relative mx-auto grid max-w-[1400px] items-center gap-10 px-5 pt-10 pb-16 sm:px-10 lg:grid-cols-[1.15fr_1fr] lg:pt-16">
        <div>
          <p className="flex items-center gap-2 text-[11px] font-bold tracking-[0.25em] text-muted-foreground uppercase">
            <span className="size-2 rounded-full bg-primary" />
            KP Book / Digital shelf
          </p>
          <h1 className="pt-6 font-display text-[clamp(3.6rem,10vw,9.5rem)] leading-[0.92] text-balance uppercase sm:leading-[0.85]">
            Read<span className="text-primary"> culture.</span>
            <br />
            Pay your<span className="text-[#0a3d27] dark:text-[#7fd1a6]"> way.</span>
          </h1>
          <p className="max-w-md pt-6 text-base leading-7 text-muted-foreground sm:text-lg">
            Stories, satire and picture books from Kipanya and friends. Pay any
            amount from TSh 1,000 and open pages as you go.
          </p>
          <div className="flex flex-wrap gap-3 pt-8">
            <Button variant="pill" size="xl" nativeButton={false} render={<Link to="/books" />}>
              Browse the shelf <ArrowRightIcon />
            </Button>
            <Button variant="forest" size="xl" nativeButton={false} render={<Link to="/authors" />}>
              Meet the authors
            </Button>
          </div>
        </div>
        <div className="relative mx-auto h-[380px] w-full max-w-[480px] overflow-x-clip sm:h-[520px] lg:overflow-visible">
          <div className="absolute inset-10 rounded-full bg-primary/15 blur-3xl" />
          {fanned.map((book, i) => {
            const pos = FAN[i];
            return (
              <motion.div
                key={book._id}
                className="absolute top-1/2 w-[46%]"
                style={{ left: pos.left, zIndex: pos.z, x: "-50%", y: "-44%" }}
                initial={{ rotate: 0 }}
                animate={{ rotate: pos.rotate }}
                transition={{ duration: 0.8, delay: 0.15 * i, ease: [0.22, 1, 0.36, 1] as const }}
              >
                <Link
                  to="/books/$slug"
                  params={{ slug: book.slug }}
                  className="block cursor-pointer overflow-hidden rounded-2xl shadow-[0_30px_50px_-20px_rgba(0,0,0,0.55)] ring-1 ring-black/10 transition-transform hover:-translate-y-2"
                >
                  <img
                    src={book.coverUrl ?? ""}
                    alt={`${book.title} cover`}
                    className="aspect-[2/3] w-full object-cover"
                  />
                </Link>
              </motion.div>
            );
          })}
          <div className="absolute right-0 bottom-4 z-10 grid size-24 place-items-center rounded-full bg-primary text-center font-display text-sm leading-tight text-primary-foreground uppercase shadow-lg sm:size-28">
            From
            <br />
            TSh 1,000
          </div>
        </div>
      </div>
    </section>
  );
}
