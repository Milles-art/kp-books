import { useCallback, useEffect, useRef, useState } from "react";

type CapturePosition = () => (() => void) | undefined;

export function useReaderFullscreen(capturePosition: CapturePosition) {
  const [active, setActive] = useState(false);
  const wantsFullscreen = useRef(false);
  const ownsFullscreen = useRef(false);

  const enter = useCallback(() => {
    if (wantsFullscreen.current) return;
    wantsFullscreen.current = true;
    const root = document.documentElement;
    const restore = capturePosition();
    const show = () => {
      if (!wantsFullscreen.current) return;
      setActive(true);
      restore?.();
    };

    if (!document.fullscreenEnabled || document.fullscreenElement || !root.requestFullscreen) {
      show();
      return;
    }

    void root.requestFullscreen().then(() => {
      if (document.fullscreenElement === root) {
        if (!wantsFullscreen.current) {
          void document.exitFullscreen().catch(() => {});
          return;
        }
        ownsFullscreen.current = true;
      }
      show();
    }, show);
  }, [capturePosition]);

  const exit = useCallback(() => {
    if (!wantsFullscreen.current) return;
    wantsFullscreen.current = false;
    const restore = capturePosition();
    const hide = () => {
      if (wantsFullscreen.current) return;
      setActive(false);
      restore?.();
    };

    const exitNative = ownsFullscreen.current && document.fullscreenElement === document.documentElement;
    ownsFullscreen.current = false;
    if (exitNative) void document.exitFullscreen().then(hide, hide);
    else hide();
  }, [capturePosition]);

  useEffect(() => {
    const onFullscreenChange = () => {
      if (ownsFullscreen.current && document.fullscreenElement !== document.documentElement) exit();
    };
    const onEscape = (event: KeyboardEvent) => {
      if (!active || event.key !== "Escape" || event.defaultPrevented) return;
      if (event.target instanceof HTMLElement && event.target.closest("[role=dialog]")) return;
      event.preventDefault();
      exit();
    };
    document.addEventListener("fullscreenchange", onFullscreenChange);
    window.addEventListener("keydown", onEscape);
    return () => {
      document.removeEventListener("fullscreenchange", onFullscreenChange);
      window.removeEventListener("keydown", onEscape);
    };
  }, [active, exit]);

  useEffect(() => () => {
    wantsFullscreen.current = false;
    if (ownsFullscreen.current && document.fullscreenElement === document.documentElement) {
      void document.exitFullscreen().catch(() => {});
    }
    ownsFullscreen.current = false;
  }, []);

  return { active, enter, exit };
}
