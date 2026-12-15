"use client";

import { useEffect, type RefObject } from "react";
import { Kbd } from "@astryxdesign/core/Kbd";
import { Search, X } from "lucide-react";

type Props = {
  inputRef: RefObject<HTMLInputElement | null>;
  value: string;
  mobileOpen: boolean;
  onChange: (value: string) => void;
  onClose: () => void;
};

export function CommandSearch({ inputRef, value, mobileOpen, onChange, onClose }: Props) {
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      const inEditable =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
      } else if (!inEditable && event.key === "/") {
        event.preventDefault();
        inputRef.current?.focus();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [inputRef]);

  return (
    <label className="calendar-search" data-mobile-open={mobileOpen}>
      <Search className="calendar-search-icon" aria-hidden="true" size={15} />
      <input
        id="calendar-search"
        ref={inputRef}
        type="search"
        aria-label="Görünümde etkinlik ara"
        placeholder="Etkinlik veya ekip ara…"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") onClose();
        }}
      />
      {value ? (
        <button
          type="button"
          className="calendar-search-clear"
          aria-label="Aramayı temizle"
          onClick={() => {
            onChange("");
            inputRef.current?.focus();
          }}
        >
          <X size={13} aria-hidden="true" />
        </button>
      ) : (
        <span className="calendar-search-kbd" aria-hidden="true">
          <Kbd keys="/" />
        </span>
      )}
    </label>
  );
}
