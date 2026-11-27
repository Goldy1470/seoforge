"use client";

import { useEffect, useRef } from "react";

const keyFor = (changeId: string) => `rankra-preview-selection:${changeId}`;

/** Keeps an owner's explicit preview choices when checkout leaves and returns to this tab. */
export function PreviewSelectionCheckbox({ changeId }: { changeId: string }) {
  const checkboxRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const saved = window.sessionStorage.getItem(keyFor(changeId));
    if ((saved === "true" || saved === "false") && checkboxRef.current) checkboxRef.current.checked = saved === "true";
  }, [changeId]);

  return <label className="flex items-center gap-2 text-sm">
    <input
      type="checkbox"
      name="changeId"
      value={changeId}
      defaultChecked
      ref={checkboxRef}
      onChange={(event) => {
        window.sessionStorage.setItem(keyFor(changeId), String(event.target.checked));
      }}
    />
    Include this safe change
  </label>;
}
