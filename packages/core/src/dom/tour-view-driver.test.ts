import { afterEach, beforeEach, describe, test } from "bun:test";
import assert from "node:assert/strict";
import { WorkflowBuilder } from "../builder";
import { ActiveStep } from "../runtime/active-step";
import { TourController } from "../runtime/tour-controller";
import { DomTourViewDriver, type TourViewCommands } from "./tour-view-driver";

type Listener = (event: MockEvent) => void;
type Rect = { left: number; top: number; width: number; height: number };

interface MockAnimation {
  cancelled: boolean;
  committed: boolean;
  finished: Promise<void>;
  keyframes: Keyframe[] | PropertyIndexedKeyframes;
  options?: number | KeyframeAnimationOptions;
  reject(error: Error): void;
  resolve(): void;
  target: MockElement;
}

class MockEvent {
  defaultPrevented = false;
  target: MockNode | null = null;
  constructor(
    readonly type: string,
    init: Partial<MockEvent> = {},
  ) {
    Object.assign(this, init);
  }
  preventDefault() {
    this.defaultPrevented = true;
  }
  composedPath(): MockNode[] {
    const path: MockNode[] = [];
    let node: MockNode | null = this.target;
    while (node) {
      path.push(node);
      node = node.parent;
    }
    return path;
  }
}
class MockKeyboardEvent extends MockEvent {
  altKey = false;
  ctrlKey = false;
  isComposing = false;
  key = "";
  metaKey = false;
  shiftKey = false;
  constructor(type: string, init: Partial<MockKeyboardEvent> = {}) {
    super(type);
    Object.assign(this, init);
  }
}
class MockEventTarget {
  readonly listeners = new Map<string, Set<Listener>>();
  addEventListener(type: string, listener: Listener) {
    const listeners = this.listeners.get(type) ?? new Set<Listener>();
    listeners.add(listener);
    this.listeners.set(type, listeners);
  }
  removeEventListener(type: string, listener: Listener) {
    this.listeners.get(type)?.delete(listener);
  }
  dispatchEvent(event: MockEvent) {
    event.target ??= this instanceof MockNode ? this : null;
    for (const listener of this.listeners.get(event.type) ?? []) listener(event);
    if (this instanceof MockNode && this.parent) this.parent.dispatchEvent(event);
    return !event.defaultPrevented;
  }
}
class MockNode extends MockEventTarget {
  parent: MockElement | null = null;
}
class MockStyle {
  readonly values = new Map<string, string>();
  get transform() {
    return this.values.get("transform") ?? "";
  }
  getPropertyPriority() {
    return "";
  }
  getPropertyValue(name: string) {
    return this.values.get(name) ?? "";
  }
  removeProperty(name: string) {
    this.values.delete(name);
  }
  setProperty(name: string, value: string, _priority = "") {
    this.values.set(name, value);
  }
}
class MockElement extends MockNode {
  disabled = false;
  display = "block";
  hidden = false;
  visibility = "visible";
  readonly attributes = new Map<string, string>();
  readonly children: MockElement[] = [];
  readonly style = new MockStyle();
  isConnected = true;
  private rect: Rect = { height: 0, left: 0, top: 0, width: 0 };
  constructor(readonly tagName: string) {
    super();
  }
  get ownerDocument() {
    return document;
  }
  get parentElement() {
    return this.parent;
  }
  append(...children: MockElement[]) {
    for (const child of children) {
      if (child.parent) {
        const index = child.parent.children.indexOf(child);
        if (index >= 0) child.parent.children.splice(index, 1);
      }
      child.parent = this;
      this.children.push(child);
    }
  }
  contains(node: MockNode): boolean {
    return node === this || this.children.some((child) => child.contains(node));
  }
  closest(selector: string): MockElement | null {
    const trigger = ["advance", "previous", "back", "cancel"].some(
      (direction) =>
        selector.includes(`data-glow-tour-${direction}-trigger`) &&
        this.hasAttribute(`data-glow-tour-${direction}-trigger`),
    );
    if (trigger) return this;
    if (selector.includes("data-glow-tour-root") && this.hasAttribute("data-glow-tour-root"))
      return this;
    const match =
      (selector.includes("[hidden]") && this.hasAttribute("hidden")) ||
      (selector.includes("[inert]") && this.hasAttribute("inert")) ||
      (selector.includes("[aria-hidden='true']") && this.getAttribute("aria-hidden") === "true");
    return match ? this : (this.parent?.closest(selector) ?? null);
  }
  blur() {
    if (document.activeElement === this) document.activeElement = null;
  }
  focus() {
    if (this.closest("[hidden], [inert], [aria-hidden='true']")) return;
    document.activeElement = this;
    document.dispatchEvent(new MockEvent("focusin", { target: this }));
  }
  getAttribute(name: string) {
    return this.attributes.get(name) ?? null;
  }
  getBoundingClientRect() {
    return {
      ...this.rect,
      bottom: this.rect.top + this.rect.height,
      right: this.rect.left + this.rect.width,
      x: this.rect.left,
      y: this.rect.top,
      toJSON: () => ({}),
    } as DOMRect;
  }
  hasAttribute(name: string) {
    return this.attributes.has(name);
  }
  matches(selector: string) {
    const triggerAttributes = [
      "data-glow-tour-previous-trigger",
      "data-glow-tour-cancel-trigger",
      "data-glow-tour-advance-trigger",
    ];
    if (triggerAttributes.some((attribute) => selector.includes(attribute))) {
      return triggerAttributes.some(
        (attribute) => selector.includes(attribute) && this.hasAttribute(attribute),
      );
    }
    return selector.includes(this.tagName)
      ? true
      : selector === "path"
        ? this.tagName === "path"
        : false;
  }
  querySelector<T extends MockElement>(selector: string): T | null {
    return this.querySelectorAll<T>().find((element: T) => element.matches(selector)) ?? null;
  }
  querySelectorAll<T extends MockElement>(selector = ""): T[] {
    const descendants = this.children.flatMap((child): MockElement[] => [
      child,
      ...child.querySelectorAll<T>(),
    ]);
    return (selector ? descendants.filter((child) => child.matches(selector)) : descendants) as T[];
  }
  removeAttribute(name: string) {
    this.attributes.delete(name);
  }
  replaceChild(replacement: MockElement, previous: MockElement) {
    const index = this.children.indexOf(previous);
    if (index >= 0) {
      previous.parent = null;
      replacement.parent = this;
      this.children.splice(index, 1, replacement);
    }
  }
  scrollIntoView() {}
  setAttribute(name: string, value: string) {
    this.attributes.set(name, value);
  }
  setRect(rect: Rect) {
    this.rect = rect;
  }
  toggleAttribute(name: string, force?: boolean) {
    if (force === false) this.removeAttribute(name);
    else this.setAttribute(name, "");
    return force ?? true;
  }
  animate(
    keyframes: Keyframe[] | PropertyIndexedKeyframes,
    options?: number | KeyframeAnimationOptions,
  ) {
    let resolve = () => {};
    let reject = (_error: Error) => {};
    const animation: MockAnimation = {
      cancelled: false,
      committed: false,
      finished:
        animationMode === "controlled"
          ? new Promise<void>((nextResolve, nextReject) => {
              resolve = nextResolve;
              reject = nextReject;
            })
          : Promise.resolve(),
      keyframes,
      options,
      reject: (error) => reject(error),
      resolve: () => resolve(),
      target: this,
    };
    createdAnimations.push(animation);
    return {
      cancel() {
        animation.cancelled = true;
        animation.resolve();
      },
      commitStyles() {
        animation.committed = true;
      },
      finished: animation.finished,
    };
  }
}
class MockDocument extends MockEventTarget {
  activeElement: MockElement | null = null;
  readonly body = new MockElement("body");
  /**
   * Absent by default. With no scroller the driver cannot observe a scroll, so
   * every test that does not opt in through `installScroller` stays on the
   * path where nothing scrolls and nothing is waited for.
   *
   * Note there is still no `documentElement`: adding one would move
   * `viewportDimensions` off the window's 1200x800 and shift every geometry
   * assertion in this file.
   */
  scrollingElement: { scrollLeft: number; scrollTop: number } | null = null;
  /** Mirrors the real property; tests flip it to exercise the hidden-tab path. */
  visibilityState: "visible" | "hidden" = "visible";
  contains() {
    return true;
  }
  createElement(tagName: string) {
    return new MockElement(tagName);
  }
  createElementNS(_namespace: string, tagName: string) {
    return new MockElement(tagName);
  }
}
class MockWindow extends MockEventTarget {
  devicePixelRatio = 1;
  innerHeight = 800;
  innerWidth = 1200;
  /** A Chromium-like realm: the CSS `d` property exists, so cutouts can morph. */
  CSS = { supports: () => true };
  getComputedStyle(element: MockElement) {
    return {
      display: element.hidden ? "none" : element.display,
      getPropertyValue: (property: string) =>
        element.style.getPropertyValue(property) || (property === "fill" ? "black" : ""),
      visibility: element.visibility,
    };
  }
  matchMedia() {
    return { matches: reducedMotion };
  }
}
class TestResizeObserver {
  static instances: TestResizeObserver[] = [];
  disconnected = false;
  constructor(readonly callback: ResizeObserverCallback) {
    TestResizeObserver.instances.push(this);
  }
  disconnect() {
    this.disconnected = true;
  }
  observe() {}
  unobserve() {}
  trigger() {
    this.callback([], this as unknown as ResizeObserver);
  }
}
class TestMutationObserver {
  static instances: TestMutationObserver[] = [];
  disconnected = false;
  constructor(readonly callback: MutationCallback) {
    TestMutationObserver.instances.push(this);
  }
  disconnect() {
    this.disconnected = true;
  }
  observe() {}
  trigger() {
    this.callback([], this as unknown as MutationObserver);
  }
}

const globalKeys = [
  "Element",
  "Event",
  "HTMLElement",
  "KeyboardEvent",
  "MutationObserver",
  "Node",
  "ResizeObserver",
  "SVGSVGElement",
  "cancelAnimationFrame",
  "document",
  "requestAnimationFrame",
  "clearTimeout",
  "setTimeout",
  "window",
] as const;
const originalGlobals = new Map(
  globalKeys.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
);
let animationFrames: FrameRequestCallback[];
let animationMode: "controlled" | "resolved";
let createdAnimations: MockAnimation[];
let cancelledFrames: number[];
let document: MockDocument;
let reducedMotion: boolean;
let window: MockWindow;
beforeEach(() => {
  animationFrames = [];
  animationMode = "resolved";
  createdAnimations = [];
  reducedMotion = false;
  cancelledFrames = [];
  document = new MockDocument();
  window = new MockWindow();
  TestResizeObserver.instances = [];
  TestMutationObserver.instances = [];
  const replacements = {
    Element: MockElement,
    Event: MockEvent,
    HTMLElement: MockElement,
    KeyboardEvent: MockKeyboardEvent,
    MutationObserver: TestMutationObserver,
    Node: MockNode,
    ResizeObserver: TestResizeObserver,
    SVGSVGElement: MockElement,
    cancelAnimationFrame: (id: number) => void cancelledFrames.push(id),
    document,
    requestAnimationFrame: (callback: FrameRequestCallback) => {
      animationFrames.push(callback);
      return animationFrames.length;
    },
    window,
  };
  for (const [key, value] of Object.entries(replacements)) {
    Object.defineProperty(globalThis, key, { configurable: true, value, writable: true });
  }
});
afterEach(() => {
  for (const key of globalKeys) {
    const descriptor = originalGlobals.get(key);
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
});

function flushFrame() {
  animationFrames.shift()?.(0);
}
async function flushMicrotasks() {
  for (let index = 0; index < 5; index += 1) await Promise.resolve();
}
function resolveAnimations(start: number, end = createdAnimations.length) {
  for (const animation of createdAnimations.slice(start, end)) animation.resolve();
}
function createCommands(): { commands: TourViewCommands; calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    commands: {
      advance: async () => void calls.push("advance"),
      goTo: async (id) => void calls.push(`goTo:${id}`),
      canAdvance: () => true,
      canCancel: () => true,
      canPrevious: () => true,
      cancel: async () => void calls.push("cancel"),
      isAdvanceDisabled: () => false,
      isCancelDisabled: () => false,
      isPreviousDisabled: () => false,
      previous: async () => void calls.push("previous"),
      reportError: async (error) =>
        void calls.push(`error:${error instanceof Error ? error.message : String(error)}`),
      targetDisconnected: async () => void calls.push("targetDisconnected"),
    },
  };
}
function createToggleableCommands() {
  const calls: string[] = [];
  const listeners = new Set<(active: boolean) => void>();
  let active = true;
  let advanceDisabled = false;
  return {
    calls,
    commands: {
      advance: async () => void calls.push("advance"),
      goTo: async (id) => void calls.push(`goTo:${id}`),
      canAdvance: () => active,
      canCancel: () => active,
      canPrevious: () => active,
      cancel: async () => void calls.push("cancel"),
      isAdvanceDisabled: () => advanceDisabled,
      isCancelDisabled: () => false,
      isPreviousDisabled: () => false,
      previous: async () => void calls.push("previous"),
      reportError: async (error) =>
        void calls.push(`error:${error instanceof Error ? error.message : String(error)}`),
      targetDisconnected: async () => void calls.push("targetDisconnected"),
      subscribeCapabilities: (listener: (active: boolean) => void) => {
        listener(active);
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    } satisfies TourViewCommands,
    setActive(next: boolean) {
      active = next;
      for (const listener of listeners) listener(active);
    },
    setAdvanceDisabled(advance: boolean) {
      advanceDisabled = advance;
      for (const listener of listeners) listener(active);
    },
  };
}
function createStep(
  options: {
    allowInteraction?: boolean;
    allowScroll?: boolean;
    animated?: boolean;
    advanceShortcuts?: readonly string[];
    autoFocus?: boolean;
    autoScroll?: boolean;
    overlayClick?: "none" | "advance" | "cancel";
    returnDelay?: number | false;
  } = {},
) {
  const workflow = new WorkflowBuilder<string>("dom-driver", {
    animated: options.animated,
    behavior: {
      allowInteraction: options.allowInteraction,
      allowScroll: options.allowScroll,
      autoFocus: options.autoFocus,
      autoScroll: options.autoScroll,
      scroll: options.returnDelay === undefined ? undefined : { returnDelay: options.returnDelay },
    },
    controls: options.advanceShortcuts
      ? { advance: { keys: options.advanceShortcuts } }
      : undefined,
  })
    .step({
      id: "step-1",
      behavior: options.overlayClick ? { overlayClick: options.overlayClick } : undefined,
      content: "content",
      // Pin the gap so the transform expectations below stay independent of the default.
      popover: { gap: 14 },
      target: "#target",
      title: "title",
    })
    .build();
  const definition = workflow.steps[0];
  if (!definition) throw new Error("Expected one workflow step");
  return new ActiveStep(definition, workflow.options);
}
function createElements() {
  const root = document.createElement("section"),
    popover = document.createElement("aside"),
    advance = document.createElement("button"),
    back = document.createElement("button"),
    pointer = document.createElement("div"),
    overlay = document.createElementNS("svg", "svg");
  advance.setAttribute("data-glow-tour-advance-trigger", "");
  back.setAttribute("data-glow-tour-previous-trigger", "");
  root.setAttribute("data-glow-tour-root", "");
  popover.append(back, advance);
  overlay.append(document.createElementNS("svg", "path"));
  root.append(popover, pointer, overlay);
  document.body.append(root);
  popover.setRect({ height: 40, left: 0, top: 0, width: 160 });
  pointer.setRect({ height: 10, left: 0, top: 0, width: 10 });
  return { back, advance, overlay, pointer, popover, root };
}
function installDriver() {
  const { calls, commands } = createCommands(),
    driver = new DomTourViewDriver<string>(commands),
    elements = createElements();
  driver.registerRoot(elements.root as unknown as HTMLElement);
  driver.registerPopover(elements.popover as unknown as HTMLElement);
  driver.registerOverlay(elements.overlay as unknown as SVGSVGElement);
  driver.registerPointer(elements.pointer as unknown as HTMLElement);
  return { calls, driver, elements };
}
function createTarget() {
  const target = document.createElement("button");
  document.body.append(target);
  target.setRect({ height: 20, left: 10, top: 10, width: 20 });
  return target;
}
/**
 * Gives the document a scroller the driver can watch, so a scroll becomes
 * observable. Move `scrollTop` between frames to play a scroll out; leave it
 * alone and the sentinel settles on the second still frame.
 */
function installScroller(top = 0, left = 0) {
  const scroller = { scrollLeft: left, scrollTop: top };
  document.scrollingElement = scroller;
  return scroller;
}
/** A target parked far below the fold, so entering its step has to scroll. */
function createOffscreenTarget() {
  const target = createTarget();
  target.setRect({ height: 20, left: 10, top: 2000, width: 20 });
  return target;
}
/**
 * Replaces `setTimeout` with a queue the test runs by delay, so the scroll idle
 * wait and the return delay play out without real time passing. Restored with
 * the other globals after each test.
 */
function installManualTimers() {
  const timers = new Map<number, { callback: () => void; delay: number }>();
  let nextId = 0;
  Object.defineProperty(globalThis, "setTimeout", {
    configurable: true,
    value: (callback: () => void, delay = 0) => {
      nextId += 1;
      timers.set(nextId, { callback, delay });
      return nextId;
    },
    writable: true,
  });
  Object.defineProperty(globalThis, "clearTimeout", {
    configurable: true,
    value: (id: number) => void timers.delete(id),
    writable: true,
  });
  return {
    /** Delays of the timers still pending, in the order they were set. */
    pending: () => [...timers.values()].map((timer) => timer.delay),
    /** Fires every pending timer set with `delay`. */
    run(delay: number) {
      for (const [id, timer] of [...timers]) {
        if (timer.delay !== delay) continue;
        timers.delete(id);
        timer.callback();
      }
    },
  };
}
/** A scroll of the page itself, as the browser reports it: on the document. */
function scrollPage() {
  document.dispatchEvent(new MockEvent("scroll", { target: document as unknown as MockNode }));
}
function opacityOf(element: MockElement) {
  return element.style.getPropertyValue("opacity");
}
function hasAnimationFor(target: unknown, start = 0) {
  return createdAnimations.slice(start).some((animation) => animation.target === target);
}
/** Runs queued frames, draining microtasks between them as a real tick would. */
async function flushFrames(count: number) {
  for (let index = 0; index < count; index += 1) {
    flushFrame();
    await Promise.resolve();
  }
}
function translateY(transform: string | undefined) {
  const match = /translate\([^,]+,\s*(-?[\d.]+)px\)/.exec(transform ?? "");
  return match?.[1] === undefined ? null : Number(match[1]);
}

interface PositionUpdater {
  updatePosition(...args: unknown[]): unknown;
}

function countPositionUpdates(element: unknown) {
  const updater = element as PositionUpdater;
  const updatePosition = updater.updatePosition.bind(updater);
  let updates = 0;
  updater.updatePosition = (...args: unknown[]) => {
    updates += 1;
    return updatePosition(...args);
  };
  return {
    get count() {
      return updates;
    },
  };
}

interface PointerVisibilitySynchronizer {
  syncVisibility(...args: unknown[]): unknown;
}

function countVisibilitySynchronizations(element: unknown) {
  const synchronizer = element as PointerVisibilitySynchronizer;
  const syncVisibility = synchronizer.syncVisibility.bind(synchronizer);
  let synchronizations = 0;
  synchronizer.syncVisibility = (...args: unknown[]) => {
    synchronizations += 1;
    return syncVisibility(...args);
  };
  return {
    get count() {
      return synchronizations;
    },
  };
}

function countDriverPositionUpdates(driver: DomTourViewDriver<string>) {
  const internals = driver as unknown as {
    overlay: unknown;
    pointer: unknown;
    popover: unknown;
  };
  assert.ok(internals.overlay);
  assert.ok(internals.popover);
  assert.ok(internals.pointer);
  return {
    overlay: countPositionUpdates(internals.overlay),
    pointer: countPositionUpdates(internals.pointer),
    pointerVisibility: countVisibilitySynchronizations(internals.pointer),
    popover: countPositionUpdates(internals.popover),
  };
}

function countBoundingRectReads(element: MockElement) {
  const getBoundingClientRect = element.getBoundingClientRect.bind(element);
  let reads = 0;
  Object.defineProperty(element, "getBoundingClientRect", {
    value: () => {
      reads += 1;
      return getBoundingClientRect();
    },
  });
  return {
    get count() {
      return reads;
    },
  };
}

describe("DomTourViewDriver", () => {
  test("fades in the initial overlay without animating from an empty path", async () => {
    animationMode = "controlled";
    const { driver, elements } = installDriver();
    const step = createStep();
    step.target = createTarget() as unknown as HTMLElement;

    const showing = driver.show(step, "advance", new AbortController().signal);
    await flushMicrotasks();

    const path = elements.overlay.querySelector("path");
    const overlayAnimation = createdAnimations.find((animation) => animation.target === path);
    assert.ok(overlayAnimation);
    assert.deepEqual(overlayAnimation.keyframes, [{ opacity: "0" }, { opacity: "0.7" }]);
    assert.match(path?.style.getPropertyValue("d") ?? "", /^path\(/);

    resolveAnimations(0);
    await showing;
  });

  test("tracks geometry continuously with exactly one animation frame", async () => {
    const { driver } = installDriver(),
      step = createStep();
    step.target = createTarget() as unknown as HTMLElement;
    await driver.show(step, "advance", new AbortController().signal);
    assert.equal(animationFrames.length, 1);
    flushFrame();
    assert.equal(animationFrames.length, 1);
    flushFrame();
    assert.equal(animationFrames.length, 1);
    assert.equal(TestResizeObserver.instances.length, 0);
  });
  test("skips overlay, popover, and pointer synchronization for stable frames", async () => {
    const { driver } = installDriver();
    const step = createStep({ allowInteraction: true });
    step.target = createTarget() as unknown as HTMLElement;
    await driver.show(step, "advance", new AbortController().signal);
    flushFrame();
    const updates = countDriverPositionUpdates(driver);
    const targetReads = countBoundingRectReads(step.target as unknown as MockElement);

    flushFrame();
    flushFrame();

    assert.equal(targetReads.count, 2);
    assert.equal(updates.overlay.count, 0);
    assert.equal(updates.popover.count, 0);
    assert.equal(updates.pointer.count, 0);
    assert.equal(updates.pointerVisibility.count, 0);
    assert.equal(animationFrames.length, 1);
  });
  test("synchronizes stable geometry after the root-realm viewport changes", async () => {
    Object.defineProperty(document, "defaultView", { configurable: true, value: window });
    const { driver, elements } = installDriver();
    const step = createStep();
    step.target = createTarget() as unknown as HTMLElement;
    await driver.show(step, "advance", new AbortController().signal);
    flushFrame();
    const before = elements.popover.style.transform;

    window.innerWidth = 180;
    window.innerHeight = 60;
    flushFrame();
    await flushMicrotasks();

    assert.equal(elements.overlay.getAttribute("viewBox"), "0 0 180 60");
    assert.notEqual(elements.popover.style.transform, before);
    assert.equal(elements.popover.getAttribute("data-glow-tour-placement"), "center");
  });
  test("does not synchronize the immediate identical props subscription", async () => {
    const { driver } = installDriver();
    const step = createStep({ allowInteraction: true });
    step.target = createTarget() as unknown as HTMLElement;
    await driver.show(step, "advance", new AbortController().signal);
    const updates = countDriverPositionUpdates(driver);

    flushFrame();

    assert.equal(updates.overlay.count, 0);
    assert.equal(updates.popover.count, 0);
    assert.equal(updates.pointer.count, 0);
    assert.equal(updates.pointerVisibility.count, 0);

    step.props.set((props) => ({
      ...props,
      overlay: { ...props.overlay, color: "rgb(12, 34, 56)" },
    }));
    flushFrame();
    flushFrame();

    assert.equal(updates.overlay.count, 1);
    assert.equal(updates.popover.count, 1);
    assert.equal(updates.pointer.count, 0);
    assert.equal(updates.pointerVisibility.count, 1);
  });
  test("synchronizes every renderer once when the target rectangle changes", async () => {
    const { driver } = installDriver();
    const step = createStep({ allowInteraction: true });
    const target = createTarget();
    step.target = target as unknown as HTMLElement;
    await driver.show(step, "advance", new AbortController().signal);
    flushFrame();
    const updates = countDriverPositionUpdates(driver);
    const targetReads = countBoundingRectReads(target);

    target.setRect({ height: 30, left: 40, top: 50, width: 30 });
    flushFrame();
    flushFrame();

    assert.equal(targetReads.count, 2);
    assert.equal(updates.overlay.count, 1);
    assert.equal(updates.popover.count, 1);
    assert.equal(updates.pointer.count, 1);
    assert.equal(updates.pointerVisibility.count, 0);
  });
  test("synchronizes every renderer once after a presentation props change", async () => {
    const { driver } = installDriver();
    const step = createStep({ allowInteraction: true });
    step.target = createTarget() as unknown as HTMLElement;
    await driver.show(step, "advance", new AbortController().signal);
    flushFrame();
    const updates = countDriverPositionUpdates(driver);
    const targetReads = countBoundingRectReads(step.target as unknown as MockElement);

    step.props.set((props) => ({
      ...props,
      overlay: { ...props.overlay, color: "rgb(12, 34, 56)" },
    }));
    flushFrame();
    flushFrame();

    assert.equal(targetReads.count, 2);
    assert.equal(updates.overlay.count, 1);
    assert.equal(updates.popover.count, 1);
    assert.equal(updates.pointer.count, 0);
    assert.equal(updates.pointerVisibility.count, 1);
  });
  test("detects a lost target after a stable frame without rendering or rearming", async () => {
    const { calls, driver } = installDriver();
    const step = createStep({ allowInteraction: true });
    const target = createTarget();
    step.target = target as unknown as HTMLElement;
    await driver.show(step, "advance", new AbortController().signal);
    flushFrame();
    const updates = countDriverPositionUpdates(driver);
    const targetReads = countBoundingRectReads(target);

    flushFrame();
    target.isConnected = false;
    flushFrame();
    await flushMicrotasks();

    assert.equal(targetReads.count, 1);
    assert.equal(updates.overlay.count, 0);
    assert.equal(updates.popover.count, 0);
    assert.equal(updates.pointer.count, 0);
    assert.equal(updates.pointerVisibility.count, 0);
    assert.deepEqual(calls, ["targetDisconnected"]);
    assert.equal(animationFrames.length, 0);
  });
  test("notifies once and stops the active generation before reading disconnected target geometry", async () => {
    const { calls, driver, elements } = installDriver();
    const step = createStep();
    const target = createTarget();
    let geometryReads = 0;
    const getBoundingClientRect = target.getBoundingClientRect.bind(target);
    Object.defineProperty(target, "getBoundingClientRect", {
      value: () => {
        geometryReads += 1;
        return getBoundingClientRect();
      },
    });
    step.target = target as unknown as HTMLElement;
    await driver.show(step, "advance", new AbortController().signal);
    geometryReads = 0;
    const overlayPath = elements.overlay.querySelector("path");
    assert.ok(overlayPath);
    const initialPath = overlayPath.style.getPropertyValue("d");

    target.isConnected = false;
    target.setRect({ height: 40, left: 100, top: 100, width: 40 });
    flushFrame();
    await flushMicrotasks();

    assert.deepEqual(calls, ["targetDisconnected"]);
    assert.equal(geometryReads, 0);
    assert.equal(overlayPath.style.getPropertyValue("d"), initialPath);
    assert.equal(animationFrames.length, 0);
    assert.deepEqual(cancelledFrames, []);

    flushFrame();
    await flushMicrotasks();
    assert.deepEqual(calls, ["targetDisconnected"]);
  });
  test("notifies once before geometry when the active target changes root documents", async () => {
    const { calls, driver } = installDriver();
    const step = createStep();
    const target = createTarget();
    let geometryReads = 0;
    const getBoundingClientRect = target.getBoundingClientRect.bind(target);
    Object.defineProperty(target, "getBoundingClientRect", {
      value: () => {
        geometryReads += 1;
        return getBoundingClientRect();
      },
    });
    step.target = target as unknown as HTMLElement;
    await driver.show(step, "advance", new AbortController().signal);
    geometryReads = 0;

    Object.defineProperty(target, "ownerDocument", {
      configurable: true,
      value: new MockDocument(),
    });
    flushFrame();
    await flushMicrotasks();

    assert.deepEqual(calls, ["targetDisconnected"]);
    assert.equal(geometryReads, 0);
    assert.equal(animationFrames.length, 0);
  });
  test("does not schedule a realm frame without that realm's cancellation", async () => {
    const { driver } = installDriver();
    const step = createStep();
    const target = createTarget();
    const requestedFrames: number[] = [];
    Object.defineProperty(document, "defaultView", {
      configurable: true,
      value: {
        requestAnimationFrame: () => {
          requestedFrames.push(1);
          return 1;
        },
      },
    });
    step.target = target as unknown as HTMLElement;

    await driver.show(step, "advance", new AbortController().signal);
    driver.dispose();

    assert.deepEqual(requestedFrames, []);
    assert.deepEqual(cancelledFrames, []);
  });
  test("does not schedule a realm frame without that realm's request", async () => {
    const { driver } = installDriver();
    const step = createStep();
    const target = createTarget();
    const cancelledOwnerFrames: number[] = [];
    Object.defineProperty(document, "defaultView", {
      configurable: true,
      value: {
        cancelAnimationFrame: (id: number) => void cancelledOwnerFrames.push(id),
      },
    });
    step.target = target as unknown as HTMLElement;

    await driver.show(step, "advance", new AbortController().signal);
    driver.dispose();

    assert.deepEqual(animationFrames, []);
    assert.deepEqual(cancelledOwnerFrames, []);
  });
  test("coalesces dynamic presentation changes onto the next animation frame", async () => {
    const { driver, elements } = installDriver();
    const step = createStep({ allowInteraction: true });
    step.target = createTarget() as unknown as HTMLElement;
    await driver.show(step, "advance", new AbortController().signal);

    const overlayPath = elements.overlay.querySelector("path");
    assert.ok(overlayPath);
    assert.equal(elements.pointer.getAttribute("aria-hidden"), null);

    step.props.set((props) => ({
      ...props,
      indicator: { ...props.indicator, hidden: true },
      overlay: { ...props.overlay, color: "rgb(12, 34, 56)", opacity: 0.4 },
      controls: { advance: { state: "disabled" } },
    }));

    assert.notEqual(overlayPath.style.getPropertyValue("fill"), "rgb(12, 34, 56)");
    assert.equal(elements.advance.disabled, false);
    flushFrame();
    await flushMicrotasks();

    assert.equal(overlayPath.style.getPropertyValue("fill"), "rgb(12, 34, 56)");
    assert.equal(overlayPath.style.getPropertyValue("opacity"), "0.4");
    assert.equal(elements.pointer.getAttribute("aria-hidden"), "true");
    assert.equal(elements.advance.disabled, true);
  });
  test("animates dynamic overlay styles from updatePosition", async () => {
    const { driver, elements } = installDriver();
    const step = createStep();
    step.target = createTarget() as unknown as HTMLElement;
    await driver.show(step, "advance", new AbortController().signal);

    const overlayPath = elements.overlay.querySelector("path");
    assert.ok(overlayPath);
    const initialPath = overlayPath.style.getPropertyValue("d");
    animationMode = "controlled";
    const animationStart = createdAnimations.length;

    step.props.set((props) => ({
      ...props,
      overlay: {
        ...props.overlay,
        color: "rgb(12, 34, 56)",
        opacity: 0.4,
        padding: 24,
        radius: 20,
      },
    }));
    flushFrame();
    await flushMicrotasks();

    assert.equal(createdAnimations.length, animationStart + 1);
    const animation = createdAnimations[animationStart];
    assert.ok(animation);
    assert.equal(animation.target, overlayPath);
    assert.deepEqual((animation.keyframes as Keyframe[])[0], {
      d: initialPath,
      fill: "black",
      opacity: "0.7",
    });
    assert.equal((animation.keyframes as Keyframe[])[1]?.fill, "rgb(12, 34, 56)");
    assert.equal((animation.keyframes as Keyframe[])[1]?.opacity, "0.4");
    assert.notEqual((animation.keyframes as Keyframe[])[1]?.d, initialPath);
    assert.equal((animation.options as KeyframeAnimationOptions).fill, "none");

    animation?.resolve();
    await flushMicrotasks();
    assert.equal(overlayPath.style.getPropertyValue("fill"), "rgb(12, 34, 56)");
    assert.equal(overlayPath.style.getPropertyValue("opacity"), "0.4");
  });
  test("reports a current-generation dynamic overlay animation failure once", async () => {
    const { calls, driver } = installDriver();
    const step = createStep();
    step.target = createTarget() as unknown as HTMLElement;
    await driver.show(step, "advance", new AbortController().signal);
    animationMode = "controlled";
    const animationStart = createdAnimations.length;

    step.props.set((props) => ({
      ...props,
      overlay: { ...props.overlay, color: "red" },
    }));
    flushFrame();
    await flushMicrotasks();

    const failure = new Error("dynamic overlay failed");
    createdAnimations[animationStart]?.reject(failure);
    await flushMicrotasks();

    assert.deepEqual(calls, ["error:dynamic overlay failed"]);
  });

  test("does not report a stale dynamic overlay animation failure", async () => {
    const { calls, driver, elements } = installDriver();
    const step = createStep();
    step.target = createTarget() as unknown as HTMLElement;
    await driver.show(step, "advance", new AbortController().signal);
    const path = elements.overlay.querySelector("path");
    assert.ok(path);
    const failure = new Error("stale dynamic overlay failed");
    const animate = path.animate.bind(path);
    let replaced = false;
    Object.defineProperty(path, "animate", {
      value: (
        keyframes: Keyframe[] | PropertyIndexedKeyframes,
        options?: number | KeyframeAnimationOptions,
      ) => {
        if (replaced) return animate(keyframes, options);
        replaced = true;
        driver.registerRoot(document.createElement("section") as unknown as HTMLElement);
        return {
          cancel() {},
          commitStyles() {},
          finished: Promise.reject(failure),
        };
      },
    });

    step.props.set((props) => ({
      ...props,
      overlay: { ...props.overlay, color: "red" },
    }));
    flushFrame();
    await flushMicrotasks();

    assert.deepEqual(calls, []);
  });

  test("does not report a normally cancelled dynamic overlay animation", async () => {
    const { calls, driver } = installDriver();
    const step = createStep();
    step.target = createTarget() as unknown as HTMLElement;
    await driver.show(step, "advance", new AbortController().signal);
    animationMode = "controlled";

    step.props.set((props) => ({
      ...props,
      overlay: { ...props.overlay, color: "red" },
    }));
    flushFrame();
    await flushMicrotasks();
    const clearing = driver.clear(new AbortController().signal);
    await flushMicrotasks();
    resolveAnimations(0);
    await clearing;
    await flushMicrotasks();

    assert.deepEqual(calls, []);
  });

  test("animates removal of an overlay color toward its computed CSS value", async () => {
    const { driver, elements } = installDriver();
    const step = createStep();
    step.target = createTarget() as unknown as HTMLElement;
    await driver.show(step, "advance", new AbortController().signal);
    step.props.set((props) => ({
      ...props,
      overlay: { ...props.overlay, color: "red" },
    }));
    flushFrame();
    await flushMicrotasks();

    const overlayPath = elements.overlay.querySelector("path");
    assert.ok(overlayPath);
    animationMode = "controlled";
    const animationStart = createdAnimations.length;
    step.props.set((props) => ({
      ...props,
      overlay: { ...props.overlay, color: undefined },
    }));
    flushFrame();
    await flushMicrotasks();

    const animation = createdAnimations[animationStart];
    assert.ok(animation);
    assert.equal((animation.keyframes as Keyframe[])[1]?.fill, "black");
    animation.resolve();
    await flushMicrotasks();
    assert.equal(overlayPath.style.getPropertyValue("fill"), "black");
  });
  test("does not animate the overlay for unrelated presentation changes", async () => {
    const { driver } = installDriver();
    const step = createStep();
    step.target = createTarget() as unknown as HTMLElement;
    await driver.show(step, "advance", new AbortController().signal);
    const animationStart = createdAnimations.length;

    step.props.set((props) => ({
      ...props,
      controls: { advance: { state: "disabled" } },
    }));
    flushFrame();
    await flushMicrotasks();

    assert.equal(createdAnimations.length, animationStart);
  });
  test("retargets an active dynamic overlay animation from its rendered state", async () => {
    const { driver, elements } = installDriver();
    const step = createStep();
    step.target = createTarget() as unknown as HTMLElement;
    await driver.show(step, "advance", new AbortController().signal);
    const overlayPath = elements.overlay.querySelector("path");
    assert.ok(overlayPath);
    animationMode = "controlled";
    const animationStart = createdAnimations.length;

    step.props.set((props) => ({
      ...props,
      overlay: { ...props.overlay, color: "red", opacity: 0.5 },
    }));
    flushFrame();
    await flushMicrotasks();
    const firstAnimation = createdAnimations[animationStart];
    assert.ok(firstAnimation);

    step.props.set((props) => ({
      ...props,
      overlay: { ...props.overlay, color: "blue", opacity: 0.25 },
    }));
    flushFrame();
    await flushMicrotasks();

    const secondAnimation = createdAnimations[animationStart + 1];
    assert.ok(secondAnimation);
    assert.equal(firstAnimation.committed, false);
    assert.equal(firstAnimation.cancelled, true);
    // Committed as the animation starts, which covers it until it ends.
    assert.equal(overlayPath.style.getPropertyValue("fill"), "blue");

    secondAnimation.resolve();
    await flushMicrotasks();
    assert.equal(overlayPath.style.getPropertyValue("fill"), "blue");
    assert.equal(overlayPath.style.getPropertyValue("opacity"), "0.25");
  });
  test("does not let a stale indicator animation override the latest dynamic state", async () => {
    const { driver, elements } = installDriver();
    const step = createStep({ allowInteraction: true });
    step.target = createTarget() as unknown as HTMLElement;
    await driver.show(step, "advance", new AbortController().signal);

    animationMode = "controlled";
    const animationStart = createdAnimations.length;
    step.props.set((props) => ({
      ...props,
      indicator: { ...props.indicator, hidden: true },
    }));
    flushFrame();

    step.props.set((props) => ({
      ...props,
      indicator: { ...props.indicator, hidden: false },
    }));
    flushFrame();
    resolveAnimations(animationStart);
    await flushMicrotasks();

    assert.equal(elements.pointer.getAttribute("aria-hidden"), null);
  });
  test("changes popover content after fade-out and before fade-in", async () => {
    const { driver } = installDriver(),
      target = createTarget(),
      firstStep = createStep(),
      secondStep = createStep();
    firstStep.target = target as unknown as HTMLElement;
    secondStep.target = target as unknown as HTMLElement;
    await driver.show(firstStep, "advance", new AbortController().signal);
    animationMode = "controlled";
    const animationStart = createdAnimations.length;
    let contentChanged = false;

    const showing = driver.show(secondStep, "advance", new AbortController().signal, async () => {
      contentChanged = true;
    });
    await flushMicrotasks();
    assert.equal(contentChanged, false);
    // The outgoing popover's fade-out and the spotlight's entrance. The
    // pointer is not among them: it arrives with the popover, not before it,
    // because its placement is resolved against the popover's.
    assert.equal(createdAnimations.length, animationStart + 2);

    createdAnimations[animationStart]?.resolve();
    await flushMicrotasks();
    assert.equal(contentChanged, true);
    // Popover fade-in and pointer entrance, started together.
    assert.equal(createdAnimations.length, animationStart + 4);

    resolveAnimations(animationStart);
    await showing;
  });
  for (const [key, command] of [
    ["Enter", "advance"],
    ["ArrowRight", "advance"],
    ["ArrowLeft", "previous"],
    ["Backspace", "previous"],
    ["Escape", "cancel"],
  ] as const) {
    test(`keeps one ${key} command pressed during the popover fade-in`, async () => {
      const commandState = createToggleableCommands();
      const driver = new DomTourViewDriver<string>(commandState.commands);
      const elements = createElements();
      driver.registerRoot(elements.root as unknown as HTMLElement);
      driver.registerPopover(elements.popover as unknown as HTMLElement);
      driver.registerOverlay(elements.overlay as unknown as SVGSVGElement);
      driver.registerPointer(elements.pointer as unknown as HTMLElement);
      const target = createTarget();
      const firstStep = createStep();
      const secondStep = createStep();
      firstStep.target = target as unknown as HTMLElement;
      secondStep.target = target as unknown as HTMLElement;
      await driver.show(firstStep, "advance", new AbortController().signal);

      commandState.setActive(false);
      animationMode = "controlled";
      const animationStart = createdAnimations.length;
      const showing = driver.show(secondStep, "advance", new AbortController().signal, () => {});
      await flushMicrotasks();
      createdAnimations[animationStart]?.resolve();
      await flushMicrotasks();

      const event = new MockKeyboardEvent("keydown", { key, target: elements.popover });
      window.dispatchEvent(event);
      assert.equal(event.defaultPrevented, true);
      assert.deepEqual(commandState.calls, []);

      resolveAnimations(animationStart);
      await showing;
      commandState.setActive(true);
      await flushMicrotasks();
      assert.deepEqual(commandState.calls, [command]);
    });
  }
  test('advances when overlayClick is "advance" and the click misses tour-owned elements', async () => {
    const { calls, driver } = installDriver(),
      target = createTarget(),
      step = createStep({ overlayClick: "advance" });
    step.target = target as unknown as HTMLElement;
    await driver.show(step, "advance", new AbortController().signal);

    window.dispatchEvent(new MockEvent("click", { target: document.body }));
    assert.deepEqual(calls, ["advance"]);
  });
  test('cancels when overlayClick is "cancel" and the click misses tour-owned elements', async () => {
    const { calls, driver } = installDriver(),
      target = createTarget(),
      step = createStep({ overlayClick: "cancel" });
    step.target = target as unknown as HTMLElement;
    await driver.show(step, "advance", new AbortController().signal);

    window.dispatchEvent(new MockEvent("click", { target: document.body }));
    assert.deepEqual(calls, ["cancel"]);
  });
  test("presents a detached step modally, centered, over a backdrop without a cutout", async () => {
    const { calls, driver, elements } = installDriver(),
      step = createStep({ allowInteraction: true, overlayClick: "cancel" });
    step.target = step.detach();
    await driver.show(step, "advance", new AbortController().signal);

    assert.equal(elements.popover.getAttribute("data-glow-tour-placement"), "center");
    assert.equal(elements.overlay.getAttribute("data-glow-tour-allow-interaction"), "false");
    // The cutout collapses to a point: nothing of the page shows through the backdrop.
    assert.match(
      elements.overlay.querySelector("path")?.style.getPropertyValue("d") ?? "",
      /M([\d.]+),([\d.]+) Q\1,\2 \1,\2 H\1 /,
    );
    // The body is on every click path: it must not count as a click on the target.
    window.dispatchEvent(new MockEvent("click", { target: document.body }));
    assert.deepEqual(calls, ["cancel"]);
  });
  test("ignores an overlay click landing on the target element", async () => {
    const { calls, driver } = installDriver(),
      target = createTarget(),
      step = createStep({ overlayClick: "cancel" });
    step.target = target as unknown as HTMLElement;
    await driver.show(step, "advance", new AbortController().signal);

    window.dispatchEvent(new MockEvent("click", { target }));
    assert.deepEqual(calls, []);
  });
  test("ignores an overlay click landing on the popover or its descendants", async () => {
    const { calls, driver, elements } = installDriver(),
      target = createTarget(),
      step = createStep({ overlayClick: "cancel" }),
      descendant = document.createElement("span");
    elements.popover.append(descendant);
    step.target = target as unknown as HTMLElement;
    await driver.show(step, "advance", new AbortController().signal);

    window.dispatchEvent(new MockEvent("click", { target: descendant }));
    assert.deepEqual(calls, []);
  });
  test("ignores overlay clicks entirely when allowInteraction is true", async () => {
    const { calls, driver } = installDriver(),
      target = createTarget(),
      step = createStep({ allowInteraction: true, overlayClick: "cancel" });
    step.target = target as unknown as HTMLElement;
    await driver.show(step, "advance", new AbortController().signal);

    window.dispatchEvent(new MockEvent("click", { target: document.body }));
    assert.deepEqual(calls, []);
  });
  test("does nothing on overlay clicks when overlayClick is unset", async () => {
    const { calls, driver } = installDriver(),
      target = createTarget(),
      step = createStep();
    step.target = target as unknown as HTMLElement;
    await driver.show(step, "advance", new AbortController().signal);

    window.dispatchEvent(new MockEvent("click", { target: document.body }));
    assert.deepEqual(calls, []);
  });
  test('respects a disabled cancel control when overlayClick is "cancel"', async () => {
    const { driver } = installDriver(),
      target = createTarget(),
      tour = new TourController(driver);
    const denied = tour
      .create("overlay-click-denied")
      .step({
        id: "step-2",
        behavior: { overlayClick: "cancel" },
        controls: { cancel: { state: "disabled" } },
        content: "content",
        target: () => target as unknown as HTMLElement,
        title: "title",
      })
      .build();
    await tour.start(denied);

    window.dispatchEvent(new MockEvent("click", { target: document.body }));
    await new Promise<void>((resolve) => setTimeout(resolve));
    assert.equal(tour.state.get().status, "active");
  });
  test("does not leave a stale overlay click listener attached after a step transition", async () => {
    const { calls, driver } = installDriver(),
      targetA = createTarget(),
      targetB = createTarget(),
      stepA = createStep({ overlayClick: "cancel" }),
      stepB = createStep({ overlayClick: "advance" });
    stepA.target = targetA as unknown as HTMLElement;
    stepB.target = targetB as unknown as HTMLElement;
    await driver.show(stepA, "advance", new AbortController().signal);
    await driver.show(stepB, "advance", new AbortController().signal);

    assert.equal(window.listeners.get("click")?.size ?? 0, 1);
    window.dispatchEvent(new MockEvent("click", { target: document.body }));
    assert.deepEqual(calls, ["advance"]);
  });
  test("blocks inactive commands without visually disabling controls", async () => {
    const commandState = createToggleableCommands();
    const driver = new DomTourViewDriver<string>(commandState.commands);
    const elements = createElements();
    driver.registerRoot(elements.root as unknown as HTMLElement);
    driver.registerPopover(elements.popover as unknown as HTMLElement);
    const step = createStep();
    step.target = createTarget() as unknown as HTMLElement;
    await driver.show(step, "advance", new AbortController().signal);
    assert.equal(elements.advance.disabled, false);
    assert.equal(elements.advance.getAttribute("aria-disabled"), "false");

    commandState.setActive(false);
    assert.equal(elements.advance.disabled, false);
    assert.equal(elements.advance.getAttribute("aria-disabled"), "false");
    elements.advance.dispatchEvent(new MockEvent("click"));
    await Promise.resolve();
    assert.deepEqual(commandState.calls, []);
  });
  test("updates unmanaged control visuals when the advance step commits", async () => {
    const commandState = createToggleableCommands();
    const driver = new DomTourViewDriver<string>(commandState.commands);
    const elements = createElements();
    driver.registerRoot(elements.root as unknown as HTMLElement);
    driver.registerPopover(elements.popover as unknown as HTMLElement);
    driver.registerOverlay(elements.overlay as unknown as SVGSVGElement);
    driver.registerPointer(elements.pointer as unknown as HTMLElement);
    const target = createTarget();
    const firstStep = createStep();
    const secondStep = createStep();
    firstStep.target = target as unknown as HTMLElement;
    secondStep.target = target as unknown as HTMLElement;
    await driver.show(firstStep, "advance", new AbortController().signal);
    assert.equal(elements.popover.hasAttribute("inert"), false);
    commandState.setActive(false);
    animationMode = "controlled";
    const animationStart = createdAnimations.length;

    const showing = driver.show(secondStep, "advance", new AbortController().signal, () => {
      commandState.setAdvanceDisabled(true);
    });
    await flushMicrotasks();
    assert.equal(elements.advance.disabled, false);
    // Stays exposed while fading between steps, so the new step is announced.
    assert.equal(elements.popover.hasAttribute("inert"), false);
    createdAnimations[animationStart]?.resolve();
    await flushMicrotasks();
    assert.equal(elements.advance.disabled, true);
    assert.equal(elements.advance.getAttribute("aria-disabled"), "true");

    resolveAnimations(animationStart);
    await showing;
  });
  test("does not write geometry when target and popover rectangles are unchanged", async () => {
    const { driver, elements } = installDriver(),
      step = createStep();
    step.target = createTarget() as unknown as HTMLElement;
    await driver.show(step, "advance", new AbortController().signal);
    flushFrame();
    const writes: string[] = [];
    const original = elements.popover.style.setProperty.bind(elements.popover.style);
    elements.popover.style.setProperty = (name, value) => {
      writes.push(`popover:${name}`);
      original(name, value);
    };
    const overlayPath = elements.overlay.querySelector("path");
    assert.ok(overlayPath);
    if (!overlayPath) throw new Error("Expected an overlay path");
    const originalOverlay = overlayPath.style.setProperty.bind(overlayPath.style);
    overlayPath.style.setProperty = (name, value) => {
      writes.push(`overlay:${name}`);
      originalOverlay(name, value);
    };
    const originalPointer = elements.pointer.style.setProperty.bind(elements.pointer.style);
    elements.pointer.style.setProperty = (name, value) => {
      writes.push(`pointer:${name}`);
      originalPointer(name, value);
    };
    flushFrame();
    assert.deepEqual(writes, []);
  });
  test("snapshots prototype-accessor rectangles without rewriting unchanged geometry", async () => {
    const { driver, elements } = installDriver(),
      step = createStep(),
      target = createTarget();
    const values = { height: 20, left: 10, top: 10, width: 20 };
    const rectangle = Object.create(null) as DOMRect;
    Object.defineProperties(
      rectangle,
      Object.fromEntries(
        Object.entries({
          bottom: () => values.top + values.height,
          height: () => values.height,
          left: () => values.left,
          right: () => values.left + values.width,
          top: () => values.top,
          width: () => values.width,
          x: () => values.left,
          y: () => values.top,
        }).map(([key, get]) => [key, { get }]),
      ),
    );
    target.getBoundingClientRect = () => rectangle;
    step.target = target as unknown as HTMLElement;
    await driver.show(step, "advance", new AbortController().signal);
    let writes = 0;
    const original = elements.popover.style.setProperty.bind(elements.popover.style);
    elements.popover.style.setProperty = (name, value) => {
      writes += 1;
      original(name, value);
    };
    window.dispatchEvent(new MockEvent("resize"));
    flushFrame();
    assert.equal(writes, 0);

    const overlay = document.createElementNS("svg", "svg");
    overlay.append(document.createElementNS("svg", "path"));
    elements.root.append(overlay);
    driver.registerOverlay(overlay as unknown as SVGSVGElement);
    assert.equal(overlay.getAttribute("viewBox"), "0 0 1200 800");
    assert.equal(overlay.querySelector("path")?.style.getPropertyValue("d").includes("NaN"), false);
  });
  test("moves overlay and pointer but keeps the popover below its replacement threshold", async () => {
    const { driver, elements } = installDriver(),
      step = createStep({ allowInteraction: true }),
      target = createTarget();
    target.setRect({ height: 20, left: 500, top: 100, width: 20 });
    step.target = target as unknown as HTMLElement;
    await driver.show(step, "advance", new AbortController().signal);
    const popoverBefore = elements.popover.style.transform,
      overlayBefore = elements.overlay.querySelector("path")?.style.getPropertyValue("d"),
      pointerBefore = elements.pointer.style.getPropertyValue("top");
    target.setRect({ height: 20, left: 510, top: 110, width: 20 });
    flushFrame();
    assert.equal(elements.popover.style.transform, popoverBefore);
    assert.equal(elements.popover.style.getPropertyValue("--glow-tour-arrow-offset"), "90px");
    assert.notEqual(
      elements.overlay.querySelector("path")?.style.getPropertyValue("d"),
      overlayBefore,
    );
    assert.notEqual(elements.pointer.style.getPropertyValue("top"), pointerBefore);
  });
  test("uses a strict fifty-pixel popover replacement threshold", async () => {
    const { driver, elements } = installDriver(),
      step = createStep(),
      target = createTarget();
    target.setRect({ height: 20, left: 500, top: 100, width: 20 });
    step.target = target as unknown as HTMLElement;
    await driver.show(step, "advance", new AbortController().signal);
    const before = elements.popover.style.transform;

    target.setRect({ height: 20, left: 500, top: 150, width: 20 });
    flushFrame();
    assert.equal(elements.popover.style.transform, before);

    animationMode = "controlled";
    const animationStart = createdAnimations.length;
    target.setRect({ height: 20, left: 500, top: 151, width: 20 });
    flushFrame();
    assert.equal(createdAnimations.length, animationStart + 1);
    assert.equal(elements.popover.style.transform, before);

    createdAnimations[animationStart]?.resolve();
    await flushMicrotasks();
    assert.notEqual(elements.popover.style.transform, before);
    assert.equal(createdAnimations.length, animationStart + 2);
    resolveAnimations(animationStart + 1);
  });
  test("coalesces popover movement while a fade transition is active", async () => {
    const { driver, elements } = installDriver(),
      step = createStep(),
      target = createTarget();
    target.setRect({ height: 20, left: 500, top: 100, width: 20 });
    step.target = target as unknown as HTMLElement;
    await driver.show(step, "advance", new AbortController().signal);
    animationMode = "controlled";
    const animationStart = createdAnimations.length;

    target.setRect({ height: 20, left: 500, top: 151, width: 20 });
    flushFrame();
    target.setRect({ height: 20, left: 500, top: 220, width: 20 });
    flushFrame();
    assert.equal(createdAnimations.length, animationStart + 1);

    createdAnimations[animationStart]?.resolve();
    await flushMicrotasks();
    assert.equal(elements.popover.style.transform, "translate(430px, 254px)");
    assert.equal(createdAnimations.length, animationStart + 2);
    resolveAnimations(animationStart + 1);
  });
  test("uses the latest target even when it returns below threshold during fade-out", async () => {
    const { driver, elements } = installDriver(),
      step = createStep(),
      target = createTarget();
    target.setRect({ height: 20, left: 500, top: 100, width: 20 });
    step.target = target as unknown as HTMLElement;
    await driver.show(step, "advance", new AbortController().signal);
    animationMode = "controlled";
    const animationStart = createdAnimations.length;

    target.setRect({ height: 20, left: 500, top: 151, width: 20 });
    flushFrame();
    target.setRect({ height: 20, left: 500, top: 120, width: 20 });
    flushFrame();
    createdAnimations[animationStart]?.resolve();
    await flushMicrotasks();

    assert.equal(elements.popover.style.transform, "translate(430px, 154px)");
    assert.equal(createdAnimations.length, animationStart + 2);
    resolveAnimations(animationStart + 1);
  });
  test("clears a stale follow-up when the target returns during fade-in", async () => {
    const { driver, elements } = installDriver(),
      step = createStep(),
      target = createTarget();
    target.setRect({ height: 20, left: 500, top: 100, width: 20 });
    step.target = target as unknown as HTMLElement;
    await driver.show(step, "advance", new AbortController().signal);
    animationMode = "controlled";
    const animationStart = createdAnimations.length;

    target.setRect({ height: 20, left: 500, top: 151, width: 20 });
    flushFrame();
    createdAnimations[animationStart]?.resolve();
    await flushMicrotasks();
    assert.equal(elements.popover.style.transform, "translate(430px, 185px)");

    target.setRect({ height: 20, left: 500, top: 220, width: 20 });
    flushFrame();
    target.setRect({ height: 20, left: 500, top: 160, width: 20 });
    flushFrame();
    createdAnimations[animationStart + 1]?.resolve();
    await flushMicrotasks();

    assert.equal(createdAnimations.length, animationStart + 2);
    assert.equal(elements.popover.style.transform, "translate(430px, 185px)");
  });
  test("cancels an active popover reposition without late geometry writes", async () => {
    const { driver, elements } = installDriver(),
      step = createStep(),
      target = createTarget();
    target.setRect({ height: 20, left: 500, top: 100, width: 20 });
    step.target = target as unknown as HTMLElement;
    await driver.show(step, "advance", new AbortController().signal);
    animationMode = "controlled";
    const animationStart = createdAnimations.length;

    target.setRect({ height: 20, left: 500, top: 151, width: 20 });
    flushFrame();
    const reposition = createdAnimations[animationStart];
    assert.ok(reposition);
    driver.dispose();
    assert.equal(reposition.cancelled, true);

    reposition.resolve();
    await flushMicrotasks();
    assert.equal(elements.popover.style.transform, "");
    assert.equal(elements.popover.getAttribute("aria-hidden"), null);
    assert.equal(createdAnimations.length, animationStart + 1);
  });
  test("updates viewport geometry and fades on a placement change below fifty pixels", async () => {
    const { driver, elements } = installDriver(),
      step = createStep(),
      target = createTarget();
    step.target = target as unknown as HTMLElement;
    await driver.show(step, "advance", new AbortController().signal);
    const before = elements.popover.style.transform;
    animationMode = "controlled";
    const animationStart = createdAnimations.length;

    window.innerWidth = 180;
    window.innerHeight = 60;
    flushFrame();
    assert.equal(elements.overlay.getAttribute("viewBox"), "0 0 180 60");
    assert.equal(createdAnimations.length, animationStart + 1);

    createdAnimations[animationStart]?.resolve();
    await flushMicrotasks();
    assert.notEqual(elements.popover.style.transform, before);
    assert.equal(elements.popover.getAttribute("data-glow-tour-placement"), "center");
    resolveAnimations(animationStart + 1);
  });
  test("tracks fractional overlay and pointer movement above zero", async () => {
    const { driver, elements } = installDriver(),
      step = createStep({ allowInteraction: true }),
      target = createTarget();
    window.devicePixelRatio = 5;
    target.setRect({ height: 20, left: 500, top: 100, width: 20 });
    step.target = target as unknown as HTMLElement;
    await driver.show(step, "advance", new AbortController().signal);
    const overlayBefore = elements.overlay.querySelector("path")?.style.getPropertyValue("d"),
      pointerLeftBefore = elements.pointer.style.getPropertyValue("left"),
      pointerTopBefore = elements.pointer.style.getPropertyValue("top");

    target.setRect({ height: 20, left: 500.4, top: 100.4, width: 20 });
    flushFrame();

    assert.notEqual(
      elements.overlay.querySelector("path")?.style.getPropertyValue("d"),
      overlayBefore,
    );
    assert.notEqual(elements.pointer.style.getPropertyValue("left"), pointerLeftBefore);
    assert.notEqual(elements.pointer.style.getPropertyValue("top"), pointerTopBefore);
  });
  test("disables every element animation and pointer loop for workflow animation policy or reduced motion", async () => {
    for (const mode of ["workflow", "reduced-motion"] as const) {
      createdAnimations = [];
      reducedMotion = mode === "reduced-motion";
      const { driver, elements } = installDriver(),
        step = createStep({ animated: mode !== "workflow" });
      step.target = createTarget() as unknown as HTMLElement;
      await driver.show(step, "advance", new AbortController().signal);
      assert.equal(createdAnimations.length, 0);

      const animationStart = createdAnimations.length;
      step.props.set((props) => ({
        ...props,
        overlay: { ...props.overlay, opacity: 0.3 },
      }));
      flushFrame();
      flushFrame();
      await flushMicrotasks();

      assert.equal(createdAnimations.length, animationStart);
      assert.equal(
        elements.overlay.querySelector("path")?.style.getPropertyValue("opacity"),
        "0.3",
      );
      driver.dispose();
    }
  });
  test("clears step resources and terminal dispose remains idempotent", async () => {
    const { driver } = installDriver(),
      step = createStep();
    step.target = createTarget() as unknown as HTMLElement;
    await driver.show(step, "advance", new AbortController().signal);
    assert.equal(TestResizeObserver.instances.length, 0);
    await driver.clear(new AbortController().signal);
    await driver.clear(new AbortController().signal);
    driver.dispose();
    driver.dispose();
    window.dispatchEvent(new MockEvent("resize"));
    assert.equal(animationFrames.length, 1);
    assert.equal(
      TestResizeObserver.instances.every((observer) => observer.disconnected),
      true,
    );
    assert.ok(cancelledFrames.length > 0);
  });
  test("ignores keyboard navigation from editables, modifiers, composition, and prevented events", async () => {
    const { calls, driver, elements } = installDriver(),
      input = document.createElement("input"),
      step = createStep();
    elements.popover.append(input);
    step.target = createTarget() as unknown as HTMLElement;
    await driver.show(step, "advance", new AbortController().signal);
    elements.advance.dispatchEvent(new MockEvent("click"));
    for (const init of [
      { key: "Enter", target: input },
      { ctrlKey: true, key: "Enter", target: elements.popover },
      { isComposing: true, key: "Enter", target: elements.popover },
    ])
      window.dispatchEvent(new MockKeyboardEvent("keydown", init));
    const prevented = new MockKeyboardEvent("keydown", { key: "Enter" });
    prevented.preventDefault();
    window.dispatchEvent(prevented);
    window.dispatchEvent(
      new MockKeyboardEvent("keydown", { key: "Enter", target: elements.popover }),
    );
    step.props.set((props) => ({
      ...props,
      controls: { previous: { state: "disabled" }, advance: { state: "disabled" } },
    }));
    window.dispatchEvent(
      new MockKeyboardEvent("keydown", { key: "Enter", target: elements.popover }),
    );
    window.dispatchEvent(
      new MockKeyboardEvent("keydown", { key: "ArrowLeft", target: elements.popover }),
    );
    window.dispatchEvent(
      new MockKeyboardEvent("keydown", { key: "Escape", target: elements.popover }),
    );
    elements.advance.dispatchEvent(new MockEvent("click"));
    elements.back.dispatchEvent(new MockEvent("click"));
    await Promise.resolve();
    assert.deepEqual(calls, ["advance", "cancel"]);
  });
  test("leaves Enter on a focused tour button to the click it produces", async () => {
    for (const [marker, command] of [
      ["data-glow-tour-previous-trigger", "previous"],
      ["data-glow-tour-cancel-trigger", "cancel"],
      ["data-glow-tour-advance-trigger", "advance"],
    ] as const) {
      const { calls, driver, elements } = installDriver(),
        step = createStep();
      const trigger =
        marker === "data-glow-tour-previous-trigger"
          ? elements.back
          : marker === "data-glow-tour-advance-trigger"
            ? elements.advance
            : document.createElement("button");
      if (marker === "data-glow-tour-cancel-trigger") {
        trigger.setAttribute(marker, "");
        elements.popover.append(trigger);
      }
      step.target = createTarget() as unknown as HTMLElement;
      await driver.show(step, "advance", new AbortController().signal);

      // Enter is not the advance shortcut on a button: the browser turns it into a click.
      const keydown = new MockKeyboardEvent("keydown", { key: "Enter", target: trigger });
      window.dispatchEvent(keydown);
      await flushMicrotasks();
      assert.equal(keydown.defaultPrevented, false);
      assert.deepEqual(calls, []);

      // That click runs the button's own command: on Back it must not move forward.
      trigger.dispatchEvent(new MockEvent("click"));
      await flushMicrotasks();
      assert.deepEqual(calls, [command]);
      driver.dispose();
    }
  });
  test("runs nothing on Enter when the consumer prevents the tour button's click", async () => {
    const { calls, driver, elements } = installDriver(),
      step = createStep();
    step.target = createTarget() as unknown as HTMLElement;
    await driver.show(step, "advance", new AbortController().signal);
    elements.advance.addEventListener("click", (event) => event.preventDefault());

    window.dispatchEvent(
      new MockKeyboardEvent("keydown", { key: "Enter", target: elements.advance }),
    );
    elements.advance.dispatchEvent(new MockEvent("click"));
    await flushMicrotasks();

    assert.deepEqual(calls, []);
  });
  for (const prevented of [false, true]) {
    test(`${prevented ? "drops" : "queues"} a${prevented ? " prevented" : ""} keyboard click on a tour button while a visible popover is replaced`, async () => {
      const commandState = createToggleableCommands();
      const sources: string[] = [];
      const driver = new DomTourViewDriver<string>({
        ...commandState.commands,
        previous: async (source) => void sources.push(`previous:${source}`),
      });
      const elements = createElements();
      driver.registerRoot(elements.root as unknown as HTMLElement);
      driver.registerPopover(elements.popover as unknown as HTMLElement);
      driver.registerOverlay(elements.overlay as unknown as SVGSVGElement);
      driver.registerPointer(elements.pointer as unknown as HTMLElement);
      const target = createTarget();
      const firstStep = createStep();
      const secondStep = createStep();
      firstStep.target = target as unknown as HTMLElement;
      secondStep.target = target as unknown as HTMLElement;
      await driver.show(firstStep, "advance", new AbortController().signal);

      commandState.setActive(false);
      animationMode = "controlled";
      const animationStart = createdAnimations.length;
      const showing = driver.show(secondStep, "advance", new AbortController().signal, () => {});
      await flushMicrotasks();
      createdAnimations[animationStart]?.resolve();
      await flushMicrotasks();

      const keydown = new MockKeyboardEvent("keydown", { key: "Enter", target: elements.back });
      window.dispatchEvent(keydown);
      assert.equal(keydown.defaultPrevented, false);
      // The click Enter produces reaches the window after the consumer's own handlers.
      const click = new MockEvent("click", { target: elements.back });
      if (prevented) click.preventDefault();
      window.dispatchEvent(click);

      resolveAnimations(animationStart);
      await showing;
      commandState.setActive(true);
      await flushMicrotasks();
      assert.deepEqual(sources, prevented ? [] : ["previous:trigger"]);
      assert.deepEqual(commandState.calls, []);
    });
  }
  test("runs a tour button click once when its command replaces the popover", async () => {
    const calls: string[] = [];
    const secondStep = createStep();
    let showing: Promise<void> | undefined;
    const driver = new DomTourViewDriver<string>({
      ...createToggleableCommands().commands,
      advance: async () => {
        calls.push("advance");
        showing ??= driver.show(secondStep, "advance", new AbortController().signal, () => {});
      },
    });
    const elements = createElements();
    driver.registerRoot(elements.root as unknown as HTMLElement);
    driver.registerPopover(elements.popover as unknown as HTMLElement);
    driver.registerOverlay(elements.overlay as unknown as SVGSVGElement);
    driver.registerPointer(elements.pointer as unknown as HTMLElement);
    const target = createTarget();
    const firstStep = createStep();
    firstStep.target = target as unknown as HTMLElement;
    secondStep.target = target as unknown as HTMLElement;
    await driver.show(firstStep, "advance", new AbortController().signal);

    animationMode = "controlled";
    const animationStart = createdAnimations.length;
    // A real click runs the popover's handler, then its microtasks, and only then reaches the
    // window, where the next step is already listening for clicks during its transition.
    const click = new MockEvent("click", { target: elements.advance });
    elements.advance.dispatchEvent(click);
    await flushMicrotasks();
    window.dispatchEvent(click);

    createdAnimations[animationStart]?.resolve();
    await flushMicrotasks();
    resolveAnimations(animationStart);
    await showing;
    await flushMicrotasks();
    assert.deepEqual(calls, ["advance"]);
  });
  test("leaves Enter on other popover controls to the browser", async () => {
    const { calls, driver, elements } = installDriver(),
      control = document.createElement("button"),
      step = createStep();
    elements.popover.append(control);
    step.target = createTarget() as unknown as HTMLElement;
    await driver.show(step, "advance", new AbortController().signal);
    const event = new MockKeyboardEvent("keydown", { key: "Enter", target: control });

    window.dispatchEvent(event);
    await Promise.resolve();

    assert.deepEqual(calls, []);
    assert.equal(event.defaultPrevented, false);
  });
  test("does not react to the removed back trigger marker", async () => {
    const { calls, driver, elements } = installDriver(),
      oldBackTrigger = document.createElement("button"),
      step = createStep();
    oldBackTrigger.setAttribute("data-glow-tour-back-trigger", "");
    elements.popover.append(oldBackTrigger);
    step.target = createTarget() as unknown as HTMLElement;

    await driver.show(step, "advance", new AbortController().signal);
    oldBackTrigger.dispatchEvent(new MockEvent("click"));
    await Promise.resolve();

    assert.deepEqual(calls, []);
  });
  test("processes Escape from nested contenteditables but ignores navigation and modified keys", async () => {
    const { calls, driver, elements } = installDriver(),
      editor = document.createElement("div"),
      nested = document.createElement("span"),
      step = createStep();
    editor.setAttribute("contenteditable", "true");
    editor.append(nested);
    elements.popover.append(editor);
    step.target = createTarget() as unknown as HTMLElement;
    await driver.show(step, "advance", new AbortController().signal);
    window.dispatchEvent(new MockKeyboardEvent("keydown", { key: "Enter", target: nested }));
    window.dispatchEvent(new MockKeyboardEvent("keydown", { key: "Escape", target: nested }));
    window.dispatchEvent(
      new MockKeyboardEvent("keydown", { altKey: true, key: "Escape", target: nested }),
    );
    window.dispatchEvent(
      new MockKeyboardEvent("keydown", { key: "Escape", metaKey: true, target: nested }),
    );
    const composing = new MockKeyboardEvent("keydown", { isComposing: true, key: "Escape" });
    window.dispatchEvent(composing);
    assert.deepEqual(calls, ["cancel"]);
    assert.equal(composing.defaultPrevented, false);
  });
  test("routes keyboard and cancel-button requests through the controller cancellation permission", async () => {
    const { driver, elements } = installDriver(),
      target = createTarget(),
      cancel = document.createElement("button"),
      tour = new TourController(driver);
    cancel.setAttribute("data-glow-tour-cancel-trigger", "");
    elements.popover.append(cancel);
    const denied = tour
      .create("denied")
      .step({
        id: "step-3",
        content: "content",
        controls: { cancel: { state: "disabled" } },
        target: () => target as unknown as HTMLElement,
        title: "title",
      })
      .build();
    await tour.start(denied);
    const escapeEvent = new MockKeyboardEvent("keydown", {
      key: "Escape",
      target: elements.popover,
    });
    const back = new MockKeyboardEvent("keydown", { key: "ArrowLeft", target: elements.popover });
    window.dispatchEvent(escapeEvent);
    window.dispatchEvent(back);
    cancel.dispatchEvent(new MockEvent("click"));
    await new Promise<void>((resolve) => setTimeout(resolve));
    assert.equal(tour.state.get().status, "active");
    assert.equal(escapeEvent.defaultPrevented, false);
    assert.equal(back.defaultPrevented, false);
    assert.equal(elements.back.disabled, true);
    assert.equal(elements.back.getAttribute("aria-disabled"), "true");
    assert.equal(cancel.disabled, true);
    assert.equal(cancel.getAttribute("aria-disabled"), "true");

    const allowed = tour
      .create("allowed")
      .step({
        id: "step-4",
        content: "content",
        target: () => target as unknown as HTMLElement,
        title: "title",
      })
      .build();
    await tour.start(allowed);
    window.dispatchEvent(
      new MockKeyboardEvent("keydown", { key: "Escape", target: elements.popover }),
    );
    await new Promise<void>((resolve) => setTimeout(resolve));
    assert.equal(tour.state.get().status, "cancelled");
    assert.equal(target.getAttribute("inert"), null);
  });
  test("preserves an adapter's consumer-disabled trigger marker", async () => {
    const { calls, driver, elements } = installDriver();
    const step = createStep();
    step.target = createTarget() as unknown as HTMLElement;
    elements.advance.setAttribute("data-glow-tour-consumer-disabled", "true");

    await driver.show(step, "advance", new AbortController().signal);

    assert.equal(elements.advance.disabled, true);
    assert.equal(elements.advance.getAttribute("aria-disabled"), "true");
    elements.advance.dispatchEvent(new MockEvent("click"));
    assert.deepEqual(calls, []);
  });
  test("leaves an adapter-managed control's native disabled and ARIA state untouched", async () => {
    const { driver, elements } = installDriver();
    const step = createStep();
    step.target = createTarget() as unknown as HTMLElement;
    elements.advance.disabled = true;
    elements.advance.setAttribute("aria-disabled", "true");
    elements.advance.setAttribute("data-glow-tour-control-managed", "");

    await driver.show(step, "advance", new AbortController().signal);

    assert.equal(elements.advance.disabled, true);
    assert.equal(elements.advance.getAttribute("aria-disabled"), "true");
  });
  test("does not command a trigger click already prevented by the consumer", async () => {
    const { calls, driver, elements } = installDriver();
    const step = createStep();
    step.target = createTarget() as unknown as HTMLElement;
    elements.advance.addEventListener("click", (event) => event.preventDefault());

    await driver.show(step, "advance", new AbortController().signal);

    elements.advance.dispatchEvent(new MockEvent("click"));
    assert.deepEqual(calls, []);
  });
  test("denies delegated clicks for live native, ARIA, or consumer-disabled controls", async () => {
    for (const disable of [
      (element: MockElement) => {
        element.disabled = true;
      },
      (element: MockElement) => element.setAttribute("aria-disabled", "true"),
      (element: MockElement) => element.setAttribute("data-glow-tour-consumer-disabled", "true"),
    ]) {
      const { calls, driver, elements } = installDriver();
      const step = createStep();
      step.target = createTarget() as unknown as HTMLElement;
      await driver.show(step, "advance", new AbortController().signal);
      disable(elements.advance);
      elements.root.dispatchEvent(new MockEvent("click", { target: elements.advance }));
      await Promise.resolve();

      assert.deepEqual(calls, []);
      driver.dispose();
    }
  });
  test("defers trigger commands until a later consumer listener can prevent the native event", async () => {
    const { calls, driver, elements } = installDriver();
    const step = createStep();
    step.target = createTarget() as unknown as HTMLElement;

    await driver.show(step, "advance", new AbortController().signal);
    elements.advance.addEventListener("click", (event) => event.preventDefault());
    elements.advance.dispatchEvent(new MockEvent("click"));
    await Promise.resolve();

    assert.deepEqual(calls, []);
  });
  test("abandons a deferred trigger command after clearing the active step", async () => {
    const { calls, driver, elements } = installDriver();
    const step = createStep();
    step.target = createTarget() as unknown as HTMLElement;

    await driver.show(step, "advance", new AbortController().signal);
    elements.advance.dispatchEvent(new MockEvent("click"));
    await driver.clear(new AbortController().signal);
    await Promise.resolve();

    assert.deepEqual(calls, []);
  });
  test("delegates clicks from a trigger inserted after the active step is shown", async () => {
    const { calls, driver, elements } = installDriver();
    const step = createStep();
    step.target = createTarget() as unknown as HTMLElement;
    const advance = document.createElement("button");
    advance.setAttribute("data-glow-tour-advance-trigger", "");

    await driver.show(step, "advance", new AbortController().signal);
    elements.popover.append(advance);
    elements.root.dispatchEvent(new MockEvent("click", { target: advance }));
    await Promise.resolve();

    assert.deepEqual(calls, ["advance"]);
  });
  test("abandons a delegated dynamic trigger command after the driver generation changes", async () => {
    const { calls, driver, elements } = installDriver();
    const step = createStep();
    step.target = createTarget() as unknown as HTMLElement;
    const advance = document.createElement("button");
    advance.setAttribute("data-glow-tour-advance-trigger", "");

    await driver.show(step, "advance", new AbortController().signal);
    elements.popover.append(advance);
    elements.root.dispatchEvent(new MockEvent("click", { target: advance }));
    await driver.clear(new AbortController().signal);
    await Promise.resolve();

    assert.deepEqual(calls, []);
  });
  test("synchronizes custom shortcuts on a trigger inserted after the active step", async () => {
    const { driver, elements } = installDriver();
    const step = createStep({ advanceShortcuts: ["N"] });
    step.target = createTarget() as unknown as HTMLElement;
    const advance = document.createElement("button");
    advance.setAttribute("data-glow-tour-advance-trigger", "");

    await driver.show(step, "advance", new AbortController().signal);
    elements.popover.append(advance);
    TestMutationObserver.instances.at(-1)?.trigger();
    await Promise.resolve();

    assert.equal(advance.getAttribute("aria-keyshortcuts"), "N");
  });
  test("does not command or synchronize triggers inside a nested root", async () => {
    const { calls, driver, elements } = installDriver();
    const step = createStep();
    const nestedRoot = document.createElement("section");
    const nestedAdvance = document.createElement("button");
    nestedRoot.setAttribute("data-glow-tour-root", "");
    nestedAdvance.setAttribute("data-glow-tour-advance-trigger", "");
    nestedRoot.append(nestedAdvance);
    elements.popover.append(nestedRoot);
    step.target = createTarget() as unknown as HTMLElement;

    await driver.show(step, "advance", new AbortController().signal);
    nestedAdvance.focus();
    assert.equal(document.activeElement, elements.advance);
    TestMutationObserver.instances.at(-1)?.trigger();
    await Promise.resolve();
    elements.root.dispatchEvent(new MockEvent("click", { target: nestedAdvance }));
    await Promise.resolve();

    assert.equal(nestedAdvance.getAttribute("aria-disabled"), null);
    assert.equal(nestedAdvance.getAttribute("aria-keyshortcuts"), null);
    assert.deepEqual(calls, []);
  });
  test("disconnects the control observer when clearing the active step", async () => {
    const { driver } = installDriver();
    const step = createStep();
    step.target = createTarget() as unknown as HTMLElement;

    await driver.show(step, "advance", new AbortController().signal);
    const observer = TestMutationObserver.instances.at(-1);
    await driver.clear(new AbortController().signal);

    assert.equal(observer?.disconnected, true);
  });
  test("loops modal Tab focus, starts directionally, restores focus, and toggles aria-modal", async () => {
    const initial = document.createElement("button");
    document.body.append(initial);
    initial.focus();
    const { driver, elements } = installDriver(),
      target = createTarget(),
      step = createStep();
    step.target = target as unknown as HTMLElement;
    await driver.show(step, "previous", new AbortController().signal);
    assert.equal(document.activeElement, elements.back);
    assert.equal(elements.popover.getAttribute("aria-modal"), "true");
    elements.advance.focus();
    window.dispatchEvent(
      new MockKeyboardEvent("keydown", { key: "Tab", target: elements.advance }),
    );
    assert.equal(document.activeElement, elements.back);
    window.dispatchEvent(
      new MockKeyboardEvent("keydown", { key: "Tab", shiftKey: true, target: elements.back }),
    );
    assert.equal(document.activeElement, elements.advance);
    await driver.clear(new AbortController().signal);
    assert.equal(document.activeElement, initial);
    assert.equal(elements.popover.getAttribute("aria-modal"), null);
    const allowed = createStep({ allowInteraction: true });
    allowed.target = target as unknown as HTMLElement;
    await driver.show(allowed, "advance", new AbortController().signal);
    assert.equal(elements.popover.getAttribute("aria-modal"), null);
  });
  test("restores focus to a trigger blurred when a modal step inerts its branch", async () => {
    const shell = document.createElement("main"),
      trigger = document.createElement("button"),
      { driver, elements } = installDriver(),
      target = createTarget(),
      step = createStep();
    shell.append(trigger);
    document.body.append(shell);
    const setAttribute = shell.setAttribute.bind(shell);
    shell.setAttribute = (name: string, value: string) => {
      setAttribute(name, value);
      // Browsers blur a focused element whose ancestor becomes inert; the mock DOM does not.
      if (name === "inert") document.activeElement = null;
    };
    trigger.focus();
    step.target = target as unknown as HTMLElement;

    await driver.show(step, "advance", new AbortController().signal);

    assert.equal(shell.getAttribute("inert"), "");
    assert.equal(document.activeElement, elements.advance);
    await driver.clear(new AbortController().signal);
    assert.equal(document.activeElement, trigger);
  });
  test("never parks auto focus on the dialog while it waits for the controls", async () => {
    const trigger = document.createElement("button");
    document.body.append(trigger);
    trigger.focus();
    const commandState = createToggleableCommands();
    const driver = new DomTourViewDriver<string>(commandState.commands);
    const elements = createElements();
    driver.registerRoot(elements.root as unknown as HTMLElement);
    driver.registerPopover(elements.popover as unknown as HTMLElement);
    const step = createStep();
    step.target = createTarget() as unknown as HTMLElement;
    commandState.setActive(false);

    await driver.show(step, "advance", new AbortController().signal);
    // Only `autoFocus: false` hands focus to the dialog: the default goes to Advance at once.
    assert.equal(document.activeElement, elements.advance);
    commandState.setActive(true);
    assert.equal(document.activeElement, elements.advance);
  });
  test("leaves the choice of focus to the page when a step turns auto focus off", async () => {
    const shell = document.createElement("main"),
      trigger = document.createElement("button"),
      field = document.createElement("button"),
      { driver, elements } = installDriver(),
      target = createTarget();
    shell.append(trigger, field);
    document.body.append(shell);
    const setAttribute = shell.setAttribute.bind(shell);
    shell.setAttribute = (name: string, value: string) => {
      setAttribute(name, value);
      // Browsers blur a focused element whose ancestor becomes inert; the mock DOM does not.
      if (name === "inert") document.activeElement = null;
    };
    trigger.focus();
    const modal = createStep({ autoFocus: false });
    modal.target = target as unknown as HTMLElement;

    await driver.show(modal, "advance", new AbortController().signal);
    // The page lost focus to inert: it stays lost, neither the dialog nor Advance takes it.
    assert.equal(document.activeElement, null);
    assert.equal(elements.popover.getAttribute("aria-modal"), "true");
    await driver.clear(new AbortController().signal);
    assert.equal(document.activeElement, trigger);

    field.focus();
    const interactive = createStep({ allowInteraction: true, autoFocus: false });
    interactive.target = target as unknown as HTMLElement;
    await driver.show(interactive, "advance", new AbortController().signal);
    // The page stays live: focus stays on the field the user is in.
    assert.equal(document.activeElement, field);
    await driver.clear(new AbortController().signal);
  });
  test("inerts the page and marks the dialog modal only once the popover is presented", async () => {
    const { driver, elements } = installDriver(),
      target = createTarget(),
      step = createStep();
    step.target = target as unknown as HTMLElement;
    animationMode = "controlled";
    const animationStart = createdAnimations.length;

    const showing = driver.show(step, "advance", new AbortController().signal);
    await flushMicrotasks();

    // Inerting the page before the popover can be read leaves VoiceOver with nothing to read.
    assert.equal(target.getAttribute("inert"), null);
    assert.equal(elements.popover.getAttribute("aria-modal"), null);
    resolveAnimations(animationStart);
    await showing;
    assert.equal(target.getAttribute("inert"), "");
    assert.equal(elements.popover.getAttribute("aria-modal"), "true");
    animationMode = "resolved";
  });
  test("keeps keys off the page until a modal step is presented", async () => {
    const outside = document.createElement("button"),
      { driver, elements } = installDriver(),
      target = createTarget(),
      modal = createStep(),
      interactive = createStep({ allowInteraction: true });
    document.body.append(outside);
    modal.target = target as unknown as HTMLElement;
    interactive.target = target as unknown as HTMLElement;
    const pressEnter = (on: MockElement) => {
      const event = new MockKeyboardEvent("keydown", { key: "Enter", target: on });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    animationMode = "controlled";
    let animationStart = createdAnimations.length;

    const showing = driver.show(modal, "advance", new AbortController().signal);
    await flushMicrotasks();

    // The page is not inert yet: a second Enter on the trigger would start the tour again.
    assert.equal(pressEnter(outside), true);
    assert.equal(pressEnter(elements.advance), false);
    resolveAnimations(animationStart);
    await showing;
    assert.equal(pressEnter(outside), false);

    animationMode = "resolved";
    await driver.clear(new AbortController().signal);
    animationMode = "controlled";
    animationStart = createdAnimations.length;
    const showingInteractive = driver.show(interactive, "advance", new AbortController().signal);
    await flushMicrotasks();
    assert.equal(pressEnter(outside), false);
    resolveAnimations(animationStart);
    await showingInteractive;
    animationMode = "resolved";
  });
  test("restores focus only once the popover has faded out", async () => {
    const initial = document.createElement("button");
    document.body.append(initial);
    initial.focus();
    const { driver } = installDriver(),
      step = createStep();
    step.target = createTarget() as unknown as HTMLElement;
    await driver.show(step, "advance", new AbortController().signal);
    animationMode = "controlled";
    const animationStart = createdAnimations.length;

    const clearing = driver.clear(new AbortController().signal);
    await flushMicrotasks();

    // Screen readers ignore focus moved onto content that left inert in the same task.
    assert.notEqual(document.activeElement, initial);
    resolveAnimations(animationStart);
    await clearing;
    assert.equal(document.activeElement, initial);
    animationMode = "resolved";
  });

  test("keeps the focus to restore when a show supersedes a clear still fading out", async () => {
    const initial = document.createElement("button");
    document.body.append(initial);
    initial.focus();
    const { driver } = installDriver(),
      first = createStep(),
      second = createStep();
    first.target = createTarget() as unknown as HTMLElement;
    second.target = createTarget() as unknown as HTMLElement;
    await driver.show(first, "advance", new AbortController().signal);
    animationMode = "controlled";
    const animationStart = createdAnimations.length;

    const clearing = driver.clear(new AbortController().signal);
    await flushMicrotasks();
    animationMode = "resolved";
    await driver.show(second, "advance", new AbortController().signal);
    resolveAnimations(animationStart);
    await assert.rejects(clearing, { name: "AbortError" });

    // Focus sits in the popover here: the second tour must still return it to the first trigger.
    await driver.clear(new AbortController().signal);
    assert.equal(document.activeElement, initial);
  });
  test("keeps the popover exposed to assistive technology while replacing a visible step", async () => {
    const { driver, elements } = installDriver(),
      target = createTarget(),
      first = createStep(),
      second = createStep();
    first.target = target as unknown as HTMLElement;
    second.target = target as unknown as HTMLElement;
    await driver.show(first, "advance", new AbortController().signal);
    let duringSwap: { hidden: string | null; inert: string | null; pointerEvents: string } | null =
      null;

    await driver.show(second, "advance", new AbortController().signal, () => {
      duringSwap = {
        hidden: elements.popover.getAttribute("aria-hidden"),
        inert: elements.popover.getAttribute("inert"),
        pointerEvents: elements.popover.style.getPropertyValue("pointer-events"),
      };
    });

    // The live region changes during the swap: hidden, it would never be announced. Pointer input
    // stays blocked, as inert used to block it, because the controller ignores it mid-transition.
    assert.deepEqual(duringSwap, { hidden: null, inert: null, pointerEvents: "none" });
    assert.equal(elements.popover.style.getPropertyValue("pointer-events"), "");
  });
  test("inerts only sibling branches and restores their authored state", async () => {
    const shell = document.createElement("main"),
      authoredInert = document.createElement("aside"),
      authoredChild = document.createElement("button"),
      sibling = document.createElement("section"),
      siblingChild = document.createElement("button"),
      { driver, elements } = installDriver(),
      target = createTarget(),
      modal = createStep(),
      interactive = createStep({ allowInteraction: true });
    authoredInert.setAttribute("inert", "authored");
    authoredInert.append(authoredChild);
    sibling.append(siblingChild);
    shell.append(authoredInert, sibling, elements.root);
    document.body.append(shell);
    modal.target = target as unknown as HTMLElement;
    interactive.target = target as unknown as HTMLElement;

    await driver.show(modal, "advance", new AbortController().signal);

    assert.equal(authoredInert.getAttribute("inert"), "");
    assert.equal(sibling.getAttribute("inert"), "");
    assert.equal(target.getAttribute("inert"), "");
    assert.equal(authoredChild.getAttribute("inert"), null);
    assert.equal(siblingChild.getAttribute("inert"), null);
    assert.equal(elements.root.getAttribute("inert"), null);
    sibling.setAttribute("inert", "consumer");

    await driver.show(interactive, "advance", new AbortController().signal);

    assert.equal(authoredInert.getAttribute("inert"), "authored");
    assert.equal(sibling.getAttribute("inert"), "consumer");
    assert.equal(target.getAttribute("inert"), null);
    assert.equal(elements.popover.getAttribute("aria-modal"), null);
  });
  test("rejects a second modal in one document but permits a nonmodal tour", async () => {
    const first = installDriver(),
      second = installDriver(),
      firstStep = createStep(),
      secondModal = createStep(),
      secondInteractive = createStep({ allowInteraction: true });
    firstStep.target = createTarget() as unknown as HTMLElement;
    secondModal.target = createTarget() as unknown as HTMLElement;
    secondInteractive.target = secondModal.target;

    await first.driver.show(firstStep, "advance", new AbortController().signal);
    await assert.rejects(
      () => second.driver.show(secondModal, "advance", new AbortController().signal),
      /only supports one active modal tour per document/,
    );
    assert.equal(second.elements.popover.getAttribute("aria-modal"), null);
    // Rejected before its entrance: the second tour never shows its popover over the first.
    assert.equal(second.elements.popover.getAttribute("aria-hidden"), "true");

    await second.driver.show(secondInteractive, "advance", new AbortController().signal);
    assert.equal(second.elements.popover.getAttribute("aria-modal"), null);

    await first.driver.clear(new AbortController().signal);
    await second.driver.show(secondModal, "advance", new AbortController().signal);
    assert.equal(second.elements.popover.getAttribute("aria-modal"), "true");
  });
  test("releases modal ownership and inert branches on clear, mount release, and dispose", async () => {
    for (const release of ["clear", "releaseMount", "dispose"] as const) {
      const { driver, elements } = installDriver(),
        target = createTarget(),
        step = createStep();
      step.target = target as unknown as HTMLElement;
      await driver.show(step, "advance", new AbortController().signal);
      assert.equal(target.getAttribute("inert"), "");

      if (release === "clear") await driver.clear(new AbortController().signal);
      else driver[release]();

      assert.equal(target.getAttribute("inert"), null);
      assert.equal(elements.popover.getAttribute("aria-modal"), null);
    }
  });
  test("focuses the directional trigger after controller transitions settle", async () => {
    const { driver, elements } = installDriver(),
      firstTarget = createTarget(),
      secondTarget = createTarget(),
      tour = new TourController(driver),
      workflow = tour
        .create("focus-order")
        .step({
          id: "step-5",
          content: "one",
          target: () => firstTarget as unknown as HTMLElement,
          title: "one",
        })
        .step({
          id: "step-6",
          content: "two",
          target: () => secondTarget as unknown as HTMLElement,
          title: "two",
        })
        .build();

    await tour.start(workflow);
    assert.equal(document.activeElement, elements.advance);
    await tour.advance();
    assert.equal(document.activeElement, elements.advance);
    await tour.previous();
    // Back is unavailable on the first step, so focus lands on Advance rather than the popover.
    assert.equal(document.activeElement, elements.advance);
    await tour.advance();
    await tour.advance();
    assert.equal(tour.state.get().status, "finished");
    assert.equal(firstTarget.getAttribute("inert"), null);
    assert.equal(secondTarget.getAttribute("inert"), null);
  });
  test("never restores external focus while replacing an active step", async () => {
    const launcher = document.createElement("button");
    document.body.append(launcher);
    launcher.focus();
    const { driver, elements } = installDriver(),
      firstStep = createStep(),
      secondStep = createStep(),
      external = document.createElement("button");
    document.body.append(external);
    firstStep.target = createTarget() as unknown as HTMLElement;
    secondStep.target = createTarget() as unknown as HTMLElement;
    await driver.show(firstStep, "advance", new AbortController().signal);
    assert.equal(elements.root.getAttribute("tabindex"), "-1");
    let launcherFocusCount = 0;
    const trackLauncherFocus = (event: MockEvent) => {
      if (event.target === launcher) launcherFocusCount += 1;
    };
    document.addEventListener("focusin", trackLauncherFocus);
    animationMode = "controlled";
    const animationStart = createdAnimations.length;

    const showing = driver.show(secondStep, "advance", new AbortController().signal, () => {});
    await flushMicrotasks();

    assert.equal(launcherFocusCount, 0);
    assert.notEqual(document.activeElement, launcher);

    createdAnimations[animationStart]?.resolve();
    await flushMicrotasks();
    // Not inert between steps: the focus guard, not inert, keeps focus in the tour.
    assert.equal(elements.popover.hasAttribute("inert"), false);
    external.focus();
    assert.notEqual(document.activeElement, external);

    resolveAnimations(animationStart);
    await showing;
    assert.equal(document.activeElement, elements.advance);
    animationMode = "resolved";
    await driver.clear(new AbortController().signal);
    assert.equal(document.activeElement, launcher);
    assert.equal(elements.root.getAttribute("tabindex"), null);
  });
  test("loops modal Tab only through visible enabled tour controls", async () => {
    const { driver, elements } = installDriver(),
      hidden = document.createElement("button"),
      disabled = document.createElement("button"),
      ariaDisabled = document.createElement("button"),
      displayNone = document.createElement("button"),
      inertHost = document.createElement("div"),
      inertButton = document.createElement("button"),
      visible = document.createElement("button"),
      step = createStep();
    hidden.hidden = true;
    disabled.disabled = true;
    disabled.setAttribute("disabled", "");
    ariaDisabled.setAttribute("aria-disabled", "true");
    displayNone.display = "none";
    inertHost.setAttribute("inert", "");
    inertHost.append(inertButton);
    visible.setAttribute("data-glow-tour-cancel-trigger", "");
    elements.popover.append(hidden, disabled, ariaDisabled, displayNone, inertHost, visible);
    step.target = createTarget() as unknown as HTMLElement;
    await driver.show(step, "advance", new AbortController().signal);
    visible.focus();
    window.dispatchEvent(new MockKeyboardEvent("keydown", { key: "Tab", target: visible }));
    assert.equal(document.activeElement, elements.back);
    elements.back.focus();
    window.dispatchEvent(
      new MockKeyboardEvent("keydown", { key: "Tab", shiftKey: true, target: elements.back }),
    );
    assert.equal(document.activeElement, visible);
  });
  test("includes rich popover controls in the modal Tab loop", async () => {
    const { driver, elements } = installDriver(),
      summary = document.createElement("summary"),
      audio = document.createElement("audio"),
      hiddenHost = document.createElement("div"),
      hiddenVideo = document.createElement("video"),
      step = createStep();
    audio.setAttribute("controls", "");
    hiddenHost.visibility = "hidden";
    hiddenVideo.setAttribute("controls", "");
    hiddenHost.append(hiddenVideo);
    elements.popover.append(summary, audio, hiddenHost);
    step.target = createTarget() as unknown as HTMLElement;
    await driver.show(step, "advance", new AbortController().signal);
    audio.focus();
    assert.equal(document.activeElement, audio);

    const tab = new MockKeyboardEvent("keydown", { key: "Tab", target: audio });
    window.dispatchEvent(tab);
    assert.equal(tab.defaultPrevented, true);
    assert.equal(document.activeElement, elements.back);
  });
  test("blocks interaction live: inerts the page, pulls focus out of the target, and fades the pointer out", async () => {
    const { driver, elements } = installDriver();
    const step = createStep({ allowInteraction: true });
    const target = createTarget();
    step.target = target as unknown as HTMLElement;
    await driver.show(step, "advance", new AbortController().signal);
    flushFrame();
    target.focus();
    assert.equal(document.activeElement, target);
    assert.equal(elements.pointer.getAttribute("aria-hidden"), null);

    animationMode = "controlled";
    const animationStart = createdAnimations.length;
    step.props.update({ behavior: { allowInteraction: false } });

    assert.equal(elements.popover.getAttribute("aria-modal"), "true");
    assert.equal(target.hasAttribute("inert"), true);
    assert.equal(elements.overlay.getAttribute("data-glow-tour-allow-interaction"), "false");
    assert.equal(document.activeElement, elements.advance);
    const fade = createdAnimations
      .slice(animationStart)
      .find((animation) => animation.target === elements.pointer);
    assert.deepEqual(fade?.keyframes, { opacity: 0 });
    assert.equal(elements.pointer.getAttribute("aria-hidden"), null);

    fade?.resolve();
    await flushMicrotasks();
    assert.equal(elements.pointer.getAttribute("aria-hidden"), "true");
    assert.equal(elements.pointer.style.getPropertyValue("opacity"), "0");
  });

  test("allows interaction live: releases the page and fades the pointer in", async () => {
    const { driver, elements } = installDriver();
    const step = createStep();
    const target = createTarget();
    step.target = target as unknown as HTMLElement;
    await driver.show(step, "advance", new AbortController().signal);
    flushFrame();
    assert.equal(target.hasAttribute("inert"), true);
    assert.equal(elements.pointer.getAttribute("aria-hidden"), "true");

    animationMode = "controlled";
    const animationStart = createdAnimations.length;
    step.props.update({ behavior: { allowInteraction: true } });

    assert.equal(elements.popover.hasAttribute("aria-modal"), false);
    assert.equal(target.hasAttribute("inert"), false);
    assert.equal(elements.overlay.getAttribute("data-glow-tour-allow-interaction"), "true");
    target.focus();
    assert.equal(document.activeElement, target);
    const fade = createdAnimations
      .slice(animationStart)
      .find((animation) => animation.target === elements.pointer);
    assert.deepEqual(fade?.keyframes, { opacity: 1 });

    fade?.resolve();
    await flushMicrotasks();
    assert.equal(elements.pointer.getAttribute("aria-hidden"), null);
    assert.equal(elements.pointer.style.getPropertyValue("opacity"), "1");
  });

  test("leaves focus on the target when interaction is turned off and auto focus is off", async () => {
    const { driver } = installDriver();
    const step = createStep({ allowInteraction: true, autoFocus: false });
    const target = createTarget();
    step.target = target as unknown as HTMLElement;
    await driver.show(step, "advance", new AbortController().signal);
    flushFrame();
    target.focus();

    step.props.update({ behavior: { allowInteraction: false } });

    assert.equal(target.hasAttribute("inert"), true);
    assert.equal(document.activeElement, target);
  });

  test("lets the latest interaction change win over a pointer fade still running", async () => {
    const { driver, elements } = installDriver();
    const step = createStep({ allowInteraction: true });
    step.target = createTarget() as unknown as HTMLElement;
    await driver.show(step, "advance", new AbortController().signal);
    flushFrame();

    animationMode = "controlled";
    const animationStart = createdAnimations.length;
    step.props.update({ behavior: { allowInteraction: false } });
    step.props.update({ behavior: { allowInteraction: true } });

    const fades = createdAnimations
      .slice(animationStart)
      .filter((animation) => animation.target === elements.pointer);
    assert.deepEqual(fades[0]?.keyframes, { opacity: 0 });
    assert.equal(fades[0]?.cancelled, true);
    resolveAnimations(animationStart);
    await flushMicrotasks();
    assert.equal(elements.pointer.getAttribute("aria-hidden"), null);
    assert.equal(elements.pointer.style.getPropertyValue("opacity"), "1");
  });

  test("changes interaction without pointer animations when motion is off or the indicator is disabled", async () => {
    for (const mode of ["workflow", "reduced-motion", "indicator-disabled"] as const) {
      createdAnimations = [];
      reducedMotion = mode === "reduced-motion";
      const { driver, elements } = installDriver();
      const step = createStep({ allowInteraction: true, animated: mode !== "workflow" });
      if (mode === "indicator-disabled") step.props.update({ indicator: { hidden: true } });
      step.target = createTarget() as unknown as HTMLElement;
      await driver.show(step, "advance", new AbortController().signal);
      flushFrame();
      await flushMicrotasks();

      const animationStart = createdAnimations.length;
      step.props.update({ behavior: { allowInteraction: false } });
      await flushMicrotasks();

      // A disabled indicator stays hidden: any fade it gets runs from and to zero opacity.
      assert.equal(
        mode === "indicator-disabled"
          ? createdAnimations
              .slice(animationStart)
              .some((animation) => JSON.stringify(animation.keyframes) === '{"opacity":1}')
          : hasAnimationFor(elements.pointer, animationStart),
        false,
        mode,
      );
      assert.equal(elements.pointer.getAttribute("aria-hidden"), "true", mode);
      assert.equal(elements.pointer.style.getPropertyValue("opacity"), "0", mode);
      assert.equal(elements.popover.getAttribute("aria-modal"), "true", mode);
      driver.dispose();
    }
  });

  test("leaves an interaction change to a step that is not presented yet", async () => {
    const { driver, elements } = installDriver();
    const step = createStep({ allowInteraction: true });
    step.target = createTarget() as unknown as HTMLElement;
    step.props.update({ behavior: { allowInteraction: false } });
    assert.equal(elements.popover.hasAttribute("aria-modal"), false);

    await driver.show(step, "advance", new AbortController().signal);
    assert.equal(elements.popover.getAttribute("aria-modal"), "true");
  });

  test("locks and releases page scroll live when behavior.allowScroll changes", async () => {
    const { driver } = installDriver();
    const step = createStep();
    step.target = createTarget() as unknown as HTMLElement;
    await driver.show(step, "advance", new AbortController().signal);
    const body = document.body as unknown as { style: { overflow?: string } };
    assert.equal(body.style.overflow ?? "", "");

    step.props.update({ behavior: { allowScroll: false } });
    assert.equal(body.style.overflow, "hidden");

    step.props.update({ behavior: { allowScroll: true } });
    assert.equal(body.style.overflow ?? "", "");
  });

  test("locks scroll per step and releases it when the next step allows scrolling", async () => {
    const { driver } = installDriver();
    const locked = createStep({ allowScroll: false });
    locked.target = createTarget() as unknown as HTMLElement;
    await driver.show(locked, "advance", new AbortController().signal);
    const body = document.body as unknown as { style: { overflow?: string } };
    assert.equal(body.style.overflow, "hidden");

    const free = createStep();
    free.target = createTarget() as unknown as HTMLElement;
    await driver.show(free, "advance", new AbortController().signal);
    assert.equal(body.style.overflow ?? "", "");
  });

  test("applies an allowScroll change made before the step is presented", async () => {
    const { driver } = installDriver();
    const step = createStep();
    step.target = createTarget() as unknown as HTMLElement;
    step.props.update({ behavior: { allowScroll: false } });
    const body = document.body as unknown as { style: { overflow?: string } };
    assert.equal(body.style.overflow ?? "", "");

    await driver.show(step, "advance", new AbortController().signal);
    assert.equal(body.style.overflow, "hidden");
    await driver.clear(new AbortController().signal);
    assert.equal(body.style.overflow ?? "", "");
  });

  test("allows only the current interactive target subtree outside the popover", async () => {
    const { driver, elements } = installDriver(),
      firstTarget = createTarget(),
      firstChild = document.createElement("button"),
      secondTarget = createTarget(),
      secondChild = document.createElement("button"),
      external = document.createElement("button"),
      firstStep = createStep({ allowInteraction: true }),
      secondStep = createStep({ allowInteraction: true });
    firstTarget.append(firstChild);
    secondTarget.append(secondChild);
    document.body.append(external);
    firstStep.target = firstTarget as unknown as HTMLElement;
    secondStep.target = secondTarget as unknown as HTMLElement;

    await driver.show(firstStep, "advance", new AbortController().signal);
    firstChild.focus();
    assert.equal(document.activeElement, firstChild);
    external.focus();
    assert.equal(document.activeElement, elements.advance);

    await driver.show(secondStep, "advance", new AbortController().signal);
    firstChild.focus();
    assert.equal(document.activeElement, elements.advance);
    secondChild.focus();
    assert.equal(document.activeElement, secondChild);
    const tab = new MockKeyboardEvent("keydown", { key: "Tab", target: secondChild });
    window.dispatchEvent(tab);
    assert.equal(tab.defaultPrevented, false);
    assert.equal(document.activeElement, secondChild);
  });
  test("scopes trigger lookup to the registered root and follows element replacement and detachment", async () => {
    const outside = document.createElement("button");
    outside.setAttribute("data-glow-tour-advance-trigger", "");
    document.body.append(outside);
    const { driver, elements } = installDriver(),
      replacement = document.createElement("aside"),
      replacementAdvance = document.createElement("button");
    replacementAdvance.setAttribute("data-glow-tour-advance-trigger", "");
    replacement.append(replacementAdvance);
    replacement.setRect({ height: 40, left: 0, top: 0, width: 160 });
    elements.root.replaceChild(replacement, elements.popover);
    driver.registerPopover(replacement as unknown as HTMLElement);
    const step = createStep();
    step.target = createTarget() as unknown as HTMLElement;
    await driver.show(step, "advance", new AbortController().signal);
    assert.equal(outside.getAttribute("aria-keyshortcuts"), null);
    assert.equal(replacementAdvance.getAttribute("aria-keyshortcuts"), "Enter ArrowRight");
    driver.registerPopover(null);
    await driver.clear(new AbortController().signal);
  });
  test("releases active wrappers and rebinds focus and controls after replacement", async () => {
    const { calls, driver, elements } = installDriver(),
      target = createTarget(),
      replacementRoot = document.createElement("section"),
      replacementPopover = document.createElement("aside"),
      replacementAdvance = document.createElement("button"),
      replacementOverlay = document.createElementNS("svg", "svg"),
      replacementPointer = document.createElement("div"),
      step = createStep();
    replacementRoot.setAttribute("data-glow-tour-root", "");
    replacementAdvance.setAttribute("data-glow-tour-advance-trigger", "");
    replacementPopover.append(replacementAdvance);
    replacementPopover.setRect({ height: 40, left: 0, top: 0, width: 160 });
    replacementOverlay.append(document.createElementNS("svg", "path"));
    replacementRoot.append(replacementPopover, replacementOverlay, replacementPointer);
    document.body.append(replacementRoot);
    step.target = target as unknown as HTMLElement;
    await driver.show(step, "advance", new AbortController().signal);
    driver.registerRoot(replacementRoot as unknown as HTMLElement);
    driver.registerPopover(replacementPopover as unknown as HTMLElement);
    driver.registerOverlay(replacementOverlay as unknown as SVGSVGElement);
    driver.registerPointer(replacementPointer as unknown as HTMLElement);
    await new Promise<void>((resolve) => setTimeout(resolve));
    elements.advance.dispatchEvent(new MockEvent("click"));
    replacementAdvance.dispatchEvent(new MockEvent("click"));
    await Promise.resolve();
    assert.deepEqual(calls, ["advance"]);
    assert.equal(TestResizeObserver.instances.length, 0);
    assert.equal(elements.popover.getAttribute("aria-hidden"), null);
    assert.equal(elements.popover.getAttribute("inert"), null);
    assert.equal(elements.pointer.getAttribute("aria-hidden"), "true");
    assert.equal(document.activeElement, replacementAdvance);
  });
  test("retains injected commands across a nonterminal mount release", async () => {
    const { calls, driver, elements } = installDriver(),
      firstTarget = createTarget(),
      firstStep = createStep();
    firstStep.target = firstTarget as unknown as HTMLElement;
    await driver.show(firstStep, "advance", new AbortController().signal);
    driver.releaseMount();

    const replacement = createElements(),
      replacementTarget = createTarget(),
      replacementStep = createStep();
    replacementStep.target = replacementTarget as unknown as HTMLElement;
    driver.registerRoot(replacement.root as unknown as HTMLElement);
    driver.registerPopover(replacement.popover as unknown as HTMLElement);
    driver.registerOverlay(replacement.overlay as unknown as SVGSVGElement);
    driver.registerPointer(replacement.pointer as unknown as HTMLElement);
    await driver.show(replacementStep, "advance", new AbortController().signal);

    replacement.advance.dispatchEvent(new MockEvent("click"));
    window.dispatchEvent(new MockKeyboardEvent("keydown", { key: "Enter" }));
    await Promise.resolve();
    assert.deepEqual(calls, ["advance", "advance"]);
    assert.equal(elements.advance.listeners.get("click")?.size ?? 0, 0);
  });
  test("deactivates focus guarding when an active popover detaches and reactivates it on replacement", async () => {
    const initial = document.createElement("button"),
      outside = document.createElement("button"),
      { driver, elements } = installDriver(),
      target = createTarget(),
      step = createStep();
    document.body.append(initial, outside);
    initial.focus();
    step.target = target as unknown as HTMLElement;
    await driver.show(step, "advance", new AbortController().signal);
    driver.registerPopover(null);
    assert.equal(document.activeElement, initial);
    outside.focus();
    assert.equal(document.activeElement, outside);

    const replacement = document.createElement("aside"),
      replacementAdvance = document.createElement("button");
    replacementAdvance.setAttribute("data-glow-tour-advance-trigger", "");
    replacement.append(replacementAdvance);
    replacement.setRect({ height: 40, left: 0, top: 0, width: 160 });
    elements.root.append(replacement);
    driver.registerPopover(replacement as unknown as HTMLElement);
    await new Promise<void>((resolve) => setTimeout(resolve));
    outside.focus();
    assert.equal(document.activeElement, replacementAdvance);
  });
  test("does not attach stale resources after focus activation starts a replacement show", async () => {
    const { calls, driver } = installDriver(),
      targetA = createTarget(),
      targetB = createTarget(),
      workflowA = new WorkflowBuilder<string>("focus-reentrant")
        .step({ id: "step-7", content: "a", target: "#a", title: "a" })
        .onTargetEvent("click", (_event, { advance }) => advance())
        .build(),
      definitionA = workflowA.steps[0],
      stepB = createStep();
    if (!definitionA) throw new Error("Expected a step definition");
    const stepA = new ActiveStep(definitionA, workflowA.options);
    stepA.target = targetA as unknown as HTMLElement;
    stepB.target = targetB as unknown as HTMLElement;
    let replaced = false;
    document.addEventListener("focusin", () => {
      if (replaced) return;
      replaced = true;
      void driver.show(stepB, "advance", new AbortController().signal);
    });

    await assert.rejects(() => driver.show(stepA, "advance", new AbortController().signal), {
      name: "AbortError",
    });
    await new Promise<void>((resolve) => setTimeout(resolve));
    targetA.dispatchEvent(new MockEvent("click"));
    window.dispatchEvent(new MockKeyboardEvent("keydown", { key: "Enter" }));
    assert.deepEqual(calls, ["advance"]);
    assert.equal(targetA.listeners.get("click")?.size ?? 0, 0);
    assert.equal(window.listeners.get("keydown")?.size ?? 0, 1);
    assert.equal(TestResizeObserver.instances.length, 0);
  });
  test("abandons a clear when focus restoration starts a replacement", async () => {
    const initial = document.createElement("button"),
      { calls, driver, elements } = installDriver(),
      oldTarget = createTarget(),
      targetB = createTarget(),
      oldStep = createStep(),
      stepB = createStep();
    document.body.append(initial);
    initial.focus();
    oldStep.target = oldTarget as unknown as HTMLElement;
    stepB.target = targetB as unknown as HTMLElement;
    await driver.show(oldStep, "advance", new AbortController().signal);

    let replacement: Promise<void> | undefined;
    const startReplacement = (event: MockEvent) => {
      if (event.target === initial && !replacement) {
        replacement = driver.show(stepB, "advance", new AbortController().signal);
      }
    };
    document.addEventListener("focusin", startReplacement);
    try {
      await assert.rejects(() => driver.clear(new AbortController().signal), {
        name: "AbortError",
      });
      await replacement;
    } finally {
      document.removeEventListener("focusin", startReplacement);
    }

    window.dispatchEvent(
      new MockKeyboardEvent("keydown", { key: "Enter", target: elements.popover }),
    );
    assert.deepEqual(calls, ["advance"]);
    assert.equal(elements.popover.getAttribute("aria-hidden"), null);
    assert.equal(TestResizeObserver.instances.length, 0);
  });
  test("binds async event commands to the active step generation", async () => {
    let release: (() => void) | undefined;
    const handlerGate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const { calls, driver } = installDriver(),
      targetA = createTarget(),
      targetB = createTarget(),
      workflowA = new WorkflowBuilder<string>("event-generation")
        .step({ id: "step-8", content: "a", target: "#a", title: "a" })
        .onTargetEvent("click", async (_event, { advance }) => {
          await handlerGate;
          await advance();
        })
        .build(),
      definitionA = workflowA.steps[0],
      stepB = createStep();
    if (!definitionA) throw new Error("Expected a step definition");
    const stepA = new ActiveStep(definitionA, workflowA.options);
    stepA.target = targetA as unknown as HTMLElement;
    stepB.target = targetB as unknown as HTMLElement;
    await driver.show(stepA, "advance", new AbortController().signal);
    targetA.dispatchEvent(new MockEvent("click"));
    await Promise.resolve();
    await driver.show(stepB, "advance", new AbortController().signal);
    release?.();
    await Promise.resolve();
    await Promise.resolve();
    assert.deepEqual(calls, []);
  });
  test("provides an event context and reports rejected event handlers", async () => {
    const controller = new AbortController();
    const { calls, driver } = installDriver();
    const target = createTarget();
    const workflow = new WorkflowBuilder<string>("event-context")
      .step({ id: "step-9", content: "a", target: "#a", title: "a" })
      .onTargetEvent("click", (_event, context) => {
        assert.equal(context.target, target);
        assert.equal(context.signal, controller.signal);
        assert.equal(context.props.get().title, "changed");
        assert.equal(context.initialProps, step.initialProps);
        assert.equal(context.initialProps.title, "a");
        assert.equal(context.direction, "previous");
        throw new Error("event failed");
      })
      .build();
    const definition = workflow.steps[0];
    if (!definition) throw new Error("Expected a step definition");
    const step = new ActiveStep(definition, workflow.options);
    step.target = target as unknown as HTMLElement;
    step.direction = "previous";
    step.props.set((current) => ({ ...current, title: "changed" }));

    await driver.show(step, "previous", controller.signal);
    target.dispatchEvent(new MockEvent("click"));
    await flushMicrotasks();

    assert.deepEqual(calls, ["error:event failed"]);
  });
  test("lets a target event handler block interaction live through its context", async () => {
    const { driver, elements } = installDriver();
    const target = createTarget();
    const workflow = new WorkflowBuilder<string>("event-interaction", {
      behavior: { allowInteraction: true },
    })
      .step({ id: "step-9", content: "a", target: "#a", title: "a" })
      .onTargetEvent("click", (_event, { props }) =>
        props.update({ behavior: { allowInteraction: false } }),
      )
      .build();
    const definition = workflow.steps[0];
    if (!definition) throw new Error("Expected a step definition");
    const step = new ActiveStep(definition, workflow.options);
    step.target = target as unknown as HTMLElement;

    await driver.show(step, "advance", new AbortController().signal);
    assert.equal(elements.popover.hasAttribute("aria-modal"), false);
    target.dispatchEvent(new MockEvent("click"));
    await flushMicrotasks();

    assert.equal(step.allowsInteraction(), false);
    assert.equal(elements.popover.getAttribute("aria-modal"), "true");
    assert.equal(target.hasAttribute("inert"), true);
  });
  test("lets a target event handler go to a step by id through its context", async () => {
    const { calls, driver } = installDriver();
    const target = createTarget();
    const workflow = new WorkflowBuilder<string>("event-go-to")
      .step({ id: "step-9", content: "a", target: "#a", title: "a" })
      .onTargetEvent("click", (_event, { goTo }) => goTo("billing"))
      .build();
    const definition = workflow.steps[0];
    if (!definition) throw new Error("Expected a step definition");
    const step = new ActiveStep(definition, workflow.options);
    step.target = target as unknown as HTMLElement;

    await driver.show(step, "advance", new AbortController().signal);
    target.dispatchEvent(new MockEvent("click"));
    await flushMicrotasks();

    assert.deepEqual(calls, ["goTo:billing"]);
  });
  test("ignores an event handler rejection after the active step changes", async () => {
    let release: (() => void) | undefined;
    const handlerGate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const { calls, driver } = installDriver();
    const targetA = createTarget();
    const targetB = createTarget();
    const workflowA = new WorkflowBuilder<string>("stale-event-error")
      .step({ id: "step-10", content: "a", target: "#a", title: "a" })
      .onTargetEvent("click", async () => {
        await handlerGate;
        throw new Error("stale event failed");
      })
      .build();
    const definitionA = workflowA.steps[0];
    if (!definitionA) throw new Error("Expected a step definition");
    const stepA = new ActiveStep(definitionA, workflowA.options);
    const stepB = createStep();
    stepA.target = targetA as unknown as HTMLElement;
    stepB.target = targetB as unknown as HTMLElement;

    await driver.show(stepA, "advance", new AbortController().signal);
    targetA.dispatchEvent(new MockEvent("click"));
    await Promise.resolve();
    await driver.show(stepB, "advance", new AbortController().signal);
    release?.();
    await flushMicrotasks();

    assert.deepEqual(calls, []);
  });
  test("ignores an event handler rejection after its operation is aborted", async () => {
    let release: (() => void) | undefined;
    const handlerGate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const operation = new AbortController();
    const { calls, driver } = installDriver();
    const target = createTarget();
    const workflow = new WorkflowBuilder<string>("aborted-event-error")
      .step({ id: "step-11", content: "a", target: "#a", title: "a" })
      .onTargetEvent("click", async () => {
        await handlerGate;
        throw new Error("aborted event failed");
      })
      .build();
    const definition = workflow.steps[0];
    if (!definition) throw new Error("Expected a step definition");
    const step = new ActiveStep(definition, workflow.options);
    step.target = target as unknown as HTMLElement;

    await driver.show(step, "advance", operation.signal);
    target.dispatchEvent(new MockEvent("click"));
    await Promise.resolve();
    operation.abort();
    release?.();
    await flushMicrotasks();

    assert.deepEqual(calls, []);
  });
  test("reports a live event handler rejection after UI resources remount", async () => {
    let release: (() => void) | undefined;
    const handlerGate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const operation = new AbortController();
    const { calls, driver } = installDriver();
    const target = createTarget();
    const workflow = new WorkflowBuilder<string>("remounted-event-error")
      .step({ id: "step-12", content: "a", target: "#a", title: "a" })
      .onTargetEvent("click", async () => {
        await handlerGate;
        throw new Error("live event failed");
      })
      .build();
    const definition = workflow.steps[0];
    if (!definition) throw new Error("Expected a step definition");
    const step = new ActiveStep(definition, workflow.options);
    step.target = target as unknown as HTMLElement;

    await driver.show(step, "advance", operation.signal);
    target.dispatchEvent(new MockEvent("click"));
    await Promise.resolve();
    driver.registerRoot(document.createElement("section") as unknown as HTMLElement);
    await flushMicrotasks();
    release?.();
    await flushMicrotasks();

    assert.deepEqual(calls, ["error:live event failed"]);
  });
  test("catches up with a target that moved during the entrance", async () => {
    const { driver, elements } = installDriver();
    const step = createStep();
    const target = createTarget();
    step.target = target as unknown as HTMLElement;
    animationMode = "controlled";
    const showing = driver.show(step, "advance", new AbortController().signal);
    await flushMicrotasks();
    const path = elements.overlay.querySelector("path");
    assert.ok(path);
    const entered = path.getAttribute("d");
    target.setRect({ height: 20, left: 10, top: 300, width: 20 });
    resolveAnimations(0);
    await showing;
    flushFrame();
    assert.notEqual(path.getAttribute("d"), entered);
    assert.match(path.getAttribute("d") ?? "", / M2,300 /);
  });
  test("keeps the latest cutout when an overlay change ends after the target moved", async () => {
    const { driver, elements } = installDriver();
    const step = createStep();
    const target = createTarget();
    step.target = target as unknown as HTMLElement;
    await driver.show(step, "advance", new AbortController().signal);
    animationMode = "controlled";
    const start = createdAnimations.length;
    step.props.update({ overlay: { color: "red" } });
    flushFrame();
    target.setRect({ height: 20, left: 10, top: 300, width: 20 });
    flushFrame();
    resolveAnimations(start);
    await flushMicrotasks();
    const path = elements.overlay.querySelector("path");
    assert.match(path?.getAttribute("d") ?? "", / M2,300 /);
  });
  test("ignores a click and a keydown that started before the step was presented", async () => {
    const { calls, driver } = installDriver();
    let now = 100;
    Object.assign(window, { performance: { now: () => now } });
    const step = createStep({ overlayClick: "cancel" });
    step.target = createTarget() as unknown as HTMLElement;
    await driver.show(step, "advance", new AbortController().signal);
    const outside = document.createElement("div");
    const send = (event: MockEvent, timeStamp: number) =>
      window.dispatchEvent(Object.assign(event, { target: outside, timeStamp }));
    send(new MockEvent("click"), 99);
    send(new MockKeyboardEvent("keydown", { key: "Enter" }), 99);
    assert.deepEqual(calls, []);
    now = 200;
    send(new MockEvent("click"), 150);
    assert.deepEqual(calls, ["cancel"]);
  });
  test("stays hidden when hidden again while the popover was coming back", async () => {
    const { driver, elements } = installDriver();
    const step = createStep();
    step.target = createTarget() as unknown as HTMLElement;
    await driver.show(step, "advance", new AbortController().signal);
    driver.setPopoverHidden(true);
    await flushMicrotasks();
    animationMode = "controlled";
    const start = createdAnimations.length;
    driver.setPopoverHidden(false);
    driver.setPopoverHidden(true);
    resolveAnimations(start);
    await flushMicrotasks();
    assert.equal(elements.popover.getAttribute("aria-hidden"), "true");
    assert.equal(opacityOf(elements.popover), "0");
  });
  test("gives target events and a scroll back a live signal after a refused navigation", async () => {
    const { calls, driver } = installDriver();
    const signals: AbortSignal[] = [];
    const definition = new WorkflowBuilder<string>("resumed")
      .step({ id: "resumed", content: "a", target: "#a" })
      .onTargetEvent("click", async (_event, context) => {
        signals.push(context.signal);
        await context.advance();
      })
      .build();
    const step = new ActiveStep(definition.steps[0] as never, definition.options);
    const target = createTarget();
    step.target = target as unknown as HTMLElement;
    const refused = new AbortController();
    const resumed = new AbortController();
    await driver.show(step as never, "advance", refused.signal);
    refused.abort();
    assert.equal(driver.resume(step as never, resumed.signal), false);
    target.dispatchEvent(new MockEvent("click"));
    await flushMicrotasks();
    assert.deepEqual(signals, [resumed.signal]);
    assert.deepEqual(calls, ["advance"]);
  });
  test("keeps live event navigation available after UI resources remount", async () => {
    let release: (() => void) | undefined;
    const handlerGate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const operation = new AbortController();
    const { calls, driver } = installDriver();
    const target = createTarget();
    const workflow = new WorkflowBuilder<string>("remounted-event-command")
      .step({ id: "step-13", content: "a", target: "#a", title: "a" })
      .onTargetEvent("click", async (_event, { advance }) => {
        await handlerGate;
        await advance();
      })
      .build();
    const definition = workflow.steps[0];
    if (!definition) throw new Error("Expected a step definition");
    const step = new ActiveStep(definition, workflow.options);
    step.target = target as unknown as HTMLElement;

    await driver.show(step, "advance", operation.signal);
    target.dispatchEvent(new MockEvent("click"));
    await Promise.resolve();
    driver.registerRoot(document.createElement("section") as unknown as HTMLElement);
    await flushMicrotasks();
    release?.();
    await flushMicrotasks();

    assert.deepEqual(calls, ["advance"]);
  });
  test("rejects a pre-aborted show before it scrolls or activates", async () => {
    const { driver } = installDriver(),
      target = createTarget();
    target.setRect({ height: 20, left: 10, top: 2000, width: 20 });
    let scrolls = 0;
    target.scrollIntoView = () => {
      scrolls += 1;
    };
    const step = createStep();
    step.target = target as unknown as HTMLElement;
    const controller = new AbortController();
    controller.abort();
    await assert.rejects(() => driver.show(step, "advance", controller.signal), {
      name: "AbortError",
    });
    assert.equal(scrolls, 0);
    assert.equal(TestResizeObserver.instances.length, 0);
    assert.equal(window.listeners.get("keydown")?.size ?? 0, 0);
  });
  test("uses instant scroll when reduced motion overrides developer animation settings", async () => {
    reducedMotion = true;
    const { driver } = installDriver();
    const target = createTarget();
    target.setRect({ height: 20, left: 10, top: 2000, width: 20 });
    let scrollOptions: ScrollIntoViewOptions | undefined;
    target.scrollIntoView = (options?: ScrollIntoViewOptions) => {
      scrollOptions = options;
    };
    const workflow = new WorkflowBuilder<string>("reduced-motion-scroll", {
      animated: true,
      behavior: { scroll: { behavior: "smooth" } },
    })
      .step({ id: "step-14", content: "content", target: "#target", title: "title" })
      .build();
    const definition = workflow.steps[0];
    if (!definition) throw new Error("Expected one workflow step");
    const step = new ActiveStep(definition, workflow.options);
    step.target = target as unknown as HTMLElement;

    await driver.show(step, "advance", new AbortController().signal);

    assert.deepEqual(scrollOptions, {
      behavior: "instant",
      block: "center",
      inline: "nearest",
    });
  });
  test("brings the spotlight in without waiting for the scroll to settle", async () => {
    installScroller();
    const { driver, elements } = installDriver();
    const step = createStep();
    step.target = createOffscreenTarget() as unknown as HTMLElement;
    const path = elements.overlay.querySelector("path");

    const showing = driver.show(step, "advance", new AbortController().signal);
    await flushMicrotasks();

    assert.equal(hasAnimationFor(path), true, "the spotlight enters immediately");
    assert.equal(hasAnimationFor(elements.popover), false, "the popover waits for the scroll");
    assert.equal(hasAnimationFor(elements.pointer), false, "the pointer waits with it");

    await flushFrames(4);
    await showing;

    assert.equal(hasAnimationFor(elements.popover), true);
    assert.equal(hasAnimationFor(elements.pointer), true);
  });
  test("holds the popover back until the page has stopped moving", async () => {
    const scroller = installScroller();
    const { driver, elements } = installDriver();
    const step = createStep();
    step.target = createOffscreenTarget() as unknown as HTMLElement;

    const showing = driver.show(step, "advance", new AbortController().signal);
    await flushMicrotasks();

    // Two frames of travel: the sentinel must not call it settled.
    scroller.scrollTop = 600;
    await flushFrames(2);
    scroller.scrollTop = 1200;
    await flushFrames(2);
    assert.equal(hasAnimationFor(elements.popover), false);

    await flushFrames(4);
    await showing;
    assert.equal(hasAnimationFor(elements.popover), true);
  });
  test("holds the popover back while a container, not the document, scrolls", async () => {
    // The document's offset never moves: only the target, carried by its container, does.
    installScroller();
    const { driver, elements } = installDriver();
    const step = createStep();
    const target = createOffscreenTarget();
    step.target = target as unknown as HTMLElement;

    const showing = driver.show(step, "advance", new AbortController().signal);
    await flushMicrotasks();

    // Long enough that a sentinel blind to the container would call it settled midway.
    for (let top = 1900; top >= 400; top -= 100) {
      target.setRect({ height: 20, left: 10, top, width: 20 });
      await flushFrames(2);
    }
    assert.equal(hasAnimationFor(elements.popover), false, "the popover waits for the container");

    await flushFrames(12);
    await showing;
    assert.equal(hasAnimationFor(elements.popover), true);
  });
  test("places the popover on the rect the target settles at", async () => {
    const scroller = installScroller();
    const { driver, elements } = installDriver();
    const step = createStep();
    const target = createOffscreenTarget();
    step.target = target as unknown as HTMLElement;

    const showing = driver.show(step, "advance", new AbortController().signal);
    await flushMicrotasks();
    // The page travels, carrying the target up into view as a real scroll would.
    scroller.scrollTop = 1600;
    target.setRect({ height: 20, left: 10, top: 400, width: 20 });
    await flushFrames(5);
    await showing;

    const settled = translateY(elements.popover.style.transform);
    assert.ok(settled !== null, "the popover should have been placed");
    assert.ok(
      settled !== null && settled < 800,
      `expected the popover inside the viewport, got ${settled}`,
    );
  });
  test("does not freeze on a target lost while the step is still scrolling", async () => {
    installScroller();
    const { calls, driver } = installDriver();
    const step = createStep();
    const target = createOffscreenTarget();
    step.target = target as unknown as HTMLElement;

    const showing = driver.show(step, "advance", new AbortController().signal);
    await flushMicrotasks();
    target.isConnected = false;
    await flushFrames(2);

    // A freeze here would never be undone: the controller only recovers a lost
    // target once the tour is active, which it is not until `show()` resolves.
    assert.deepEqual(calls, []);

    await flushFrames(4);
    await showing;
  });
  test("leaves a fully visible target where it is", async () => {
    installScroller();
    const { driver } = installDriver();
    const step = createStep();
    const target = createTarget();
    let scrolls = 0;
    target.scrollIntoView = () => {
      scrolls += 1;
    };
    step.target = target as unknown as HTMLElement;

    await driver.show(step, "advance", new AbortController().signal);

    assert.equal(scrolls, 0);
  });
  test("scrolls a target whose bottom edge falls outside the viewport", async () => {
    installScroller();
    const { driver } = installDriver();
    const step = createStep();
    const target = createTarget();
    // Viewport is 1200x800 here, so the last twenty pixels are cut off.
    target.setRect({ height: 40, left: 10, top: 780, width: 20 });
    let scrolls = 0;
    target.scrollIntoView = () => {
      scrolls += 1;
    };
    step.target = target as unknown as HTMLElement;

    const showing = driver.show(step, "advance", new AbortController().signal);
    await flushFrames(4);
    await showing;

    assert.equal(scrolls, 1);
  });
  function startAnchoredScroll() {
    const scroller = Object.assign(installScroller(), {
      scrollHeight: 2400,
      clientHeight: 800,
      scrollWidth: 400,
      clientWidth: 400,
    });
    const { driver, elements } = installDriver();
    const step = createStep();
    const target = createOffscreenTarget();
    step.target = target as unknown as HTMLElement;
    const overlay = elements.overlay;
    overlay.setRect({ height: 800, width: 400, left: 0, top: 0 });
    const controller = new AbortController();
    const showing = driver.show(step, "advance", controller.signal);
    return { controller, overlay, scroller, showing, target };
  }

  test("restores a fixed backdrop when the automatic scroll is cancelled", async () => {
    const { controller, overlay, showing } = startAnchoredScroll();
    await flushMicrotasks();
    assert.equal(overlay.style.getPropertyValue("height"), "2400px");
    controller.abort();
    await assert.rejects(showing, { name: "AbortError" });
    assert.equal(overlay.style.getPropertyValue("position"), "fixed");
    assert.equal(overlay.style.getPropertyValue("height"), "max(100%, 100lvh)");
  });

  test("anchors the spotlight to the document until smooth scroll settles", async () => {
    const { overlay, scroller, showing, target } = startAnchoredScroll();
    const path = overlay.querySelector("path");
    await flushMicrotasks();
    assert.equal(overlay.style.getPropertyValue("position"), "absolute");
    const initial = path?.getAttribute("d");
    assert.ok(initial);
    scroller.scrollTop = 1200;
    target.setRect({ height: 20, left: 10, top: 800, width: 20 });
    await flushFrames(1);
    assert.equal(path?.getAttribute("d"), initial);
    // A nested scroll changes the document coordinates too.
    target.setRect({ height: 20, left: 10, top: 400, width: 20 });
    await flushFrames(1);
    assert.notEqual(path?.getAttribute("d"), initial);
    await flushFrames(6);
    await showing;
    assert.equal(overlay.style.getPropertyValue("position"), "fixed");
    assert.match(path?.getAttribute("d") ?? "", / M2,400 /);
  });
  test("moves the spotlight with the page instead of animating its geometry", async () => {
    const scroller = installScroller();
    const { driver, elements } = installDriver();
    const first = createStep();
    const target = createTarget();
    first.target = target as unknown as HTMLElement;
    await driver.show(first, "advance", new AbortController().signal);

    const path = elements.overlay.querySelector("path");
    const second = createStep();
    target.setRect({ height: 20, left: 10, top: 2000, width: 20 });
    second.target = target as unknown as HTMLElement;
    const start = createdAnimations.length;

    const showing = driver.show(second, "advance", new AbortController().signal, () => {});
    await flushMicrotasks();

    // An animation on the `d` property overrides the inline value for as long
    // as it runs, so the cutout would land on the target's pre-scroll rect and
    // jump. The tracking loop drives it instead.
    assert.equal(hasAnimationFor(path, start), false);

    scroller.scrollTop = 1600;
    target.setRect({ height: 20, left: 10, top: 400, width: 20 });
    await flushFrames(6);
    await showing;
  });
  test("does not call a scroll settled before it has had a chance to start", async () => {
    const scroller = installScroller();
    const { driver, elements } = installDriver();
    const step = createStep();
    step.target = createOffscreenTarget() as unknown as HTMLElement;

    const showing = driver.show(step, "advance", new AbortController().signal);
    await flushMicrotasks();

    // A smooth scroll does not move on the frame it was asked for. Two still
    // frames at the start must not read as "already arrived".
    await flushFrames(2);
    scroller.scrollTop = 900;
    await flushFrames(2);
    assert.equal(hasAnimationFor(elements.popover), false);

    await flushFrames(6);
    await showing;
    assert.equal(hasAnimationFor(elements.popover), true);
  });
  test("does not wait for a scroll while the document is hidden", async () => {
    installScroller();
    document.visibilityState = "hidden";
    const { driver, elements } = installDriver();
    const step = createStep();
    step.target = createOffscreenTarget() as unknown as HTMLElement;

    // No frames are flushed: a hidden document neither animates a smooth
    // scroll nor runs frames often enough to watch one settle.
    await driver.show(step, "advance", new AbortController().signal);

    assert.equal(hasAnimationFor(elements.popover), true);
  });
  test("waits for nothing when the step opts out of scrolling", async () => {
    installScroller();
    const { driver, elements } = installDriver();
    const step = createStep({ autoScroll: false });
    const target = createOffscreenTarget();
    let scrolls = 0;
    target.scrollIntoView = () => {
      scrolls += 1;
    };
    step.target = target as unknown as HTMLElement;

    await driver.show(step, "advance", new AbortController().signal);

    assert.equal(scrolls, 0);
    assert.equal(hasAnimationFor(elements.popover), true);
  });
  test("releases modal ownership when an active show is aborted", async () => {
    animationMode = "controlled";
    const first = installDriver(),
      target = createTarget(),
      step = createStep(),
      operation = new AbortController();
    step.target = target as unknown as HTMLElement;
    const showing = first.driver.show(step, "advance", operation.signal);
    await Promise.resolve();
    // The page only becomes inert once the popover is presented, so an aborted entrance leaves
    // nothing behind and never blocks the next modal tour.
    assert.equal(target.getAttribute("inert"), null);

    operation.abort();
    await assert.rejects(() => showing, { name: "AbortError" });

    assert.equal(target.getAttribute("inert"), null);
    assert.equal(first.elements.popover.getAttribute("aria-modal"), null);
    animationMode = "resolved";
    const second = installDriver(),
      secondStep = createStep();
    secondStep.target = createTarget() as unknown as HTMLElement;
    await second.driver.show(secondStep, "advance", new AbortController().signal);
    second.driver.dispose();
  });
  test("releases modal ownership when showing the step fails", async () => {
    const first = installDriver(),
      target = createTarget(),
      step = createStep();
    step.target = target as unknown as HTMLElement;
    Object.defineProperty(target, "getBoundingClientRect", {
      value: () => {
        throw new Error("geometry failed");
      },
    });

    await assert.rejects(
      () => first.driver.show(step, "advance", new AbortController().signal),
      /geometry failed/,
    );
    assert.equal(first.elements.popover.getAttribute("aria-modal"), null);

    const second = installDriver(),
      secondStep = createStep();
    secondStep.target = createTarget() as unknown as HTMLElement;
    await second.driver.show(secondStep, "advance", new AbortController().signal);
    second.driver.dispose();
  });
  test("rejects a mid-animation clear and leaves no listeners, observer, or animation continuation", async () => {
    const { driver } = installDriver(),
      step = createStep();
    step.target = createTarget() as unknown as HTMLElement;
    await driver.show(step, "advance", new AbortController().signal);
    animationMode = "controlled";
    createdAnimations = [];
    const controller = new AbortController();
    const clearing = driver.clear(controller.signal);
    await Promise.resolve();
    controller.abort();
    await assert.rejects(() => clearing, { name: "AbortError" });
    resolveAnimations(0);
    assert.equal(
      TestResizeObserver.instances.every((observer) => observer.disconnected),
      true,
    );
    assert.equal(window.listeners.get("keydown")?.size ?? 0, 0);
    assert.equal(
      createdAnimations.some((animation) => animation.committed),
      false,
    );
  });
  test("keeps a newer shown step active when older show and clear animations settle later", async () => {
    animationMode = "controlled";
    const { driver, elements } = installDriver(),
      targetA = createTarget(),
      targetB = createTarget(),
      stepA = createStep(),
      stepB = createStep();
    stepA.target = targetA as unknown as HTMLElement;
    stepB.target = targetB as unknown as HTMLElement;
    const shownA = driver.show(stepA, "advance", new AbortController().signal);
    await Promise.resolve();
    const clearA = driver.clear(new AbortController().signal);
    const bStart = createdAnimations.length;
    const shownB = driver.show(stepB, "advance", new AbortController().signal);
    await Promise.resolve();
    resolveAnimations(bStart);
    await shownB;
    resolveAnimations(0, bStart);
    await assert.rejects(() => shownA, { name: "AbortError" });
    await assert.rejects(() => clearA, { name: "AbortError" });
    assert.equal(document.activeElement, elements.advance);
    assert.equal(TestResizeObserver.instances.length, 0);
    assert.equal(elements.popover.style.values.get("opacity"), "1");
  });
  test("cancels pending show animations on disposal without late activation or DOM writes", async () => {
    animationMode = "controlled";
    const { driver, elements } = installDriver(),
      step = createStep();
    step.target = createTarget() as unknown as HTMLElement;
    const shown = driver.show(step, "advance", new AbortController().signal);
    await Promise.resolve();
    driver.dispose();
    resolveAnimations(0);
    await assert.rejects(() => shown, { name: "AbortError" });
    assert.equal(TestResizeObserver.instances.length, 0);
    assert.equal(window.listeners.get("keydown")?.size ?? 0, 0);
    assert.equal(elements.popover.getAttribute("aria-hidden"), null);
    assert.equal(
      createdAnimations.some((animation) => animation.cancelled),
      true,
    );
  });

  test("rejects show when the commit callback rejects without activating resources", async () => {
    const { driver } = installDriver();
    const step = createStep();
    step.target = createTarget() as unknown as HTMLElement;
    const failure = new Error("commit failed");

    await assert.rejects(
      () =>
        driver.show(step, "advance", new AbortController().signal, () => Promise.reject(failure)),
      (error) => error === failure,
    );

    assert.equal((driver as unknown as { active: boolean }).active, false);
    assert.equal(TestMutationObserver.instances.length, 0);
    assert.equal(window.listeners.get("keydown")?.size ?? 0, 0);
  });

  for (const layer of ["overlay", "popover", "pointer"] as const) {
    test(`rejects show when the ${layer} appearance animation rejects`, async () => {
      animationMode = "controlled";
      const { driver, elements } = installDriver();
      const step = createStep({ allowInteraction: true });
      step.target = createTarget() as unknown as HTMLElement;
      const failure = new Error(`${layer} animation failed`);
      const showing = driver.show(step, "advance", new AbortController().signal);
      await flushMicrotasks();
      const target =
        layer === "overlay"
          ? elements.overlay.querySelector("path")
          : layer === "popover"
            ? elements.popover
            : elements.pointer;
      const animation = createdAnimations.find((candidate) => candidate.target === target);
      assert.ok(animation, `Expected a ${layer} animation`);
      const remainingAnimations = createdAnimations.filter((candidate) => candidate !== animation);
      let settledRemainingAnimations = 0;
      for (const remaining of remainingAnimations) {
        void remaining.finished.then(
          () => {
            settledRemainingAnimations += 1;
          },
          () => {
            settledRemainingAnimations += 1;
          },
        );
      }
      animation.reject(failure);

      await assert.rejects(
        () => showing,
        (error) => error === failure,
      );
      assert.equal(settledRemainingAnimations, 0);
      for (const remaining of remainingAnimations) remaining.resolve();
      await Promise.all(remainingAnimations.map((remaining) => remaining.finished));
      assert.equal(TestResizeObserver.instances.length, 0);
      assert.equal(window.listeners.get("keydown")?.size ?? 0, 0);
    });
  }

  test("shows successfully without optional overlay or pointer layers", async () => {
    const { commands } = createCommands();
    const driver = new DomTourViewDriver<string>(commands);
    const elements = createElements();
    driver.registerRoot(elements.root as unknown as HTMLElement);
    driver.registerPopover(elements.popover as unknown as HTMLElement);
    const step = createStep({ allowInteraction: true });
    step.target = createTarget() as unknown as HTMLElement;

    await driver.show(step, "advance", new AbortController().signal);

    assert.equal(TestMutationObserver.instances.length, 1);
    driver.dispose();
  });

  test("settles all layer cleanup failures without replacing a prior show failure", async () => {
    const { driver } = installDriver();
    const step = createStep();
    step.target = createTarget() as unknown as HTMLElement;
    const showFailure = new Error("show failed");

    await assert.rejects(
      () =>
        driver.show(step, "advance", new AbortController().signal, () =>
          Promise.reject(showFailure),
        ),
      (error) => error === showFailure,
    );

    animationMode = "controlled";
    createdAnimations = [];
    const clearing = driver.clear(new AbortController().signal);
    await flushMicrotasks();
    for (const animation of createdAnimations) animation.reject(new Error("cleanup failed"));
    await clearing;
  });

  test("reports a current-generation remount appearance failure", async () => {
    const { calls, driver, elements } = installDriver();
    const step = createStep();
    step.target = createTarget() as unknown as HTMLElement;
    await driver.show(step, "advance", new AbortController().signal);
    animationMode = "controlled";
    createdAnimations = [];
    const replacement = document.createElementNS("svg", "svg");
    const path = document.createElementNS("svg", "path");
    replacement.append(path);
    elements.root.append(replacement);
    const failure = new Error("remount failed");

    driver.registerOverlay(replacement as unknown as SVGSVGElement);
    await flushMicrotasks();
    const animation = createdAnimations.find((candidate) => candidate.target === path);
    assert.ok(animation, "Expected a replacement overlay animation");
    animation.reject(failure);
    resolveAnimations(0);
    await flushMicrotasks();

    assert.deepEqual(calls, ["error:remount failed"]);
  });

  test("ignores a stale-generation remount appearance failure", async () => {
    const { calls, driver, elements } = installDriver();
    const step = createStep();
    step.target = createTarget() as unknown as HTMLElement;
    await driver.show(step, "advance", new AbortController().signal);
    const replacement = document.createElementNS("svg", "svg");
    const path = document.createElementNS("svg", "path");
    const failure = new Error("stale remount failed");
    const animate = path.animate.bind(path);
    let replaced = false;
    Object.defineProperty(path, "animate", {
      value: (
        keyframes: Keyframe[] | PropertyIndexedKeyframes,
        options?: number | KeyframeAnimationOptions,
      ) => {
        if (replaced) return animate(keyframes, options);
        replaced = true;
        driver.registerRoot(document.createElement("section") as unknown as HTMLElement);
        return {
          cancel() {},
          commitStyles() {},
          finished: Promise.reject(failure),
        };
      },
    });
    replacement.append(path);
    elements.root.append(replacement);

    driver.registerOverlay(replacement as unknown as SVGSVGElement);
    await flushMicrotasks();

    assert.deepEqual(calls, []);
  });

  describe("user scroll", () => {
    async function showStep(options: Parameters<typeof createStep>[0] = {}) {
      const timers = installManualTimers();
      installScroller();
      const installed = installDriver();
      const step = createStep({ allowInteraction: true, ...options });
      const target = createTarget();
      let scrolls = 0;
      target.scrollIntoView = () => {
        scrolls += 1;
      };
      step.target = target as unknown as HTMLElement;
      await installed.driver.show(step, "advance", new AbortController().signal);
      return {
        ...installed,
        target,
        timers,
        get scrolls() {
          return scrolls;
        },
      };
    }
    const offscreen = { height: 20, left: 10, top: 2000, width: 20 };

    test("keeps the popover visible when scroll anchoring leaves the target still", async () => {
      const handle = await showStep();
      scrollPage();
      await flushMicrotasks();
      assert.equal(opacityOf(handle.elements.popover), "1");
      assert.deepEqual(handle.timers.pending(), []);
    });

    test("steps the popover and pointer aside while the spotlight keeps tracking", async () => {
      const { driver, elements, target, timers } = await showStep();
      const updates = countDriverPositionUpdates(driver);

      target.setRect({ height: 20, left: 10, top: 300, width: 20 });
      scrollPage();
      await flushMicrotasks();
      await flushFrames(1);

      assert.equal(opacityOf(elements.popover), "0");
      assert.equal(
        elements.popover.getAttribute("aria-hidden"),
        null,
        "the popover stays exposed to assistive technology",
      );
      assert.equal(elements.pointer.getAttribute("aria-hidden"), "true");
      assert.ok(updates.overlay.count > 0, "the spotlight follows the target");
      assert.equal(updates.popover.count, 0);
      assert.equal(updates.pointer.count, 0);
      assert.deepEqual(timers.pending(), [150]);
    });

    test("brings the step back where it is once the page is still over a visible target", async () => {
      const handle = await showStep();

      handle.target.setRect({ height: 20, left: 10, top: 300, width: 20 });
      scrollPage();
      await flushMicrotasks();
      scrollPage();
      assert.deepEqual(handle.timers.pending(), [150], "each scroll rearms the same wait");
      handle.timers.run(150);
      await flushMicrotasks();

      assert.equal(opacityOf(handle.elements.popover), "1");
      assert.equal(handle.elements.pointer.getAttribute("aria-hidden"), null);
      assert.equal(handle.scrolls, 0);
      assert.deepEqual(handle.timers.pending(), []);
    });

    test("scrolls a target left off screen back after the return delay", async () => {
      const handle = await showStep();

      handle.target.setRect(offscreen);
      scrollPage();
      handle.timers.run(150);
      await flushMicrotasks();
      assert.equal(opacityOf(handle.elements.popover), "0");
      assert.equal(handle.scrolls, 0);
      assert.deepEqual(handle.timers.pending(), [500]);

      handle.timers.run(500);
      assert.equal(handle.scrolls, 1);
      handle.target.setRect({ height: 20, left: 10, top: 390, width: 20 });
      await flushFrames(12);
      await flushMicrotasks();

      assert.equal(opacityOf(handle.elements.popover), "1");
      const settled = translateY(handle.elements.popover.style.transform);
      assert.ok(settled !== null && settled < 800, `expected the popover in view, got ${settled}`);
    });

    test("waits the step's own return delay", async () => {
      const handle = await showStep({ returnDelay: 1200 });

      handle.target.setRect(offscreen);
      scrollPage();
      handle.timers.run(150);

      assert.deepEqual(handle.timers.pending(), [1200]);
    });

    test("starts the wait over when the user scrolls again before the return", async () => {
      const handle = await showStep();

      handle.target.setRect(offscreen);
      scrollPage();
      handle.timers.run(150);
      scrollPage();

      assert.deepEqual(handle.timers.pending(), [150]);
      assert.equal(handle.scrolls, 0);
    });

    for (const options of [{ returnDelay: false as const }, { autoScroll: false }]) {
      test(`leaves the page where the user put it with ${JSON.stringify(options)}`, async () => {
        const handle = await showStep(options);

        handle.target.setRect(offscreen);
        scrollPage();
        handle.timers.run(150);
        await flushMicrotasks();

        assert.equal(handle.scrolls, 0);
        assert.equal(opacityOf(handle.elements.popover), "1");
        assert.deepEqual(handle.timers.pending(), []);
      });
    }

    test("hands the page back when the user scrolls against the return", async () => {
      const handle = await showStep();

      handle.target.setRect(offscreen);
      scrollPage();
      handle.timers.run(150);
      handle.timers.run(500);
      assert.equal(handle.scrolls, 1);
      document.dispatchEvent(new MockEvent("wheel", { target: document as unknown as MockNode }));
      await flushFrames(12);
      await flushMicrotasks();

      assert.equal(opacityOf(handle.elements.popover), "0", "the return does not finish");
      assert.deepEqual(handle.timers.pending(), [150]);

      handle.target.setRect({ height: 20, left: 10, top: 300, width: 20 });
      handle.timers.run(150);
      await flushMicrotasks();

      assert.equal(opacityOf(handle.elements.popover), "1");
      assert.equal(handle.scrolls, 1);
    });

    test("does not read an instant scroll back as the user scrolling", async () => {
      reducedMotion = true;
      const handle = await showStep();

      handle.target.setRect(offscreen);
      scrollPage();
      handle.timers.run(150);
      handle.timers.run(500);
      assert.equal(handle.scrolls, 1);
      handle.target.setRect({ height: 20, left: 10, top: 390, width: 20 });
      // The browser fires the instant jump's scroll event with the next frame, after the microtasks.
      await flushMicrotasks();
      scrollPage();
      await flushFrames(12);
      await flushMicrotasks();

      assert.equal(opacityOf(handle.elements.popover), "1");
      assert.equal(handle.elements.pointer.getAttribute("aria-hidden"), null);
      assert.deepEqual(handle.timers.pending(), []);
    });

    test("only reacts to scrollers that move the target", async () => {
      const handle = await showStep();

      document.dispatchEvent(new MockEvent("scroll", { target: handle.elements.popover }));
      assert.equal(opacityOf(handle.elements.popover), "1");
      assert.deepEqual(handle.timers.pending(), []);

      const container = document.createElement("div");
      document.body.append(container);
      container.append(handle.target);
      handle.target.setRect({ height: 20, left: 10, top: 300, width: 20 });
      document.dispatchEvent(new MockEvent("scroll", { target: container }));
      await flushMicrotasks();
      assert.equal(opacityOf(handle.elements.popover), "0");
    });

    test("ignores scrolling on a step that locks it", async () => {
      const handle = await showStep({ allowScroll: false });

      handle.target.setRect({ height: 20, left: 10, top: 300, width: 20 });
      scrollPage();
      await flushMicrotasks();

      assert.equal(opacityOf(handle.elements.popover), "1");
      assert.deepEqual(handle.timers.pending(), []);
    });

    test("drops a pending return when the tour is cleared", async () => {
      const handle = await showStep();

      handle.target.setRect(offscreen);
      scrollPage();
      handle.timers.run(150);
      await handle.driver.clear(new AbortController().signal);

      assert.deepEqual(handle.timers.pending(), []);
      assert.equal(handle.scrolls, 0);
    });

    test("keeps a popover the consumer hid out of sight once the page is still", async () => {
      const handle = await showStep();
      handle.driver.setPopoverHidden(true);
      await flushMicrotasks();

      handle.target.setRect({ height: 20, left: 10, top: 300, width: 20 });
      scrollPage();
      await flushMicrotasks();
      handle.timers.run(150);
      await flushMicrotasks();

      assert.equal(opacityOf(handle.elements.popover), "0");
      assert.equal(handle.elements.popover.getAttribute("aria-hidden"), "true");
      assert.equal(
        handle.elements.pointer.getAttribute("aria-hidden"),
        null,
        "the pointer returns",
      );
    });

    test("brings the popover back when the target is lost mid-scroll", async () => {
      const handle = await showStep();

      handle.target.setRect({ height: 20, left: 10, top: 300, width: 20 });
      scrollPage();
      await flushMicrotasks();
      handle.target.isConnected = false;
      await flushFrames(1);
      await flushMicrotasks();

      assert.deepEqual(handle.calls, ["targetDisconnected"]);
      assert.equal(opacityOf(handle.elements.popover), "1");
      assert.deepEqual(handle.timers.pending(), []);
    });
  });

  describe("frozen presentation recovery", () => {
    test("freezes on a lost target without disappearing, and keeps focus guard and scroll lock engaged", async () => {
      const { calls, driver, elements } = installDriver();
      // `allowScroll` defaults to true, so the lock only engages on a step
      // that opts out — the point here is that freezing keeps whatever the
      // step asked for, not that a lock is engaged by default.
      const step = createStep({ allowScroll: false });
      const target = createTarget();
      step.target = target as unknown as HTMLElement;
      await driver.show(step, "advance", new AbortController().signal);
      flushFrame();
      const overlayPath = elements.overlay.querySelector("path");
      assert.ok(overlayPath);
      const framedPath = overlayPath.style.getPropertyValue("d");
      const internals = driver as unknown as {
        focusGuard: { active: boolean };
        scrollLock: { document: Document | null };
      };
      assert.equal(internals.focusGuard.active, true);
      assert.equal(internals.scrollLock.document !== null, true);

      target.isConnected = false;
      flushFrame();
      await flushMicrotasks();

      assert.deepEqual(calls, ["targetDisconnected"]);
      // Still mounted at its last known position: no disappear animation ran,
      // and the loop that would keep polling a dead target has stopped.
      assert.equal(overlayPath.style.getPropertyValue("d"), framedPath);
      assert.equal(animationFrames.length, 0);
      assert.equal(internals.focusGuard.active, true);
      assert.equal(internals.scrollLock.document !== null, true);
    });

    test("animates the cutout to the new target instead of snapping or replaying appear()", async () => {
      const { driver, elements } = installDriver();
      const step = createStep();
      const target = createTarget();
      step.target = target as unknown as HTMLElement;
      await driver.show(step, "advance", new AbortController().signal);
      flushFrame();
      const overlayPath = elements.overlay.querySelector("path");
      assert.ok(overlayPath);
      const updates = countDriverPositionUpdates(driver);

      target.isConnected = false;
      flushFrame();
      await flushMicrotasks();
      assert.equal(animationFrames.length, 0);

      createdAnimations.length = 0;
      const newTarget = createTarget();
      newTarget.setRect({ height: 40, left: 200, top: 200, width: 40 });
      step.target = newTarget as unknown as HTMLElement;
      await driver.retarget(step, new AbortController().signal);

      // A target that reappears elsewhere is a pure geometry jump, which the
      // per-frame loop would snap through: the cutout has to be walked over.
      const move = createdAnimations.filter((animation) => animation.target === overlayPath);
      assert.equal(move.length, 1);
      // Not an appear-in: the popover repositions, it does not fade back from
      // scratch, and the loop is resumed with exactly one frame armed.
      assert.equal(updates.popover.count, 1);
      assert.equal(animationFrames.length, 1);

      // The resumed frame must not re-apply the box the move is heading for.
      flushFrame();
      assert.equal(updates.overlay.count, 0);
      assert.equal(
        createdAnimations.filter((animation) => animation.target === overlayPath).length,
        1,
      );
    });

    test("detaches a frozen step: centers the popover, blocks the page and pulls focus back in", async () => {
      const { driver, elements } = installDriver();
      const step = createStep({ allowInteraction: true });
      const target = createTarget();
      step.target = target as unknown as HTMLElement;
      await driver.show(step, "advance", new AbortController().signal);
      flushFrame();
      target.focus();

      target.isConnected = false;
      flushFrame();
      await flushMicrotasks();

      step.target = step.detach();
      await driver.retarget(step, new AbortController().signal);

      assert.equal(elements.popover.getAttribute("data-glow-tour-placement"), "center");
      assert.equal(elements.overlay.getAttribute("data-glow-tour-allow-interaction"), "false");
      assert.equal(elements.popover.getAttribute("aria-modal"), "true");
      assert.equal(elements.popover.contains(document.activeElement as never), true);
    });

    test("leaves focus lost with the removed target when auto focus is off", async () => {
      const { driver, elements } = installDriver();
      const step = createStep({ allowInteraction: true, autoFocus: false });
      const target = createTarget();
      step.target = target as unknown as HTMLElement;
      await driver.show(step, "advance", new AbortController().signal);
      flushFrame();
      target.focus();

      target.isConnected = false;
      flushFrame();
      await flushMicrotasks();

      step.target = step.detach();
      await driver.retarget(step, new AbortController().signal);

      assert.equal(elements.popover.getAttribute("aria-modal"), "true");
      assert.equal(document.activeElement, target);
    });

    test("moves the cutout without animating when the step is not animated", async () => {
      const { driver, elements } = installDriver();
      const step = createStep({ animated: false });
      const target = createTarget();
      step.target = target as unknown as HTMLElement;
      await driver.show(step, "advance", new AbortController().signal);
      flushFrame();
      const overlayPath = elements.overlay.querySelector("path");
      assert.ok(overlayPath);

      target.isConnected = false;
      flushFrame();
      await flushMicrotasks();

      createdAnimations.length = 0;
      const newTarget = createTarget();
      newTarget.setRect({ height: 40, left: 200, top: 200, width: 40 });
      step.target = newTarget as unknown as HTMLElement;
      await driver.retarget(step, new AbortController().signal);

      assert.equal(
        createdAnimations.filter((animation) => animation.target === overlayPath).length,
        0,
      );
      assert.match(overlayPath.style.getPropertyValue("d"), /^path\(/);
    });

    test("forces interaction off while frozen even when the step allows it, and restores it once retargeted", async () => {
      const { driver, elements } = installDriver();
      const step = createStep({ allowInteraction: true });
      const target = createTarget();
      step.target = target as unknown as HTMLElement;
      await driver.show(step, "advance", new AbortController().signal);
      flushFrame();
      assert.equal(elements.popover.hasAttribute("aria-modal"), false);

      target.isConnected = false;
      flushFrame();
      await flushMicrotasks();

      assert.equal(elements.popover.getAttribute("aria-modal"), "true");

      const newTarget = createTarget();
      step.target = newTarget as unknown as HTMLElement;
      await driver.retarget(step, new AbortController().signal);

      assert.equal(elements.popover.hasAttribute("aria-modal"), false);
    });

    test("keeps interaction off while frozen after a live change, and applies it once retargeted", async () => {
      const { driver, elements } = installDriver();
      const step = createStep();
      const target = createTarget();
      step.target = target as unknown as HTMLElement;
      await driver.show(step, "advance", new AbortController().signal);
      flushFrame();

      target.isConnected = false;
      flushFrame();
      await flushMicrotasks();
      step.props.update({ behavior: { allowInteraction: true } });
      assert.equal(elements.popover.getAttribute("aria-modal"), "true");

      step.target = createTarget() as unknown as HTMLElement;
      await driver.retarget(step, new AbortController().signal);
      assert.equal(elements.popover.hasAttribute("aria-modal"), false);
    });

    test("keeps popover triggers live while frozen so the user can still leave the tour", async () => {
      const { calls, driver, elements } = installDriver();
      const step = createStep();
      const target = createTarget();
      step.target = target as unknown as HTMLElement;
      await driver.show(step, "advance", new AbortController().signal);
      flushFrame();

      target.isConnected = false;
      flushFrame();
      await flushMicrotasks();
      assert.deepEqual(calls, ["targetDisconnected"]);

      elements.root.dispatchEvent(new MockEvent("click", { target: elements.advance }));
      await Promise.resolve();

      assert.deepEqual(calls, ["targetDisconnected", "advance"]);
    });

    test("ignores a retarget call once the driver is no longer frozen for that step", async () => {
      const { driver } = installDriver();
      const step = createStep();
      step.target = createTarget() as unknown as HTMLElement;
      await driver.show(step, "advance", new AbortController().signal);
      flushFrame();
      const updates = countDriverPositionUpdates(driver);

      const newTarget = createTarget();
      step.target = newTarget as unknown as HTMLElement;
      await driver.retarget(step, new AbortController().signal);

      assert.equal(updates.overlay.count, 0);
      assert.equal(updates.popover.count, 0);
    });
  });
});
