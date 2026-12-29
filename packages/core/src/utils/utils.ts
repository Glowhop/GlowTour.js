import type { TargetResolver } from "../types";

export function ownerWindow(element?: Node | null): (Window & typeof globalThis) | null {
  return element?.ownerDocument?.defaultView ?? (typeof window === "undefined" ? null : window);
}

export function ownerDocument(element?: Node | null): Document | null {
  return element?.ownerDocument ?? (typeof document === "undefined" ? null : document);
}

export function isHTMLElement(value: unknown, context?: Node | null): value is HTMLElement {
  const HTMLElement = ownerWindow(context)?.HTMLElement ?? globalThis.HTMLElement;
  return typeof HTMLElement === "function" && value instanceof HTMLElement;
}

export function isElement(value: unknown, context?: Node | null): value is Element {
  const Element = ownerWindow(context)?.Element ?? globalThis.Element;
  return typeof Element === "function" && value instanceof Element;
}

export function isNode(value: unknown, context?: Node | null): value is Node {
  const Node = ownerWindow(context)?.Node ?? globalThis.Node;
  return typeof Node === "function" && value instanceof Node;
}

interface MeasuredBox {
  height: number;
  key: string;
  width: number;
}

const fixedBoxes = new WeakMap<Document, MeasuredBox>();

/**
 * The containing block of a `position: fixed` element, measured with a probe.
 *
 * It usually matches `documentElement.clientWidth`/`clientHeight`, but not on
 * a phone whose page is wider than `device-width`: the browser then grows the
 * layout viewport past the initial containing block so the page can be zoomed
 * out, and fixed elements follow the layout viewport while `clientWidth` stays
 * at the device width. No property reports that box on every engine, so an
 * invisible `inset: 0` element is measured instead — once per window size, so
 * the tracking loop does not mutate the DOM every frame.
 */
function fixedContainingBlock(document: Document, root: HTMLElement) {
  const view = document.defaultView;
  const key = `${root.clientWidth} ${root.clientHeight} ${view?.innerWidth} ${view?.innerHeight}`;
  const cached = fixedBoxes.get(document);
  if (cached?.key === key) return cached;
  const probe = document.createElement?.("div");
  if (!probe?.style) return null;
  probe.style.cssText =
    "position:fixed;top:0;right:0;bottom:0;left:0;visibility:hidden;pointer-events:none";
  root.appendChild(probe);
  const { height, width } = probe.getBoundingClientRect();
  probe.remove();
  if (!(width > 0 && height > 0)) return null;
  const box = { height, key, width };
  fixedBoxes.set(document, box);
  return box;
}

/**
 * The layout viewport, in CSS pixels — the box every `position: fixed` tour
 * element is sized and positioned against, and the frame that
 * `getBoundingClientRect()` reports coordinates in.
 *
 * Deliberately not `innerWidth`/`innerHeight`: those measure the *visual*
 * viewport on some engines, which on mobile shrinks and grows with the
 * browser's URL bar and pinch zoom, and on desktop includes the classic
 * scrollbar. Either gap skews the overlay's `viewBox` against its own
 * `100%`-sized box, and the default `preserveAspectRatio` then scales and
 * centres the backdrop — leaving undimmed bands and a cutout that no longer
 * lines up with its target.
 */
export function viewportDimensions(context?: Node | null) {
  const document = ownerDocument(context);
  const root = document?.documentElement;
  const width = root?.clientWidth;
  const height = root?.clientHeight;
  if (typeof width === "number" && width > 0 && typeof height === "number" && height > 0) {
    const fixed = document && root && fixedContainingBlock(document, root);
    return fixed ? { height: fixed.height, width: fixed.width } : { width, height };
  }

  const currentWindow = ownerWindow(context);
  return {
    width: currentWindow?.innerWidth ?? 1024,
    height: currentWindow?.innerHeight ?? 768,
  };
}

/**
 * The box the overlay `<svg>` is actually painted into, in CSS pixels.
 *
 * The overlay is `position: fixed` and sized to `100%`, and its `viewBox` has
 * to match that box exactly. Any mismatch makes the SVG scale its contents, and
 * `preserveAspectRatio` then either letterboxes the backdrop — the undimmed
 * bands mobile browsers show once a retracting URL bar moves the layout
 * viewport out of step with the initial containing block, which is what sizes
 * the element — or slices the cutout away from its target.
 *
 * Measuring the element sidesteps the question of which of the two each engine
 * resizes: whatever box it gave the overlay is the box the overlay draws in.
 * {@link viewportDimensions} stays the fallback for an element that has no box
 * yet — detached nodes, server-rendered markup, test doubles.
 */
export function paintedBoxDimensions(element?: Element | null) {
  const rect = element?.getBoundingClientRect?.();
  if (rect && rect.width > 0 && rect.height > 0) return { height: rect.height, width: rect.width };
  return viewportDimensions(element);
}

export function isInViewport(
  rect: { left: number; top: number; right: number; bottom: number },
  context?: Node | null,
) {
  const viewport = viewportDimensions(context);

  return (
    rect.left >= 0 &&
    rect.top >= 0 &&
    rect.right <= viewport.width &&
    rect.bottom <= viewport.height
  );
}

export function roundByDPR(value: number, context?: Node | null) {
  const dpr = ownerWindow(context)?.devicePixelRatio || 1;
  return Math.round(value * dpr) / dpr;
}

/** The only part of a `DOMRect` the cutout geometry reads. */
export type RectGeometry = Pick<DOMRect, "height" | "left" | "top" | "width">;

export function roundedRectPath(
  rect: RectGeometry,
  viewport: { width: number; height: number },
  options: { padding: number; radius: number },
  context?: Node | null,
  scrollTop = 0,
) {
  const top = rect.top + scrollTop;
  const padding = options.padding;
  const radius = options.radius;
  const x = roundByDPR(rect.left - padding, context);
  const y = roundByDPR(top - padding, context);
  const width = rect.width + padding * 2;
  const height = rect.height + padding * 2;
  const right = roundByDPR(rect.left + rect.width + padding, context);
  const bottom = roundByDPR(top + rect.height + padding, context);
  const corner = roundByDPR(Math.max(0, Math.min(radius, width / 2, height / 2)), context);

  return [
    `M0,0 H${roundByDPR(viewport.width, context)} V${roundByDPR(viewport.height, context)} H0 Z`,
    `M${x},${y + corner}`,
    `Q${x},${y} ${x + corner},${y}`,
    `H${right - corner}`,
    `Q${right},${y} ${right},${y + corner}`,
    `V${bottom - corner}`,
    `Q${right},${bottom} ${right - corner},${bottom}`,
    `H${x + corner}`,
    `Q${x},${bottom} ${x},${bottom - corner}`,
    "Z",
  ].join(" ");
}

/** Whether a target resolution is still pending, i.e. the resolver returned a promise. */
export function isPendingTarget(
  value: HTMLElement | null | Promise<HTMLElement | null>,
): value is Promise<HTMLElement | null> {
  return typeof (value as Promise<HTMLElement | null> | null)?.then === "function";
}

/**
 * Resolves a step's target. Deliberately not `async`: a selector or an element target settles
 * synchronously, and only a resolver that returns a promise hands back something to wait on.
 * Callers use {@link isPendingTarget} to tell the two apart, and a tour that has to wait says so.
 */
export function resolveTargetElement(
  target: TargetResolver,
  options: { readonly document?: Document; readonly signal: AbortSignal },
  path = "target",
): HTMLElement | null | Promise<HTMLElement | null> {
  const rootDocument = options.document;
  const validate = (element: HTMLElement | null) =>
    rootDocument ? validateTargetElement(element, rootDocument, path) : element;
  if (typeof target === "string") {
    return validate(
      rootDocument
        ? rootDocument.querySelector<HTMLElement>(target)
        : typeof document === "undefined"
          ? null
          : document.querySelector<HTMLElement>(target),
    );
  } else if (typeof target === "function") {
    const element = target({ signal: options.signal });
    return isPendingTarget(element) ? element.then(validate) : validate(element);
  }
  if (rootDocument) return validateTargetElement(target, rootDocument, path);
  return typeof HTMLElement !== "undefined" && target instanceof HTMLElement ? target : null;
}

function validateTargetElement(
  candidate: HTMLElement | null,
  rootDocument: Document,
  path: string,
): HTMLElement | null {
  if (candidate === null) return null;
  const HTMLElement = rootDocument.defaultView?.HTMLElement;
  if (
    typeof HTMLElement !== "function" ||
    !(candidate instanceof HTMLElement) ||
    candidate.ownerDocument !== rootDocument
  ) {
    throw new TypeError(
      `Invalid target: ${path} must resolve to an HTMLElement in the root document`,
    );
  }
  return candidate.isConnected ? candidate : null;
}
