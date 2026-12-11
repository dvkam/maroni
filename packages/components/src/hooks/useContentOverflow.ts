import { useCallback, useState } from "react";

/**
 * Whether the content of a scrolling element is taller than the element, so that part of it
 * is out of view until it is scrolled. Pass `ref` to the element. It is checked again whenever
 * the element or its first children change size, such as when the text in it changes.
 */
export const useContentOverflow = () => {
  const [overflows, setOverflows] = useState(false);

  const ref = useCallback((element: HTMLElement | null) => {
    if (element === null) {
      return undefined;
    }
    const check = () => setOverflows(element.scrollHeight > element.clientHeight);
    check();
    // Without a ResizeObserver the first check stands.
    const Observer = globalThis.ResizeObserver as typeof ResizeObserver | undefined;
    if (Observer === undefined) {
      return undefined;
    }
    const observer = new Observer(check);
    observer.observe(element);
    for (const child of element.children) {
      observer.observe(child);
    }
    return () => observer.disconnect();
  }, []);

  return { ref, overflows };
};
