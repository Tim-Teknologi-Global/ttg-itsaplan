import { useCallback, useRef, useState } from 'react';

export function usePlannerCardHeights() {
  const [heights, setHeights] = useState(new Map<string, number>());
  const observer = useRef<ResizeObserver | null>(null);
  const measureCard = useCallback((node: HTMLDivElement | null) => {
    if (!node || typeof ResizeObserver === 'undefined') return;
    observer.current ??= new ResizeObserver((entries) => {
      const sizes = entries.map(({ target }) => {
        const card = target as HTMLDivElement;
        return [card.dataset.plannerCard!, card.offsetHeight] as const;
      });
      setHeights((current) => {
        if (sizes.every(([key, height]) => current.get(key) === height)) return current;
        return new Map([...current, ...sizes]);
      });
    });
    const key = node.dataset.plannerCard!;
    const resize = observer.current;
    resize.observe(node);
    return () => {
      resize.unobserve(node);
      setHeights((current) => {
        if (!current.has(key)) return current;
        const next = new Map(current);
        next.delete(key);
        return next;
      });
    };
  }, []);
  return { heights, measureCard };
}
