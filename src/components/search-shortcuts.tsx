"use client";

import { useEffect } from "react";

export function SearchShortcuts({ inputId }: { inputId: string }) {
  useEffect(() => {
    let submitTimer: ReturnType<typeof setTimeout> | undefined;
    const getInput = () => document.getElementById(inputId) as HTMLInputElement | null;
    const submitSearch = (input: HTMLInputElement) => {
      window.clearTimeout(submitTimer);
      submitTimer = setTimeout(() => input.form?.requestSubmit(), 360);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const isTyping = target?.matches("input, textarea, select, [contenteditable='true']") ?? false;
      const input = getInput();
      if (!input) return;
      if (event.key === "/" && !isTyping) {
        event.preventDefault();
        input.focus();
      }
      if (event.key === "Escape" && document.activeElement === input) {
        input.value = "";
        input.blur();
        input.form?.requestSubmit();
      }
    };
    const handleInput = (event: Event) => {
      const input = event.target as HTMLInputElement | null;
      if (input?.id === inputId) submitSearch(input);
    };
    window.addEventListener("keydown", handleKeyDown);
    document.addEventListener("input", handleInput);
    return () => {
      window.clearTimeout(submitTimer);
      window.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("input", handleInput);
    };
  }, [inputId]);

  return null;
}
