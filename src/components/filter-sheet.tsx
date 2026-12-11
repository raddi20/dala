"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { chipActiveClass, chipClass } from "@/components/ui";
import type { Lang } from "@/lib/i18n/lang";
import { uiText } from "@/lib/i18n/strings";

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * The Filters sheet on /listings and /shops (and the "Checked by" sheet on a shop page).
 *
 * The sheet sits inside the sticky results bar (position: sticky; z-index: 20), which is its own
 * stacking context. Its z-index 50 only counted inside that bar, so the bottom nav (z-index 40,
 * portalled to <body>) was painted on top of the sheet and covered the checkboxes and buttons on
 * short phones. While open, the layer moves to <body>, beside the nav, so 50 beats 40.
 *
 * Close and the scrim are buttons that close the <details> in place. They used to be links to the
 * current page, which reloaded it.
 */
export function FilterSheet({
  active,
  closeHref,
  children,
  lang = "en",
  label,
  closeLabel,
  summary,
  summaryClassName,
  detailsClassName = "filter-sheet shrink-0",
  tour,
}: {
  active: boolean;
  /** Fallback for browsers without JavaScript: a link that lands on the same page with the sheet closed. */
  closeHref: string;
  children: ReactNode;
  lang?: Lang;
  label?: string;
  closeLabel?: string;
  summary?: ReactNode;
  summaryClassName?: string;
  detailsClassName?: string;
  tour?: string;
}) {
  const detailsRef = useRef<HTMLDetailsElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  // false on the server and during hydration, true in the browser afterwards.
  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );

  useEffect(() => {
    if (!open) return;
    const details = detailsRef.current;
    const summaryEl = details?.querySelector<HTMLElement>(":scope > summary") ?? null;
    const root = document.documentElement;
    const previousOverflow = root.style.overflow;
    root.style.overflow = "hidden";
    closeRef.current?.focus({ preventScroll: true });

    const close = () => {
      if (details) details.open = false;
    };

    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        close();
        return;
      }
      if (event.key !== "Tab") return;
      const panel = panelRef.current;
      if (!panel) return;
      const items = [...panel.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null);
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      const current = document.activeElement;
      if (!panel.contains(current)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      } else if (event.shiftKey && current === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && current === last) {
        event.preventDefault();
        first.focus();
      }
    };

    // Following a link inside the sheet (Clear) closes it, so a client-side navigation never leaves it open.
    const onClick = (event: MouseEvent) => {
      const target = event.target as Element | null;
      if (target?.closest("a[href]") && panelRef.current?.contains(target)) close();
    };

    document.addEventListener("keydown", onKey);
    document.addEventListener("click", onClick);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("click", onClick);
      root.style.overflow = previousOverflow;
      summaryEl?.focus({ preventScroll: true });
    };
  }, [open]);

  const close = () => {
    if (detailsRef.current) detailsRef.current.open = false;
  };

  const title = label ?? uiText(lang, "filters");

  const layer = (
    <div className={`filter-sheet-layer${open ? " is-open" : ""}`}>
      <noscript>
        {/* Without JavaScript the buttons cannot close the sheet, so hide them and show the fallback links. */}
        <style>{".filter-sheet-close,button.filter-sheet-scrim{display:none!important}"}</style>
        <a className="filter-sheet-scrim" href={closeHref} aria-label={closeLabel ?? uiText(lang, "close_filters")} />
      </noscript>
      <button
        type="button"
        className="filter-sheet-scrim"
        aria-label={closeLabel ?? uiText(lang, "close_filters")}
        tabIndex={-1}
        onClick={close}
      />
      <div
        ref={panelRef}
        className="filter-sheet-panel"
        role="dialog"
        aria-modal={mounted ? true : undefined}
        aria-label={title}
      >
        <div className="filter-sheet-head mb-3 flex items-center justify-between gap-3">
          <h2 className="font-serif text-xl text-navy">{title}</h2>
          <button ref={closeRef} type="button" className="filter-sheet-close text-sm font-semibold text-gold-d" onClick={close}>
            {uiText(lang, "close")}
          </button>
          <noscript>
            <a href={closeHref} className="text-sm font-semibold text-gold-d">
              {uiText(lang, "close")}
            </a>
          </noscript>
        </div>
        <div className="filter-sheet-body">{children}</div>
      </div>
    </div>
  );

  return (
    <details
      ref={detailsRef}
      className={detailsClassName}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary data-tour={tour} className={summaryClassName ?? (active ? chipActiveClass : chipClass)}>
        {summary ?? (
          <span className="inline-flex items-center gap-1">
            {uiText(lang, "filters")}
            <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4 fill-current">
              <path d="M4 6h16v2H4V6zm3 5h10v2H7v-2zm2 5h6v2H9v-2z" />
            </svg>
          </span>
        )}
      </summary>
      {mounted ? createPortal(layer, document.body) : layer}
    </details>
  );
}
