import { useState, type KeyboardEvent } from "react";

// Keep focus in the input while navigating either links or action buttons.
export function usePageSearch(count: number) {
  const [cursor, setCursor] = useState(0);
  const active = cursor < count ? cursor : 0;
  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (!count || event.nativeEvent.isComposing) return;
    const list = document.getElementById(event.currentTarget.getAttribute("aria-controls")!);
    if (!list) return;
    const results = list.querySelectorAll<HTMLElement>('[role="option"]');
    if (event.key === "Enter") {
      event.preventDefault();
      results[active]?.click();
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const next = (active + (event.key === "ArrowDown" ? 1 : -1) + count) % count;
      setCursor(next);
      results[next]?.scrollIntoView({block:"nearest"});
    }
  }
  return {
    reset: () => setCursor(0),
    input: {
      role: "combobox", "aria-expanded": true, "aria-controls": "page-options",
      "aria-activedescendant": count ? "page-option-" + active : undefined, onKeyDown,
    },
    option: (i:number) => ({
      role: "option", id:"page-option-" + i, "aria-selected": i === active, tabIndex:-1,
    }),
  };
}
