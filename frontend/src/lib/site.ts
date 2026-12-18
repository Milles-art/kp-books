import type { RoutePath } from "@/router.tsx";

type Site = {
  name: string;
  tagline: string;
  description: string;
  contact: { email: string; phone: string; location: string };
  nav: Array<{ label: string; to: RoutePath }>;
};

export const site: Site = {
  name: "KP Book",
  tagline: "Read the culture. Live the story.",
  description:
    "Digital books from Dar es Salaam. Read online, pay any amount from TSh 1,000 and open pages as you go.",
  contact: {
    email: "hello@kpwear.co.tz",
    phone: "0757 829 130",
    location: "Dar es Salaam, Tanzania",
  },
  nav: [
    { label: "Home", to: "/" },
    { label: "Books", to: "/books" },
    { label: "Authors", to: "/authors" },
    { label: "My Library", to: "/library" },
    { label: "Saved", to: "/wishlist" },
  ],
};
