import { useEffect } from "react";

const BLOCKED_KEYS = new Set(["s", "p", "c", "u"]);

function isEditing(target: EventTarget | null) {
  return target instanceof HTMLElement && Boolean(target.closest("input, textarea, [contenteditable], [role=dialog]"));
}

/** Discourages casual copying while keeping reader and payment inputs editable. */
export function useReaderGuard() {
  useEffect(() => {
    const block = (event: Event) => {
      if (!isEditing(event.target)) event.preventDefault();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      const mod = event.ctrlKey || event.metaKey;
      if ((mod && BLOCKED_KEYS.has(key) && !(key === "c" && isEditing(event.target))) || key === "printscreen") {
        event.preventDefault();
      }
    };
    document.addEventListener("contextmenu", block);
    document.addEventListener("copy", block);
    document.addEventListener("dragstart", block);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("contextmenu", block);
      document.removeEventListener("copy", block);
      document.removeEventListener("dragstart", block);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, []);
}
