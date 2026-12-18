import type { LucideIcon } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button.tsx";
import { SignInButton } from "@/components/ui/signin.tsx";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty.tsx";

/** Empty or signed-out state for My Library and Saved. */
export default function ShelfEmpty({
  icon: Icon,
  title,
  text,
  signIn = false,
}: {
  icon: LucideIcon;
  title: string;
  text: string;
  signIn?: boolean;
}) {
  return (
    <Empty className="mt-10 rounded-3xl border border-dashed border-border py-16">
      <EmptyHeader>
        <EmptyMedia variant="icon"><Icon /></EmptyMedia>
        <EmptyTitle className="font-display text-3xl uppercase">{title}</EmptyTitle>
        <EmptyDescription>{text}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        {signIn ? (
          <SignInButton variant="pill" size="xl" />
        ) : (
          <Button variant="pill" size="xl" nativeButton={false} render={<Link to="/books" />}>
            Browse the shelf
          </Button>
        )}
      </EmptyContent>
    </Empty>
  );
}
