import { useCallback, useEffect, useState } from "react";
import { SECTIONS, type SectionKey } from "@/data/planets";

/** What a phone visitor has opened over the planets. */
export type PhonePageKey = "all-projects" | SectionKey;

const PREFIX = "#view/";
const isPage = (value: unknown): value is PhonePageKey =>
  value === "all-projects" || SECTIONS.some(s => s.section === value);
const fromState = () => (isPage(history.state?.view) ? (history.state.view as PhonePageKey) : null);

/**
 * Each opened page is a real history entry, so the phone's back button or
 * gesture returns to the planets just like the on-screen one.
 */
export function usePhonePage() {
  const [page, setPage] = useState<PhonePageKey | null>(fromState);

  const open = useCallback((key: PhonePageKey) => {
    history.pushState({ ...history.state, view: key }, "", `${PREFIX}${key}`);
    setPage(key);
  }, []);

  const close = useCallback(() => {
    if (history.state?.view) history.back();
    else setPage(null);
  }, []);

  useEffect(() => {
    // Arriving on a shared link: put the home page behind it so "Back" stays here.
    const { hash, pathname, search } = window.location;
    const linked = hash.startsWith(PREFIX) ? hash.slice(PREFIX.length) : "";
    if (isPage(linked) && !history.state?.view) {
      history.replaceState(history.state, "", pathname + search);
      open(linked);
    }
    const onPop = () => setPage(fromState());
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [open]);

  return { page, open, close };
}
