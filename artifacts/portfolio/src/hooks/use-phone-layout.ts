import { useSyncExternalStore } from "react";

/** Phones, upright or sideways. A narrow desktop window gets the same layout. */
export const PHONE_QUERY = "(max-width: 700px), (pointer: coarse) and (max-height: 520px)";

const subscribe = (onChange: () => void) => {
  const query = window.matchMedia(PHONE_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
};

export const usePhoneLayout = () =>
  useSyncExternalStore(subscribe, () => window.matchMedia(PHONE_QUERY).matches, () => false);
