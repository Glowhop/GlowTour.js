import { afterAll, beforeAll, beforeEach, describe, test } from "bun:test";
import assert from "node:assert/strict";
import { createGlowTour as createCoreGlowTour, type StepContext } from "@glowhop/core-tour";
import { Window } from "happy-dom";
import {
  runAdapterAcceptance,
  runDefaultTourAcceptance,
} from "../../../scripts/adapter-acceptance";
import type { VanillaTourContent } from "./glow-tour";

type VanillaRuntime = typeof import("./auto");

let window: Window;
let runtime: VanillaRuntime;
let preUpgradeRoot: HTMLElement;
let preUpgradeTour: ReturnType<typeof createCoreGlowTour<string | Node>>;

beforeAll(async () => {
  window = new Window();
  Object.assign(globalThis, {
    Event: window.Event,
    Element: window.Element,
    HTMLElement: window.HTMLElement,
    KeyboardEvent: window.KeyboardEvent,
    MouseEvent: window.MouseEvent,
    MutationObserver: window.MutationObserver,
    Node: window.Node,
    ResizeObserver: window.ResizeObserver,
    SVGElement: window.SVGElement,
    SVGSVGElement: window.SVGSVGElement,
    cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
    customElements: window.customElements,
    document: window.document,
    requestAnimationFrame: window.requestAnimationFrame.bind(window),
    window,
  });
  preUpgradeTour = createCoreGlowTour<string | Node>();
  preUpgradeRoot = document.createElement("glow-tour-root");
  Object.assign(preUpgradeRoot, { idPrefix: "pre-upgrade", tour: preUpgradeTour });
  runtime = await import("./auto");
});

beforeEach(() => document.body.replaceChildren());
afterAll(() => window.close());

async function settle() {
  await Promise.resolve();
  await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
}

function root(tour: ReturnType<VanillaRuntime["createGlowTour"]>, idPrefix?: string) {
  const element = document.createElement("glow-tour-root");
  if (idPrefix) element.setAttribute("id-prefix", idPrefix);
  element.tour = tour;
  return element;
}

function workflow(
  tour: ReturnType<VanillaRuntime["createGlowTour"]>,
  target: HTMLElement,
  name: string,
  captureProps?: (props: StepContext<VanillaTourContent>["props"]) => void,
  allowInteraction = false,
) {
  return tour
    .create(name)
    .step({
      id: "step-1",
      behavior: allowInteraction ? { allowInteraction: true } : undefined,
      content: `${name} one`,
      target,
      title: `${name} one`,
    })
    .do(({ props }) => captureProps?.(props))
    .step({
      id: "step-2",
      behavior: allowInteraction ? { allowInteraction: true } : undefined,
      content: `${name} two`,
      target,
      title: `${name} two`,
    })
    .build();
}

describe("vanilla adapter browser behavior", () => {
  test("passes the shared default-tour acceptance contract", async () => {
    const tour = runtime.createGlowTour();
    const target = document.createElement("button");
    const element = document.createElement("glow-tour-default");
    element.idPrefix = "vanilla-default";
    element.tour = tour;
    document.body.append(target, element);
    await settle();
    const rootElement = element.querySelector<HTMLElement>("[data-glow-tour-root]");
    assert.ok(rootElement);

    await runDefaultTourAcceptance({
      content: (value) => value,
      idPrefix: "vanilla-default",
      name: "vanilla default",
      root: rootElement,
      target,
      tour,
      settle,
      async unmount() {
        element.remove();
        target.remove();
        await settle();
      },
    });
  });

  test("passes the shared mounted adapter acceptance contract", async () => {
    const primaryTour = runtime.createGlowTour();
    const secondaryTour = runtime.createGlowTour();
    const primaryTarget = document.createElement("button");
    const secondaryTarget = document.createElement("button");
    const primaryRoot = root(primaryTour, "vanilla-accept-primary");
    const secondaryRoot = root(secondaryTour, "vanilla-accept-secondary");
    primaryRoot.innerHTML =
      "<glow-tour-popover><glow-tour-header></glow-tour-header><glow-tour-content></glow-tour-content><glow-tour-advance-trigger></glow-tour-advance-trigger></glow-tour-popover>";
    secondaryRoot.innerHTML =
      "<glow-tour-popover><glow-tour-header></glow-tour-header><glow-tour-content></glow-tour-content><glow-tour-advance-trigger></glow-tour-advance-trigger></glow-tour-popover>";
    document.body.append(primaryTarget, secondaryTarget, primaryRoot, secondaryRoot);
    await settle();

    await runAdapterAcceptance({
      content: (value) => value,
      name: "vanilla",
      primaryRoot,
      primaryTarget,
      primaryTour,
      secondaryRoot,
      secondaryTarget,
      secondaryTour,
      mountDuplicatePrimary: async () => {
        const duplicateRoot = root(primaryTour, "vanilla-accept-duplicate");
        let error: unknown;
        let failed = false;
        try {
          document.body.append(duplicateRoot);
          await settle();
        } catch (caught) {
          error = caught;
          failed = true;
        }
        try {
          duplicateRoot.remove();
          await settle();
        } catch (cleanupError) {
          if (!failed) throw cleanupError;
        }
        if (failed) throw error;
      },
      settle,
      unmount: async () => {
        primaryRoot.remove();
        secondaryRoot.remove();
        primaryTarget.remove();
        secondaryTarget.remove();
        await settle();
      },
    });
  });

  test("replays pre-upgrade tour and idPrefix properties before connecting", async () => {
    document.body.append(preUpgradeRoot);
    await settle();
    const root = preUpgradeRoot as unknown as { idPrefix?: string; tour?: unknown } & HTMLElement;
    assert.equal(root.id, "pre-upgrade-root");
    assert.equal(root.idPrefix, "pre-upgrade");
    assert.equal(root.tour, preUpgradeTour);
    await assert.doesNotReject(() =>
      preUpgradeTour.start(preUpgradeTour.create("upgrade").build()),
    );
    root.tour = null;
    await settle();
    await assert.rejects(
      () => preUpgradeTour.start(preUpgradeTour.create("upgrade released").build()),
      /connected root/i,
    );
  });

  test("applies the idle presentation as soon as popover/pointer/overlay elements upgrade", async () => {
    // The bug this guards: these custom elements used to get their idle
    // (out-of-flow, invisible) presentation only once a tour bound to them
    // via core's initializeProps(). Markup that had upgraded but whose tour
    // had not yet run (the window this closes) was fully visible. The tour
    // below is created but never run, so binding is live but the elements
    // stay idle throughout this assertion.
    const tour = runtime.createGlowTour();
    const rootElement = root(tour, "vanilla-idle");
    const popover = document.createElement("glow-tour-popover");
    const pointer = document.createElement("glow-tour-pointer");
    const overlay = document.createElement("glow-tour-overlay");
    rootElement.append(popover, pointer, overlay);
    document.body.append(rootElement);
    await settle();

    assert.equal(popover.style.position, "fixed");
    assert.equal(popover.style.opacity, "0");
    assert.equal(popover.getAttribute("aria-hidden"), "true");
    assert.equal(popover.hasAttribute("inert"), true);

    assert.equal(pointer.style.position, "fixed");
    assert.equal(pointer.style.opacity, "0");
    assert.equal(pointer.getAttribute("aria-hidden"), "true");

    const overlayPath = overlay.querySelector<SVGPathElement>("[data-glow-tour-overlay-path]");
    assert.ok(overlayPath);
    assert.equal(overlayPath?.getAttribute("opacity"), "0");
    assert.equal(overlayPath?.getAttribute("pointer-events"), "auto");
    assert.equal(overlayPath?.getAttribute("cursor"), "auto");

    rootElement.remove();
  });

  test("keeps the popover's connect-time semantics without a bound tour", async () => {
    // The bug this guards: connectedCallback() registered role/tabindex/aria-hidden/inert
    // through ManagedAttributes before calling super.connectedCallback(), whose rebind()
    // starts by restoring every managed attribute — reverting each one to its pre-managed
    // value (absent) on the spot. `tabindex`, `aria-hidden` and `inert` masked the damage
    // because core's PopoverElement.initializeProps() re-applies them once a tour binds,
    // so only `role` was visibly lost. Asserting with no tour bound isolates the
    // connect-time path from that fallback.
    const rootElement = document.createElement("glow-tour-root");
    const popover = document.createElement("glow-tour-popover");
    rootElement.append(popover);
    document.body.append(rootElement);
    await settle();

    assert.equal(popover.getAttribute("role"), "dialog");
    assert.equal(popover.getAttribute("tabindex"), "-1");
    assert.equal(popover.getAttribute("aria-hidden"), "true");
    assert.equal(popover.hasAttribute("inert"), true);

    rootElement.remove();
  });

  test("leaves caller-authored popover semantics alone", async () => {
    const rootElement = document.createElement("glow-tour-root");
    const popover = document.createElement("glow-tour-popover");
    popover.setAttribute("role", "alertdialog");
    popover.setAttribute("tabindex", "0");
    rootElement.append(popover);
    document.body.append(rootElement);
    await settle();

    assert.equal(popover.getAttribute("role"), "alertdialog");
    assert.equal(popover.getAttribute("tabindex"), "0");

    rootElement.remove();
  });

  test("connects a tour supplied before or after root connection and releases it on null/remount", async () => {
    const first = runtime.createGlowTour();
    const second = runtime.createGlowTour();
    const beforeConnect = root(first, "before");
    const afterConnect = document.createElement("glow-tour-root");
    document.body.append(beforeConnect, afterConnect);
    afterConnect.tour = second;
    await settle();
    assert.equal(beforeConnect.id, "before-root");
    assert.equal(afterConnect.id, "glow-tour-root");
    beforeConnect.tour = null;
    await settle();
    await assert.rejects(() => first.start(first.create("released").build()), /connected root/i);
    beforeConnect.tour = first;
    await assert.doesNotReject(() => first.start(first.create("remounted").build()));
    beforeConnect.remove();
    await assert.rejects(() => first.start(first.create("removed").build()), /connected root/i);
  });

  test("batches root tour and ID-prefix replacement into one scoped lease", async () => {
    const calls: string[] = [];
    const bridgeSymbol = Symbol.for("@glowhop/core-tour/adapter-bridge/v1");
    const fakeTour = (name: string) => {
      const tour = {};
      Object.defineProperty(tour, bridgeSymbol, {
        configurable: true,
        value: {
          connectRoot: ({ idPrefix }: { idPrefix?: string }) => {
            const prefix = idPrefix ?? "glow-tour";
            calls.push(`connect:${name}:${prefix}`);
            return {
              bindOverlay: () => () => {},
              bindPointer: () => () => {},
              bindPopover: () => () => {},
              ids: {
                description: `${prefix}-description`,
                popover: `${prefix}-popover`,
                root: `${prefix}-root`,
                title: `${prefix}-title`,
              },
              release: () => calls.push(`release:${name}:${prefix}`),
            };
          },
          version: 1,
        },
      });
      return tour as ReturnType<VanillaRuntime["createGlowTour"]>;
    };
    const element = root(fakeTour("first"), "first");
    document.body.append(element);
    calls.length = 0;
    element.tour = fakeTour("second");
    element.idPrefix = "second";
    await settle();
    assert.deepEqual(calls, ["release:first:first", "connect:second:second"]);
    element.remove();
  });

  test("keeps sibling and nearest nested root controls and generated ARIA isolated", async () => {
    const outer = runtime.createGlowTour();
    const inner = runtime.createGlowTour();
    const sibling = runtime.createGlowTour();
    const outerTarget = document.createElement("button");
    const innerTarget = document.createElement("button");
    const siblingTarget = document.createElement("button");
    const outerRoot = root(outer, "outer");
    const innerRoot = root(inner, "inner");
    const siblingRoot = root(sibling, "sibling");
    outerRoot.innerHTML =
      "<glow-tour-popover><glow-tour-header></glow-tour-header><glow-tour-content></glow-tour-content></glow-tour-popover><glow-tour-advance-trigger></glow-tour-advance-trigger>";
    innerRoot.innerHTML =
      "<glow-tour-popover></glow-tour-popover><glow-tour-advance-trigger></glow-tour-advance-trigger>";
    siblingRoot.innerHTML =
      "<glow-tour-popover></glow-tour-popover><glow-tour-advance-trigger></glow-tour-advance-trigger>";
    outerRoot.append(innerRoot);
    document.body.append(outerTarget, innerTarget, siblingTarget, outerRoot, siblingRoot);
    await settle();
    await outer.start(workflow(outer, outerTarget, "outer"));
    await inner.start(workflow(inner, innerTarget, "inner", undefined, true));
    await sibling.start(workflow(sibling, siblingTarget, "sibling", undefined, true));
    const [outerAdvance, innerAdvance, siblingAdvance] = Array.from(
      document.querySelectorAll<HTMLButtonElement>("[data-glow-tour-advance-trigger]"),
    );
    assert.deepEqual(
      [outerAdvance, innerAdvance, siblingAdvance].map((button) =>
        button.getAttribute("aria-controls"),
      ),
      ["outer-popover", "inner-popover", "sibling-popover"],
    );
    assert.equal(
      outerRoot.querySelector("[data-glow-tour-popover]")?.getAttribute("aria-labelledby"),
      "outer-title",
    );
    innerAdvance.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    await settle();
    assert.equal(inner.state.get().currentStepIndex, 1);
    assert.equal(outer.state.get().currentStepIndex, 0);
    assert.equal(sibling.state.get().currentStepIndex, 0);
  });

  test("does not rewrite an unchanged title or content when the tour state updates", async () => {
    const tour = runtime.createGlowTour();
    const target = document.createElement("button");
    const element = root(tour, "unchanged-text");
    element.innerHTML =
      "<glow-tour-popover><glow-tour-header></glow-tour-header><glow-tour-content></glow-tour-content></glow-tour-popover>";
    document.body.append(target, element);
    await settle();
    let activeProps!: StepContext<VanillaTourContent>["props"];
    await tour.start(
      tour
        .create("unchanged-text")
        .step({ id: "step-unchanged", content: "Same content", target, title: "Same title" })
        .do(({ props }) => {
          activeProps = props;
        })
        .build(),
    );
    await settle();
    const header = element.querySelector("[data-glow-tour-header]");
    const content = element.querySelector("[data-glow-tour-content]");
    assert.ok(header && content);
    // Records are delivered to the callback while settling, so collect them there.
    const rewrites: MutationRecord[] = [];
    const observer = new MutationObserver((records) => rewrites.push(...records));
    observer.observe(header, { characterData: true, childList: true, subtree: true });
    observer.observe(content, { characterData: true, childList: true, subtree: true });

    // A live region rewritten with the same text is announced again by screen readers.
    activeProps.set((props) => ({
      ...props,
      controls: {
        advance: { state: "disabled" },
        previous: { state: "disabled" },
        cancel: { state: "disabled" },
      },
    }));
    await settle();

    assert.equal(rewrites.length, 0);
    assert.equal(header.textContent, "Same title");
    assert.equal(content.textContent, "Same content");
    observer.disconnect();
    element.remove();
  });

  test("renders dynamic content and binds popover, overlay, and pointer without stale bindings", async () => {
    const tour = runtime.createGlowTour();
    const target = document.createElement("button");
    const element = root(tour, "dynamic");
    element.innerHTML =
      "<glow-tour-overlay></glow-tour-overlay><glow-tour-pointer></glow-tour-pointer><glow-tour-popover><glow-tour-header></glow-tour-header><glow-tour-content></glow-tour-content><glow-tour-footer></glow-tour-footer></glow-tour-popover>";
    const pointer = element.querySelector("glow-tour-pointer");
    assert.ok(pointer);
    pointer.directionContent = { top: "Pointer" };
    document.body.append(target, element);
    await settle();
    // New content keeps the nodes the core shows and hides.
    const directions = Array.from(pointer.children);
    pointer.directionContent = { top: "New" };
    assert.deepEqual(Array.from(pointer.children), directions);
    assert.equal(pointer.textContent, "New👇👈👉");
    pointer.directionContent = { top: "Pointer" };
    let activeProps!: StepContext<VanillaTourContent>["props"];
    await tour.start(
      tour
        .create("dynamic")
        .step({ id: "step-3", content: "One", target, title: "Title" })
        .do(({ props }) => {
          activeProps = props;
        })
        .build(),
    );
    activeProps.set((props) => ({
      ...props,
      content: "Two",
      controls: {
        advance: { state: "disabled" },
        previous: { state: "disabled" },
        cancel: { state: "disabled" },
      },
      title: "Updated",
    }));
    await settle();
    assert.equal(element.querySelector("[data-glow-tour-header]")?.textContent, "Updated");
    assert.equal(element.querySelector("[data-glow-tour-content]")?.textContent, "Two");
    assert.equal(element.querySelector<HTMLElement>("[data-glow-tour-footer]")?.hidden, false);
    assert.ok(element.querySelector("svg[data-glow-tour-overlay]"));
    assert.equal(
      element.querySelector('[data-glow-tour-pointer-direction="top"]')?.textContent,
      "Pointer",
    );
    const replacement = runtime.createGlowTour();
    element.tour = replacement;
    await settle();
    await assert.rejects(() => tour.start(tour.create("stale").build()), /connected root/i);
    assert.doesNotThrow(() => element.remove());
  });

  test("adds and removes only the step classes it added, leaving authored classes alone", async () => {
    const tour = runtime.createGlowTour();
    const target = document.createElement("button");
    const element = root(tour, "step-classes");
    element.innerHTML =
      '<glow-tour-popover class="authored shared"><glow-tour-advance-trigger><button class="authored-button"></button></glow-tour-advance-trigger></glow-tour-popover>';
    document.body.append(target, element);
    await settle();
    const popover = element.querySelector<HTMLElement>("glow-tour-popover");
    const button = element.querySelector<HTMLElement>("button");
    assert.ok(popover && button);
    await tour.start(
      tour
        .create("step-classes")
        .step({
          id: "classes-1",
          content: "One",
          target,
          classNames: { popover: ["shared", "first"], advance: "step-advance" },
        })
        .step({ id: "classes-2", content: "Two", target, classNames: { popover: "second" } })
        .build(),
    );
    await settle();
    assert.equal(popover.className, "authored shared first");
    assert.equal(button.className, "authored-button step-advance");

    popover.classList.add("consumer");
    await tour.advance();
    await settle();
    assert.equal(popover.className, "authored shared consumer second");
    assert.equal(button.className, "authored-button");

    element.remove();
    await settle();
    assert.equal(popover.className, "authored shared consumer");
  });

  test("renders DOM node title and content, swaps them for strings, and restores them on previous", async () => {
    const tour = runtime.createGlowTour();
    const target = document.createElement("button");
    const element = root(tour, "node-content");
    element.innerHTML =
      "<glow-tour-popover><glow-tour-header></glow-tour-header><glow-tour-content></glow-tour-content></glow-tour-popover>";
    document.body.append(target, element);
    await settle();
    const title = document.createElement("strong");
    title.textContent = "Media title";
    const content = document.createElement("figure");
    const image = document.createElement("img");
    image.alt = "Export screen";
    content.append(image, "Media description");
    await tour.start(
      tour
        .create("node-content")
        .step({ id: "media", content, target, title })
        .step({ id: "text", content: "Plain content", target, title: "Plain title" })
        .build(),
    );
    await settle();
    const header = element.querySelector<HTMLElement>("[data-glow-tour-header]");
    const body = element.querySelector<HTMLElement>("[data-glow-tour-content]");
    assert.ok(header && body);
    assert.equal(header.firstChild, title);
    assert.equal(body.firstChild, content);
    assert.equal(body.querySelector("img"), image);
    assert.equal(document.getElementById(header.id)?.textContent, "Media title");

    await tour.advance();
    await settle();
    assert.equal(header.textContent, "Plain title");
    assert.equal(body.textContent, "Plain content");
    assert.equal(title.isConnected, false);
    assert.equal(content.isConnected, false);

    await tour.previous();
    await settle();
    assert.equal(header.firstChild, title);
    assert.equal(body.firstChild, content);
    assert.equal(header.childNodes.length, 1);
    assert.equal(body.childNodes.length, 1);
  });

  test("preserves authored element IDs and ARIA relationships across release and remount", async () => {
    const tour = runtime.createGlowTour();
    const rootElement = root(tour, "authored");
    rootElement.innerHTML =
      '<glow-tour-popover id="authored-popover" aria-labelledby="authored-title" aria-describedby="authored-description"><glow-tour-header id="authored-title"></glow-tour-header><glow-tour-content id="authored-description"></glow-tour-content></glow-tour-popover><glow-tour-previous-trigger><button aria-controls="authored-popover" aria-label="Authored back">Back</button></glow-tour-previous-trigger><glow-tour-advance-trigger><button aria-controls="authored-popover" aria-label="Authored advance">Advance</button></glow-tour-advance-trigger><glow-tour-cancel-trigger><button aria-controls="authored-popover" aria-label="Authored cancel">Cancel</button></glow-tour-cancel-trigger>';
    document.body.append(rootElement);
    await settle();
    const values = Array.from(rootElement.querySelectorAll<HTMLElement>("[id], [aria-controls]"));
    const snapshot = values.map((element) => ({
      controls: element.getAttribute("aria-controls"),
      describedBy: element.getAttribute("aria-describedby"),
      id: element.getAttribute("id"),
      labelledBy: element.getAttribute("aria-labelledby"),
    }));
    rootElement.tour = null;
    await settle();
    assert.deepEqual(
      values.map((element) => ({
        controls: element.getAttribute("aria-controls"),
        describedBy: element.getAttribute("aria-describedby"),
        id: element.getAttribute("id"),
        labelledBy: element.getAttribute("aria-labelledby"),
      })),
      snapshot,
    );
    rootElement.tour = tour;
    await settle();
    assert.deepEqual(
      values.map((element) => ({
        controls: element.getAttribute("aria-controls"),
        describedBy: element.getAttribute("aria-describedby"),
        id: element.getAttribute("id"),
        labelledBy: element.getAttribute("aria-labelledby"),
      })),
      snapshot,
    );
  });

  test("relinquishes managed IDs and ARIA changed by a connected consumer", async () => {
    const tour = runtime.createGlowTour();
    const target = document.createElement("button");
    const rootElement = root(tour, "consumer-attrs");
    rootElement.innerHTML =
      "<glow-tour-popover><glow-tour-header></glow-tour-header><glow-tour-content></glow-tour-content></glow-tour-popover><glow-tour-advance-trigger><button></button></glow-tour-advance-trigger>";
    document.body.append(target, rootElement);
    let activeProps!: StepContext<VanillaTourContent>["props"];
    await tour.start(
      workflow(tour, target, "consumer attrs", (props) => {
        activeProps = props;
      }),
    );
    await settle();
    const header = rootElement.querySelector<HTMLElement>("glow-tour-header");
    const popover = rootElement.querySelector<HTMLElement>("glow-tour-popover");
    const advance = rootElement.querySelector<HTMLButtonElement>(
      "glow-tour-advance-trigger button",
    );
    assert.ok(header);
    assert.ok(popover);
    assert.ok(advance);
    header.id = "consumer-title";
    popover.setAttribute("aria-labelledby", "consumer-label");
    advance.setAttribute("aria-controls", "consumer-popover");
    advance.setAttribute("aria-label", "Consumer advance");
    activeProps.set((props) => ({ ...props, title: "Updated" }));
    await settle();
    assert.equal(header.id, "consumer-title");
    assert.equal(popover.getAttribute("aria-labelledby"), "consumer-label");
    assert.equal(advance.getAttribute("aria-controls"), "consumer-popover");
    assert.equal(advance.getAttribute("aria-label"), "Consumer advance");
    rootElement.tour = null;
    await settle();
    rootElement.tour = tour;
    await settle();
    assert.equal(header.id, "consumer-title");
    assert.equal(popover.getAttribute("aria-labelledby"), "consumer-label");
    assert.equal(advance.getAttribute("aria-controls"), "consumer-popover");
    assert.equal(advance.getAttribute("aria-label"), "Consumer advance");
  });

  test("releases generated child bindings when moved out and adopts the destination root", async () => {
    const first = runtime.createGlowTour();
    const second = runtime.createGlowTour();
    const firstRoot = root(first, "move-first");
    const secondRoot = root(second, "move-second");
    const popover = document.createElement("glow-tour-popover");
    const header = document.createElement("glow-tour-header");
    popover.append(header);
    firstRoot.append(popover);
    document.body.append(firstRoot, secondRoot);
    await settle();
    assert.equal(popover.id, "move-first-popover");
    document.body.append(popover);
    await settle();
    assert.equal(popover.hasAttribute("id"), false);
    assert.equal(popover.hasAttribute("aria-labelledby"), false);
    secondRoot.append(popover);
    await settle();
    assert.equal(popover.id, "move-second-popover");
    assert.equal(header.id, "move-second-title");
  });

  test("uses trigger disabled state as the dynamic source and migrates initial button state once", async () => {
    const tour = runtime.createGlowTour();
    const rootElement = root(tour, "trigger-disabled");
    rootElement.innerHTML =
      '<glow-tour-popover></glow-tour-popover><glow-tour-advance-trigger><button aria-disabled="true">Advance</button></glow-tour-advance-trigger>';
    document.body.append(rootElement);
    await settle();
    const trigger = rootElement.querySelector<HTMLElement>("glow-tour-advance-trigger");
    const button = trigger?.querySelector<HTMLButtonElement>("button");
    assert.ok(trigger);
    assert.ok(button);
    const disabledTrigger = trigger as HTMLElement & { disabled: boolean };
    assert.equal(disabledTrigger.disabled, true);
    assert.equal(button.disabled, true);
    assert.equal(button.getAttribute("data-glow-tour-consumer-disabled"), null);
    disabledTrigger.disabled = false;
    await settle();
    assert.equal(button.disabled, false);
    assert.equal(button.getAttribute("aria-disabled"), "false");
    trigger.setAttribute("aria-disabled", "true");
    await settle();
    assert.equal(button.disabled, true);
    trigger.removeAttribute("aria-disabled");
    await settle();
    assert.equal(button.disabled, false);
    button.disabled = true;
    trigger.remove();
    await settle();
    rootElement.append(trigger);
    await settle();
    assert.equal(disabledTrigger.disabled, false);
    assert.equal(button.disabled, false);
  });

  test("does not migrate a child disabled after the first trigger connection", async () => {
    const tour = runtime.createGlowTour();
    const rootElement = root(tour, "trigger-disabled-reconnect");
    rootElement.innerHTML =
      "<glow-tour-popover></glow-tour-popover><glow-tour-advance-trigger><button>Advance</button></glow-tour-advance-trigger>";
    document.body.append(rootElement);
    await settle();
    const trigger = rootElement.querySelector<HTMLElement>("glow-tour-advance-trigger");
    const button = trigger?.querySelector<HTMLButtonElement>("button");
    assert.ok(trigger);
    assert.ok(button);
    const disabledTrigger = trigger as HTMLElement & { disabled: boolean };
    assert.equal(disabledTrigger.disabled, false);

    button.disabled = true;
    trigger.remove();
    await settle();
    rootElement.append(trigger);
    await settle();

    assert.equal(disabledTrigger.disabled, false);
    assert.equal(button.disabled, false);
  });

  test("disables triggers from the entering step's controls before the transition ends", async () => {
    const tour = runtime.createGlowTour();
    const target = document.createElement("button");
    const element = root(tour, "control-disabled");
    element.innerHTML =
      "<glow-tour-popover><glow-tour-header></glow-tour-header><glow-tour-previous-trigger></glow-tour-previous-trigger><glow-tour-advance-trigger></glow-tour-advance-trigger></glow-tour-popover>";
    document.body.append(target, element);
    await settle();
    const header = element.querySelector<HTMLElement>("[data-glow-tour-header]");
    const advance = element.querySelector<HTMLButtonElement>("[data-glow-tour-advance-trigger]");
    const previous = element.querySelector<HTMLButtonElement>("[data-glow-tour-previous-trigger]");
    assert.ok(header && advance && previous);
    await tour.start(
      tour
        .create("controls")
        .step({ id: "controls-1", content: "One", target, title: "One" })
        .step({
          id: "controls-2",
          content: "Two",
          controls: { advance: { state: "disabled" }, previous: { state: "disabled" } },
          target,
          title: "Two",
        })
        .build(),
    );
    await settle();
    assert.equal(advance.disabled, false);

    // The component renders from its own state subscription, so a later subscriber reads the DOM
    // each render leaves behind.
    const renders: { advance: boolean; previous: boolean; status: string; title: string }[] = [];
    const unsubscribe = tour.state.subscribe((state) =>
      renders.push({
        advance: advance.disabled,
        previous: previous.disabled,
        status: state.status,
        title: header.textContent ?? "",
      }),
    );
    await tour.advance();
    await settle();
    unsubscribe();

    assert.equal(advance.disabled, true);
    assert.equal(previous.disabled, true);
    const entering = renders.filter((render) => render.title === "Two");
    assert.ok(entering.length > 0);
    assert.ok(entering.some((render) => render.status === "transitioning"));
    assert.deepEqual(
      entering.filter((render) => !render.advance || !render.previous),
      [],
    );
  });

  test("restores trigger ownership and keeps generated last-step labels dynamic after reconnect", async () => {
    const tour = runtime.createGlowTour();
    const target = document.createElement("button");
    const element = root(tour, "trigger-reconnect");
    element.innerHTML =
      '<glow-tour-popover></glow-tour-popover><glow-tour-advance-trigger finish-label="Finished"><button aria-label="Authored advance">Authored text</button></glow-tour-advance-trigger><glow-tour-advance-trigger finish-label="Finished"></glow-tour-advance-trigger>';
    document.body.append(target, element);
    await settle();
    const [trigger, generatedTrigger] = Array.from(
      element.querySelectorAll<HTMLElement>("glow-tour-advance-trigger"),
    );
    const button = trigger.querySelector<HTMLButtonElement>("button");
    const generatedButton = generatedTrigger.querySelector<HTMLButtonElement>("button");
    assert.ok(button);
    assert.ok(generatedButton);
    trigger.remove();
    generatedTrigger.remove();
    await settle();
    assert.equal(button.getAttribute("aria-label"), "Authored advance");
    assert.equal(button.textContent, "Authored text");
    element.append(trigger);
    element.append(generatedTrigger);
    await tour.start(
      tour.create("reconnect").step({ id: "step-4", content: "One", target, title: "One" }).build(),
    );
    await settle();
    assert.equal(button.getAttribute("aria-label"), "Authored advance");
    assert.equal(button.textContent, "Authored text");
    assert.equal(generatedButton.getAttribute("aria-label"), "Finished");
    assert.equal(generatedButton.textContent, "Finished");
  });

  test("disables advance, and keeps previous disabled, while the next target resolves", async () => {
    const tour = runtime.createGlowTour();
    const target = document.createElement("button");
    const element = root(tour, "pending-target");
    element.innerHTML =
      "<glow-tour-popover></glow-tour-popover><glow-tour-previous-trigger></glow-tour-previous-trigger><glow-tour-advance-trigger></glow-tour-advance-trigger>";
    document.body.append(target, element);
    await settle();
    let resolveTarget!: (value: HTMLElement | null) => void;
    const pending = new Promise<HTMLElement | null>((resolve) => {
      resolveTarget = resolve;
    });
    const workflow = tour
      .create("pending target", { animated: false })
      .step({ id: "step-pending-1", content: "One", target, title: "One" })
      .step({ id: "step-pending-2", content: "Two", target: () => pending, title: "Two" })
      .build();
    await tour.start(workflow);
    await settle();
    const previous = element.querySelector<HTMLButtonElement>("[data-glow-tour-previous-trigger]");
    const advance = element.querySelector<HTMLButtonElement>("[data-glow-tour-advance-trigger]");
    assert.equal(previous?.disabled, true);
    assert.equal(advance?.disabled, false);

    const advancing = tour.advance();
    await settle();
    assert.equal(tour.state.get().status, "transitioning");
    assert.equal(tour.state.get().awaitingTarget, true);
    // The first step is still the presented one: neither control may look available.
    assert.equal(advance?.disabled, true);
    assert.equal(advance?.getAttribute("aria-disabled"), "true");
    assert.equal(previous?.disabled, true);

    resolveTarget(target);
    await advancing;
    await settle();
    assert.equal(tour.state.get().awaitingTarget, false);
    assert.equal(advance?.disabled, false);
    assert.equal(previous?.disabled, false);
  });

  test("labels the cancel trigger from cancel-label, and falls back to Skip", async () => {
    const tour = runtime.createGlowTour();
    const target = document.createElement("button");
    const element = root(tour, "cancel-label");
    element.innerHTML =
      '<glow-tour-popover></glow-tour-popover><glow-tour-cancel-trigger></glow-tour-cancel-trigger><glow-tour-cancel-trigger cancel-label="Leave the tour" data-labelled></glow-tour-cancel-trigger>';
    document.body.append(target, element);
    await settle();
    await tour.start(
      tour
        .create("cancel label")
        .step({ id: "step-cancel-label", content: "One", target, title: "One" })
        .build(),
    );
    await settle();

    const [fallback, labelled] = Array.from(
      element.querySelectorAll<HTMLButtonElement>("[data-glow-tour-cancel-trigger]"),
    );
    assert.equal(fallback?.textContent, "Skip");
    assert.equal(fallback?.getAttribute("aria-label"), "Skip");
    assert.equal(labelled?.textContent, "Leave the tour");
    assert.equal(labelled?.getAttribute("aria-label"), "Leave the tour");
  });

  test("delegates Cancel, Back, late Advance, host disabled state, prevented clicks, and custom shortcuts", async () => {
    const tour = runtime.createGlowTour();
    const target = document.createElement("button");
    const element = root(tour, "controls");
    element.innerHTML =
      "<glow-tour-popover></glow-tour-popover><glow-tour-previous-trigger></glow-tour-previous-trigger><glow-tour-cancel-trigger></glow-tour-cancel-trigger>";
    document.body.append(target, element);
    await settle();
    const tourWorkflow = tour
      .create("controls", { controls: { advance: { keys: ["N"] } } })
      .step({ id: "step-5", content: "One", target, title: "One" })
      .step({ id: "step-6", content: "Two", target, title: "Two" })
      .build();
    await tour.start(tourWorkflow);
    const firstBack = element.querySelector<HTMLButtonElement>("[data-glow-tour-previous-trigger]");
    assert.equal(firstBack?.disabled, true);
    assert.equal(firstBack?.getAttribute("aria-disabled"), "true");
    const cancel = element.querySelector<HTMLButtonElement>("[data-glow-tour-cancel-trigger]");
    cancel?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    await settle();
    assert.equal(tour.state.get().status, "cancelled");
    await tour.start(tourWorkflow);
    const advance = document.createElement("glow-tour-advance-trigger");
    const advanceButton = document.createElement("button");
    advance.append(advanceButton);
    element.append(advance);
    await settle();
    assert.equal(advanceButton.getAttribute("aria-keyshortcuts"), "N");
    const disabledAdvance = advance as HTMLElement & { disabled: boolean };
    disabledAdvance.disabled = true;
    await settle();
    assert.equal(advanceButton.getAttribute("aria-disabled"), "true");
    advanceButton.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    await settle();
    assert.equal(tour.state.get().currentStepIndex, 0);
    disabledAdvance.disabled = false;
    await settle();
    assert.equal(advanceButton.getAttribute("aria-disabled"), "false");
    advanceButton.addEventListener("click", (event) => event.preventDefault(), { once: true });
    advanceButton.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    await settle();
    assert.equal(tour.state.get().currentStepIndex, 0);
    advanceButton.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: "N" }));
    await settle();
    assert.equal(tour.state.get().currentStepIndex, 1);
    const back = element.querySelector<HTMLButtonElement>("[data-glow-tour-previous-trigger]");
    back?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    await settle();
    assert.equal(tour.state.get().currentStepIndex, 0);
  });

  test("rejects attaching the same live instance to two roots", () => {
    const tour = runtime.createGlowTour();
    const first = root(tour, "first");
    const second = root(tour, "second");
    document.body.append(first);
    assert.throws(() => document.body.append(second), /live root/i);
  });
});
