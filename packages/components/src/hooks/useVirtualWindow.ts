import {
  type Dispatch,
  type RefObject,
  type SetStateAction,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

/** The attribute that tells the window which item an element renders. */
export const VIRTUAL_INDEX_ATTRIBUTE = "data-virtual-index";

/** Geometry of a list or grid, in CSS pixels. A list is a grid with one column. */
export type VirtualLayout = {
  readonly count: number;
  readonly columns: number;
  /** Height of a row that has not been measured yet. */
  readonly estimatedRowHeight: number;
  /** Heights of the rows that have been measured, by row index. */
  readonly rowHeights?: ReadonlyMap<number, number>;
  /** Vertical gap between two rows. */
  readonly gap?: number;
};

/** The part of the list that is on screen, in pixels from the top of its first row. */
export type VirtualViewport = { readonly top: number; readonly bottom: number };

/** A run of items to render, and the height of the space standing in for the rows before it. */
export type VirtualSegment = {
  readonly start: number;
  readonly end: number;
  readonly spaceBefore: number;
};

export type VirtualWindow = {
  readonly segments: readonly VirtualSegment[];
  readonly spaceAfter: number;
};

export type VirtualSlot =
  | { readonly kind: "item"; readonly index: number }
  | { readonly kind: "space"; readonly key: string; readonly height: number };

/** Rows rendered above and below the screen, so a short scroll never shows an empty gap. */
export const DEFAULT_OVERSCAN_ROWS = 3;

const rowSpan = (rowCount: number, from: number, to: number) => ({
  from: Math.max(0, Math.min(rowCount, from)),
  to: Math.max(0, Math.min(rowCount, to)),
});

/**
 * Which items to render for a viewport: the rows on screen plus `overscan` rows either side, and
 * the rows around `focusedIndex`, so the focused item stays in the document and Tab or Shift+Tab
 * finds the next item already rendered. Rows that are not rendered become spaces of their height.
 * The result changes only when a row enters or leaves the window.
 */
export const computeVirtualWindow = (
  layout: VirtualLayout,
  viewport: VirtualViewport,
  overscan: number,
  focusedIndex?: number
): VirtualWindow => {
  const { count, estimatedRowHeight, rowHeights, gap = 0 } = layout;
  const columns = Math.max(1, Math.floor(layout.columns));
  const rowCount = Math.ceil(Math.max(0, count) / columns);
  // offsets[row] is where a row starts; every row is followed by one gap.
  const offsets = [0];
  for (let row = 0; row < rowCount; row++) {
    offsets.push((offsets[row] ?? 0) + (rowHeights?.get(row) ?? estimatedRowHeight) + gap);
  }
  const offset = (row: number) => offsets[row] ?? 0;
  // The first row for which `isPast` holds, by binary search: once it holds, it holds for every
  // row after it, because the offsets only grow.
  const firstRow = (isPast: (row: number) => boolean) => {
    let low = 0;
    let high = rowCount;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (isPast(middle)) {
        high = middle;
      } else {
        low = middle + 1;
      }
    }
    return low;
  };
  const firstVisible = firstRow(row => offset(row + 1) - gap > viewport.top);
  const endVisible = firstRow(row => offset(row) >= viewport.bottom);

  const main = rowSpan(
    rowCount,
    firstVisible - overscan,
    Math.max(firstVisible, endVisible) + overscan
  );
  let spans = [main];
  if (focusedIndex !== undefined && focusedIndex >= 0 && focusedIndex < count) {
    const focusedRow = Math.floor(focusedIndex / columns);
    const around = rowSpan(rowCount, focusedRow - 1, focusedRow + 2);
    if (around.from <= main.to && around.to >= main.from) {
      spans = [{ from: Math.min(main.from, around.from), to: Math.max(main.to, around.to) }];
    } else {
      spans = around.from < main.from ? [around, main] : [main, around];
    }
  }

  const space = (from: number, to: number) => (to > from ? offset(to) - offset(from) - gap : 0);
  let previousEnd = 0;
  const segments = spans
    .filter(({ from, to }) => to > from)
    .map(({ from, to }) => {
      const segment = {
        start: from * columns,
        end: Math.min(count, to * columns),
        spaceBefore: space(previousEnd, from),
      };
      previousEnd = to;
      return segment;
    });
  return { segments, spaceAfter: space(previousEnd, rowCount) };
};

/**
 * Where the screen is, measured from the top of the list: the browser viewport, narrowed by
 * every scrolling or clipping ancestor. The page and a scrolling element are handled alike, so a
 * view whose scroller changes with the breakpoint needs no option for it.
 */
export const visibleSpan = (
  listTop: number,
  clips: readonly VirtualViewport[],
  viewportHeight: number
): VirtualViewport => {
  let top = 0;
  let bottom = viewportHeight;
  for (const clip of clips) {
    top = Math.max(top, clip.top);
    bottom = Math.min(bottom, clip.bottom);
  }
  return { top: top - listTop, bottom: Math.max(top, bottom) - listTop };
};

/** Every item, with no space: what a list renders below its threshold. */
export const fullWindow = (count: number): VirtualWindow => ({
  segments: count > 0 ? [{ start: 0, end: count, spaceBefore: 0 }] : [],
  spaceAfter: 0,
});

/** Items and spaces in document order, keyed so React keeps an item's element as the window moves. */
export const virtualSlots = ({ segments, spaceAfter }: VirtualWindow): VirtualSlot[] => {
  const slots: VirtualSlot[] = [];
  segments.forEach(({ start, end, spaceBefore }, segment) => {
    if (spaceBefore > 0) {
      slots.push({ kind: "space", key: `space-${segment}`, height: spaceBefore });
    }
    for (let index = start; index < end; index++) {
      slots.push({ kind: "item", index });
    }
  });
  if (spaceAfter > 0) {
    slots.push({ kind: "space", key: "space-end", height: spaceAfter });
  }
  return slots;
};

export type VirtualListItemProps = {
  readonly [VIRTUAL_INDEX_ATTRIBUTE]: number;
  readonly "aria-posinset": number;
  readonly "aria-setsize": number;
};

export type VirtualTableRowProps = {
  readonly [VIRTUAL_INDEX_ATTRIBUTE]: number;
  readonly "aria-rowindex": number;
};

/** What a windowed list item carries: its index, and its place in the whole list. */
export const virtualListItemProps = (index: number, count: number): VirtualListItemProps => ({
  [VIRTUAL_INDEX_ATTRIBUTE]: index,
  "aria-posinset": index + 1,
  "aria-setsize": count,
});

/** What a windowed table row carries: its index, and its place among all the table's rows. */
export const virtualTableRowProps = (index: number): VirtualTableRowProps => ({
  [VIRTUAL_INDEX_ATTRIBUTE]: index,
  "aria-rowindex": index + 1,
});

const sameWindow = (a: VirtualWindow, b: VirtualWindow) =>
  a.spaceAfter === b.spaceAfter &&
  a.segments.length === b.segments.length &&
  a.segments.every((segment, index) => {
    const other = b.segments[index];
    return (
      other !== undefined &&
      segment.start === other.start &&
      segment.end === other.end &&
      segment.spaceBefore === other.spaceBefore
    );
  });

// Between renders the item count can shrink; items past the end are never rendered.
const clampWindow = (window: VirtualWindow, count: number): VirtualWindow => ({
  segments: window.segments
    .filter(segment => segment.start < count)
    .map(segment => ({ ...segment, end: Math.min(segment.end, count) })),
  spaceAfter: window.spaceAfter,
});

export type VirtualWindowOptions = {
  readonly count: number;
  /** Off, every item renders as it would without a window. */
  readonly enabled: boolean;
  /** Height of a row before it is measured; rows are measured as soon as they render. */
  readonly estimatedRowHeight: number;
  /** A grid reads its column count from its CSS grid tracks. */
  readonly layout?: "list" | "grid";
  /** Columns of a grid before its tracks can be read. */
  readonly estimatedColumns?: number;
  readonly overscan?: number;
};

type Options = Required<VirtualWindowOptions>;

type Controller = {
  options: Options;
  list: HTMLElement | null;
  detach: (() => void) | undefined;
  clips: Element[];
  columns: number;
  gap: number;
  width: number;
  count: number;
  estimate: number | undefined;
  readonly rowHeights: Map<number, number>;
  current: VirtualWindow | undefined;
  readonly setWindow: Dispatch<SetStateAction<VirtualWindow>>;
};

const isClipping = (value: string) => value !== "" && value !== "visible";

// The ancestors that can cut the list off: scrolling elements, and elements that hide overflow.
const clippingAncestors = (list: Element): Element[] => {
  const clips: Element[] = [];
  const root = list.ownerDocument.documentElement;
  for (
    let element = list.parentElement;
    element && element !== root;
    element = element.parentElement
  ) {
    if (element !== list.ownerDocument.body && isClipping(getComputedStyle(element).overflowY)) {
      clips.push(element);
    }
  }
  return clips;
};

// The used track sizes of a laid-out grid, such as "236px 236px 236px". A grid that has not been
// laid out reports its template instead, and its columns are not known yet.
const gridColumns = (template: string): number | undefined => {
  const tracks = template.trim().split(/\s+/);
  if (!tracks.every(track => /^\d+(\.\d+)?px$/.test(track))) {
    return undefined;
  }
  const used = tracks.filter(track => Number.parseFloat(track) > 0).length;
  return used > 0 ? used : undefined;
};

const median = (values: readonly number[]): number | undefined =>
  values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)];

const measure = (controller: Controller, list: HTMLElement) => {
  const { options } = controller;
  const style = getComputedStyle(list);
  const columns =
    options.layout === "grid"
      ? (gridColumns(style.gridTemplateColumns) ?? options.estimatedColumns)
      : 1;
  const width = list.getBoundingClientRect().width;
  if (
    columns !== controller.columns ||
    width !== controller.width ||
    options.count !== controller.count
  ) {
    // Rows reflow at another width or column count, and move when the items change.
    controller.rowHeights.clear();
    controller.estimate = undefined;
    controller.columns = columns;
    controller.width = width;
    controller.count = options.count;
  }
  controller.gap = Number.parseFloat(style.rowGap) || 0;
  controller.clips = clippingAncestors(list);

  const measured = new Map<number, number>();
  for (const item of list.children) {
    const index = item.getAttribute(VIRTUAL_INDEX_ATTRIBUTE);
    const height = item.getBoundingClientRect().height;
    if (index !== null && height > 0) {
      const row = Math.floor(Number(index) / columns);
      measured.set(row, Math.max(measured.get(row) ?? 0, height));
    }
  }
  for (const [row, height] of measured) {
    controller.rowHeights.set(row, height);
  }
  // The typical row stands in for rows not seen yet; the median ignores a row that wraps.
  controller.estimate ??= median([...measured.values()]);
};

const update = (controller: Controller, list: HTMLElement) => {
  const { options } = controller;
  const view = list.ownerDocument.defaultView;
  const clips = controller.clips
    .map(clip => clip.getBoundingClientRect())
    // An ancestor with no size has not been laid out, and hides nothing yet.
    .filter(rect => rect.width > 0 || rect.height > 0);
  const viewport = visibleSpan(list.getBoundingClientRect().top, clips, view?.innerHeight ?? 0);

  const active = list.ownerDocument.activeElement;
  const focusedItem =
    active !== null && list.contains(active)
      ? active.closest(`[${VIRTUAL_INDEX_ATTRIBUTE}]`)
      : null;
  const focusedIndex =
    focusedItem?.parentElement === list
      ? Number(focusedItem.getAttribute(VIRTUAL_INDEX_ATTRIBUTE))
      : undefined;

  const next = computeVirtualWindow(
    {
      count: options.count,
      columns: controller.columns,
      estimatedRowHeight: controller.estimate ?? options.estimatedRowHeight,
      rowHeights: controller.rowHeights,
      gap: controller.gap,
    },
    viewport,
    options.overscan,
    focusedIndex
  );
  if (controller.current === undefined || !sameWindow(controller.current, next)) {
    controller.current = next;
    controller.setWindow(next);
  }
};

const attach = (controller: Controller, list: HTMLElement): (() => void) => {
  const view = list.ownerDocument.defaultView ?? window;
  let frame: number | undefined;
  let remeasure = false;
  const run = () => {
    frame = undefined;
    if (remeasure) {
      measure(controller, list);
    }
    remeasure = false;
    update(controller, list);
  };
  // Scroll and resize events come many times a frame; the window is worked out once per frame.
  // Without animation frames (a document that is never painted) the work is done at once.
  const requestFrame = view.requestAnimationFrame as typeof requestAnimationFrame | undefined;
  const schedule = (withMeasure: boolean) => {
    remeasure ||= withMeasure;
    if (requestFrame === undefined) {
      run();
    } else {
      frame ??= requestFrame.call(view, run);
    }
  };
  const onScroll = () => schedule(false);
  const onResize = () => schedule(true);
  // Focus can land on the last rendered row without scrolling; the rows after it render at once.
  const onFocusIn = () => update(controller, list);

  // Capturing on the window sees the page and every scrolling element, whichever one the list is in.
  view.addEventListener("scroll", onScroll, { capture: true, passive: true });
  view.addEventListener("resize", onResize);
  list.addEventListener("focusin", onFocusIn);
  // Not every environment has a ResizeObserver; the window's resize event still covers the page.
  const Observer = view.ResizeObserver as typeof ResizeObserver | undefined;
  const observer = Observer === undefined ? undefined : new Observer(onResize);
  observer?.observe(list);

  return () => {
    view.removeEventListener("scroll", onScroll, { capture: true });
    view.removeEventListener("resize", onResize);
    list.removeEventListener("focusin", onFocusIn);
    observer?.disconnect();
    if (frame !== undefined) {
      view.cancelAnimationFrame(frame);
      frame = undefined;
    }
  };
};

const resolveOptions = ({
  count,
  enabled,
  estimatedRowHeight,
  layout = "list",
  estimatedColumns = 1,
  overscan = DEFAULT_OVERSCAN_ROWS,
}: VirtualWindowOptions): Options => ({
  count,
  enabled,
  estimatedRowHeight,
  layout,
  estimatedColumns: layout === "grid" ? estimatedColumns : 1,
  overscan,
});

const initialWindow = (options: Options): VirtualWindow =>
  computeVirtualWindow(
    {
      count: options.count,
      columns: options.estimatedColumns,
      estimatedRowHeight: options.estimatedRowHeight,
    },
    { top: 0, bottom: typeof window === "undefined" ? 0 : window.innerHeight },
    options.overscan
  );

/**
 * Renders only the rows of a long list or grid that are on screen, plus a few either side.
 *
 * Put `ref` on the element whose children are the items, give each item element the attributes
 * of `virtualListItemProps` or `virtualTableRowProps`, and render `virtualSlots(window)`: items,
 * and spaces of the height of the rows they replace, so the scroll height is right before any
 * row below has been seen. Rows are measured as they render, so a row that wraps keeps its own
 * height. The window updates at most once a frame, and its state changes only when a row enters
 * or leaves it, never for a scroll that stays inside it. Scroll restoration stays the browser's.
 */
export const useVirtualWindow = <T extends HTMLElement>(
  props: VirtualWindowOptions
): {
  readonly ref: RefObject<T | null>;
  readonly isWindowed: boolean;
  readonly window: VirtualWindow;
} => {
  const options = resolveOptions(props);
  const ref = useRef<T | null>(null);
  const controllerRef = useRef<Controller | null>(null);
  const [state, setWindow] = useState<VirtualWindow>(() => initialWindow(options));

  // After every render, before paint: new items can change row heights, and the count or the
  // element can change. A window that differs re-renders before anything is shown.
  useLayoutEffect(() => {
    controllerRef.current ??= {
      options,
      list: null,
      detach: undefined,
      clips: [],
      columns: options.estimatedColumns,
      gap: 0,
      width: 0,
      count: options.count,
      estimate: undefined,
      rowHeights: new Map(),
      current: undefined,
      setWindow,
    };
    const controller = controllerRef.current;
    controller.options = options;
    controller.current = state;
    const list = options.enabled ? ref.current : null;
    if (list !== controller.list) {
      controller.detach?.();
      controller.list = list;
      controller.detach = list === null ? undefined : attach(controller, list);
    }
    if (list !== null) {
      measure(controller, list);
      update(controller, list);
    }
  }, [options, state, setWindow]);

  useLayoutEffect(
    () => () => {
      const controller = controllerRef.current;
      if (controller !== null) {
        controller.detach?.();
        controller.detach = undefined;
        controller.list = null;
      }
    },
    []
  );

  return {
    ref,
    isWindowed: options.enabled,
    window: options.enabled ? clampWindow(state, options.count) : fullWindow(options.count),
  };
};
