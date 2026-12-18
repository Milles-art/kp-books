import { Link } from "@tanstack/react-router";
import { MailIcon, MapPinIcon, PhoneIcon } from "lucide-react";
import { api } from "@/lib/api";
import { useQuery } from "@/lib/local-client";
import { site } from "@/lib/site.ts";

export default function SiteFooter() {
  const year = new Date().getFullYear();
  const settings = useQuery(api.settings, {});
  const tagline = settings?.tagline ?? site.tagline;
  const [firstLine, ...otherLines] = tagline.split(/(?<=\.)\s+/);
  const name = settings?.siteName ?? site.name;
  const contacts = [
    { icon: MailIcon, text: settings?.contactEmail ?? site.contact.email },
    { icon: PhoneIcon, text: settings?.contactPhone ?? site.contact.phone },
    { icon: MapPinIcon, text: settings?.location ?? site.contact.location },
  ];
  return (
    <footer className="mt-24 bg-[#0a3d27] text-white">
      <div className="mx-auto grid max-w-[1400px] gap-10 px-5 py-14 sm:px-10 md:grid-cols-[1.4fr_1fr_1fr]">
        <div>
          <p className="font-display text-5xl leading-[0.9] uppercase sm:text-6xl">
            {firstLine}
            {otherLines.length > 0 && <><br /><span className="text-[#ff5a5f]">{otherLines.join(" ")}</span></>}
          </p>
          <p className="max-w-sm pt-5 text-sm leading-6 text-white/70">
            {name} is the digital bookshelf of Kipanya. Books are read only
            inside the web app. No downloads, no delivery.
          </p>
        </div>
        <div>
          <p className="text-xs font-bold tracking-[0.25em] text-white/60 uppercase">Explore</p>
          <ul className="space-y-2 pt-4 text-sm">
            {site.nav.map((item) => (
              <li key={item.to}>
                <Link to={item.to} className="cursor-pointer text-white/85 hover:text-white">
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <p className="text-xs font-bold tracking-[0.25em] text-white/60 uppercase">Get in touch</p>
          <ul className="space-y-3 pt-4 text-sm text-white/85">
            {contacts.filter(({ text }) => text).map(({ icon: Icon, text }) => (
              <li key={text} className="flex items-center gap-2">
                <Icon className="size-4" /> {text}
              </li>
            ))}
          </ul>
        </div>
      </div>
      <div className="border-t border-white/10">
        <p className="mx-auto max-w-[1400px] px-5 py-5 text-xs text-white/60 sm:px-10">
          © {year} {name} by Kipanya. All rights reserved.
        </p>
      </div>
    </footer>
  );
}
