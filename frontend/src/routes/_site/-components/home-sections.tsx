import { motion } from "motion/react";
import { BookOpenIcon, CoinsIcon, Layers3Icon, ShieldCheckIcon } from "lucide-react";

const MARQUEE = [
  "Digital only",
  "Pay any amount",
  "From TSh 1,000",
  "Made in Dar es Salaam",
  "Read on the web",
];

const STEPS = [
  { icon: BookOpenIcon, title: "Read the sample", text: "Every book opens with free sample pages. No payment needed." },
  { icon: CoinsIcon, title: "Pay any amount", text: "Start from TSh 1,000. The more you pay, the more pages open, in order from page one." },
  { icon: Layers3Icon, title: "Top up any time", text: "Pay again whenever you want more. Pages you have opened stay open for good." },
  { icon: ShieldCheckIcon, title: "Read online", text: "Books live in your KP Book library. Nothing to download, nothing to lose." },
];

export function Marquee() {
  const items = [...MARQUEE, ...MARQUEE];
  return (
    <section aria-label="KP Book highlights" className="overflow-hidden py-10">
      <div className="-rotate-2">
        <div className="scale-105 overflow-hidden bg-[#0a3d27] py-4 text-white">
          <motion.div
            className="flex w-max"
            animate={{ x: ["0%", "-50%"] }}
            transition={{ duration: 30, ease: "linear", repeat: Infinity }}
          >
            {items.map((text, i) => (
              <span
                key={i}
                className="flex items-center gap-6 px-6 font-display text-3xl whitespace-nowrap uppercase sm:text-5xl"
              >
                {text}
                <span className="size-3 rotate-45 bg-[#e3262f]" />
              </span>
            ))}
          </motion.div>
        </div>
      </div>
    </section>
  );
}

export function HowItWorks() {
  return (
    <section className="mx-auto max-w-[1400px] px-5 pt-24 sm:px-10">
      <div className="overflow-hidden rounded-[2rem] bg-primary p-8 text-primary-foreground sm:p-12">
        <p className="text-xs font-bold tracking-[0.25em] uppercase opacity-80">Section 03 / How it works</p>
        <h2 className="max-w-3xl pt-2 font-display text-5xl leading-[0.9] uppercase sm:text-7xl">
          You decide how much. The book opens with you.
        </h2>
        <div className="grid gap-4 pt-10 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map(({ icon: Icon, title, text }, i) => (
            <motion.div
              key={title}
              className="rounded-2xl bg-white/10 p-6 ring-1 ring-white/20 backdrop-blur"
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-60px" }}
              transition={{ duration: 0.5, delay: i * 0.1, ease: "easeOut" }}
            >
              <span className="font-display text-xl opacity-60">0{i + 1}</span>
              <Icon className="mt-4 size-7" />
              <h3 className="pt-3 font-display text-2xl uppercase">{title}</h3>
              <p className="pt-2 text-sm leading-6 opacity-85">{text}</p>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
}
