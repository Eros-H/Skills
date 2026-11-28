/**
 * Pointer drag-to-reorder for the type sections, modelled on Paseo's own
 * sortable list:
 *
 * - Starts on the primary button only after 6px of movement, so a click still
 *   collapses a section and the browser never draws an HTML5 drag ghost.
 * - Moves the dragged section on the vertical axis only, lifted in place, while
 *   its neighbours slide out of the way.
 * - Swallows the click that follows a drag's release, so dropping a section
 *   never also toggles it; Escape, blur and pointercancel abandon the drag.
 *
 * Web only: on iOS and Android `start` does nothing and the sections only fold.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Platform, type View } from "react-native";

import { dropIndex, siblingDropThresholds } from "../shared/catalog";

const ACTIVATION_DISTANCE_PX = 6;
// How long after a drop a press is still taken to be the drop's own click.
const RELEASE_GRACE_MS = 220;

export interface ActiveDrag {
  readonly id: string;
  readonly originalIndex: number;
  readonly targetIndex: number;
  readonly deltaY: number;
  readonly draggedHeight: number;
}

interface Box {
  id: string;
  top: number;
  height: number;
}

// The DOM surface react-native-web hands back, typed only as far as it is used.
interface DomNode {
  getBoundingClientRect?: () => { top: number; height: number };
}

interface PointerEventLike {
  button?: number;
  clientX: number;
  clientY: number;
  preventDefault?: () => void;
  stopPropagation?: () => void;
}

interface WindowLike {
  addEventListener(type: string, listener: (event: unknown) => void, capture?: boolean): void;
  removeEventListener(type: string, listener: (event: unknown) => void, capture?: boolean): void;
  document?: { body?: { style: { userSelect: string; cursor: string } } };
}

export interface SectionSortable {
  activeDrag: ActiveDrag | null;
  /** The ref callback for a section's outer view, which is what gets measured. */
  register: (id: string, node: View | null) => void;
  /** The `onPointerDown` of a section's header. */
  start: (id: string, event: unknown) => void;
  /** True for a moment after a drop, so the header's `onPress` can ignore it. */
  justDropped: () => boolean;
  /** Transform for the section at `index` while a drag is under way. */
  styleFor: (id: string, index: number) => object | null;
}

export function useSectionSortable({
  ids,
  gap,
  onReorder,
}: {
  /** The sections on screen, in order. */
  ids: readonly string[];
  /** The vertical space between sections, which a neighbour slides across too. */
  gap: number;
  onReorder: (id: string, targetIndex: number) => void;
}): SectionSortable {
  const [activeDrag, setActiveDrag] = useState<ActiveDrag | null>(null);
  const nodes = useRef(new Map<string, View>());
  const lastDropMs = useRef(0);
  const cleanup = useRef<(() => void) | null>(null);
  // Read by window listeners that outlive the render that attached them.
  const latest = useRef({ ids, onReorder });
  latest.current = { ids, onReorder };

  useEffect(() => () => cleanup.current?.(), []);

  const register = useCallback((id: string, node: View | null) => {
    if (node) nodes.current.set(id, node);
    else nodes.current.delete(id);
  }, []);

  const start = useCallback((id: string, raw: unknown) => {
    if (Platform.OS !== "web") return;
    if (latest.current.ids.length < 2) return;
    const down = ((raw as { nativeEvent?: PointerEventLike })?.nativeEvent ??
      raw) as PointerEventLike | null;
    if (!down || typeof down.clientX !== "number" || typeof down.clientY !== "number") return;
    if (typeof down.button === "number" && down.button !== 0) return;

    cleanup.current?.();
    const win = globalThis as unknown as WindowLike;
    const body = win.document?.body;
    const startX = down.clientX;
    const startY = down.clientY;
    let boxes: Box[] = [];
    let self: Box | undefined;
    let selfIndex = -1;
    let originalIndex = 0;
    let current: ActiveDrag | null = null;
    let saved = { userSelect: "", cursor: "" };

    const measure = () => {
      boxes = latest.current.ids.flatMap((sectionId) => {
        const node = nodes.current.get(sectionId) as unknown as DomNode | undefined;
        const rect = node?.getBoundingClientRect?.();
        return rect ? [{ id: sectionId, top: rect.top, height: rect.height }] : [];
      });
      selfIndex = boxes.findIndex((box) => box.id === id);
      self = selfIndex >= 0 ? boxes[selfIndex] : undefined;
      originalIndex = latest.current.ids.indexOf(id);
    };

    const onMove = (rawMove: unknown) => {
      const move = rawMove as PointerEventLike;
      if (current === null) {
        if (Math.hypot(move.clientX - startX, move.clientY - startY) < ACTIVATION_DISTANCE_PX) {
          return;
        }
        measure();
        if (!self) return finish(false);
        if (body) {
          saved = { userSelect: body.style.userSelect, cursor: body.style.cursor };
          body.style.userSelect = "none";
          body.style.cursor = "grabbing";
        }
      }
      move.preventDefault?.();
      const box = self as Box;
      const deltaY = move.clientY - startY;
      const thresholds = siblingDropThresholds(boxes, selfIndex);
      current = {
        id,
        originalIndex,
        targetIndex: dropIndex(thresholds, move.clientY),
        deltaY,
        draggedHeight: box.height,
      };
      setActiveDrag(current);
    };

    const swallowClick = (event: unknown) => {
      const click = event as PointerEventLike;
      click.preventDefault?.();
      click.stopPropagation?.();
    };

    const finish = (commit: boolean) => {
      win.removeEventListener("pointermove", onMove, true);
      win.removeEventListener("pointerup", onUp, true);
      win.removeEventListener("pointercancel", onCancel, true);
      win.removeEventListener("keydown", onKey, true);
      win.removeEventListener("blur", onCancel);
      cleanup.current = null;
      if (current === null) return;
      if (body) {
        body.style.userSelect = saved.userSelect;
        body.style.cursor = saved.cursor;
      }
      lastDropMs.current = Date.now();
      win.addEventListener("click", swallowClick, true);
      setTimeout(() => win.removeEventListener("click", swallowClick, true), 150);
      const dropped = current;
      current = null;
      setActiveDrag(null);
      if (commit && dropped.targetIndex !== dropped.originalIndex) {
        latest.current.onReorder(dropped.id, dropped.targetIndex);
      }
    };

    const onUp = () => finish(true);
    const onCancel = () => finish(false);
    const onKey = (event: unknown) => {
      if ((event as { key?: string })?.key === "Escape") finish(false);
    };

    win.addEventListener("pointermove", onMove, true);
    win.addEventListener("pointerup", onUp, true);
    win.addEventListener("pointercancel", onCancel, true);
    win.addEventListener("keydown", onKey, true);
    win.addEventListener("blur", onCancel);
    cleanup.current = () => finish(false);
  }, []);

  const justDropped = useCallback(() => Date.now() - lastDropMs.current < RELEASE_GRACE_MS, []);

  const styleFor = useCallback(
    (id: string, index: number): object | null => {
      if (!activeDrag) return null;
      if (activeDrag.id === id) {
        return {
          transform: [{ translateY: activeDrag.deltaY }, { scale: 1.02 }],
          zIndex: 30,
          position: "relative",
        };
      }
      const { originalIndex: from, targetIndex: to } = activeDrag;
      const shift = activeDrag.draggedHeight + gap;
      const offset =
        from < to && index > from && index <= to
          ? -shift
          : from > to && index >= to && index < from
            ? shift
            : 0;
      return {
        transform: [{ translateY: offset }],
        ...(Platform.OS === "web" ? { transition: "transform 180ms ease" } : null),
      };
    },
    [activeDrag, gap],
  );

  return { activeDrag, register, start, justDropped, styleFor };
}
