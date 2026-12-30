import type { AppView } from "./types";

/** The logo is Home; Back walks local tab history before leaving the domain. */
export function rememberDomainTab(stack: readonly AppView[], current: AppView, next: AppView): AppView[] {
  if (current === next) return [...stack];
  return [...stack, current].slice(-20);
}

export function popDomainTab(stack: readonly AppView[], current: AppView): { previous: AppView | null; stack: AppView[] } {
  const remaining = [...stack];
  while (remaining.length) {
    const previous = remaining.pop()!;
    if (previous !== current) return { previous, stack: remaining };
  }
  return { previous: null, stack: [] };
}
