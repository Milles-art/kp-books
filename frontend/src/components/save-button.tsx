import { useLocalAuth, useMutation, useQuery } from "@/lib/local-client";
import { HeartIcon } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import type { Id } from "@/lib/models";
import { useAuth } from "@/hooks/use-auth.ts";
import { errorMessage } from "@/lib/errors.ts";
import { cn } from "@/lib/utils.ts";

/** Heart toggle that saves a book to the reader's Saved list. */
export default function SaveButton({
  bookId,
  className,
  withLabel = false,
}: {
  bookId: Id<"books">;
  className?: string;
  withLabel?: boolean;
}) {
  const { user } = useAuth();
  const { isAuthenticated } = useLocalAuth();
  // One shared subscription for every heart on the page (Convex dedupes identical queries).
  const savedIds = useQuery(api.saved.mySavedIds, isAuthenticated ? {} : "skip");
  const toggle = useMutation(api.saved.toggle);
  const saved = savedIds?.includes(bookId) ?? false;

  const onClick = async (event: React.MouseEvent) => {
    // Cards are links; the heart must not open the book.
    event.preventDefault();
    event.stopPropagation();
    if (!user) {
      window.location.href = `/auth/sign-in?returnTo=${encodeURIComponent(window.location.pathname)}`;
      return;
    }
    try {
      const nowSaved = await toggle({ bookId });
      toast.success(nowSaved ? "Saved for later" : "Removed from Saved");
    } catch (e) {
      toast.error(errorMessage(e, "Could not update Saved"));
    }
  };

  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={saved}
      aria-label={saved ? "Remove from Saved" : "Save for later"}
      className={cn(
        "inline-flex cursor-pointer items-center justify-center gap-2 rounded-full transition-all active:scale-90",
        withLabel ? "h-12 px-5 text-sm font-bold tracking-wider uppercase" : "size-10",
        className,
      )}
    >
      <HeartIcon className={cn("size-5 transition-colors", saved && "fill-primary text-primary")} />
      {withLabel && (saved ? "Saved" : "Save")}
    </button>
  );
}
