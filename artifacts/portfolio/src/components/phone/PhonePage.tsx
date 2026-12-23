import { useEffect, useRef, type CSSProperties, type ReactNode, type Ref } from "react";
import { useProjectDetail } from "@/components/projects/ProjectDetailContext";

interface Props {
  label: string;
  onBack: () => void;
  children: ReactNode;
  /** Shown beside the back button. */
  note?: string;
  /** Stays under the back button while the page scrolls. */
  bar?: ReactNode;
  style?: CSSProperties;
  pageRef?: Ref<HTMLDivElement>;
}

/** A full page that grows out of a planet, with a way back. */
export function PhonePage({ label, onBack, children, note, bar, style, pageRef }: Props) {
  const { activeSlug } = useProjectDetail();
  const titleRef = useRef<HTMLDivElement>(null);

  // The planets underneath keep their place while this is open.
  useEffect(() => {
    const root = document.documentElement;
    root.classList.add("page-open");
    titleRef.current?.focus({ preventScroll: true });
    return () => root.classList.remove("page-open");
  }, []);

  useEffect(() => {
    // With a project open on top, Escape belongs to that panel.
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !activeSlug) onBack(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activeSlug, onBack]);

  return (
    <div ref={pageRef} className="phone-page" style={style} role="dialog" aria-label={label}>
      <header ref={titleRef} className="phone-page-head" tabIndex={-1}>
        <div className="phone-page-bar">
          <button type="button" className="phone-back" onClick={onBack}>← Back</button>
          {note && <span className="phone-page-note">{note}</span>}
        </div>
        {bar}
      </header>
      {children}
    </div>
  );
}
