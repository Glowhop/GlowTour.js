import { afterEach, beforeEach, describe, test } from "bun:test";
import assert from "node:assert/strict";
import { Window } from "happy-dom";
import type { Component, ComponentProps } from "svelte";
import {
  runAdapterAcceptance,
  runDefaultTourAcceptance,
} from "../../../scripts/adapter-acceptance";
import type { Tour, UseGlowTourResult } from "./index.js";

// One window for the whole file: Svelte keeps the DOM prototypes of the first one it mounts into.
const window = new Window();
Object.assign(globalThis, {
  cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
  Comment: window.Comment,
  customElements: window.customElements,
  document: window.document,
  Element: window.Element,
  Event: window.Event,
  HTMLElement: window.HTMLElement,
  HTMLMediaElement: window.HTMLMediaElement,
  KeyboardEvent: window.KeyboardEvent,
  MouseEvent: window.MouseEvent,
  MutationObserver: window.MutationObserver,
  navigator: window.navigator,
  Node: window.Node,
  requestAnimationFrame: window.requestAnimationFrame.bind(window),
  ResizeObserver: window.ResizeObserver,
  SVGElement: window.SVGElement,
  SVGSVGElement: window.SVGSVGElement,
  Text: window.Text,
  window,
});

const cleanups: (() => Promise<void>)[] = [];
let container: HTMLElement;
let target: HTMLButtonElement;

beforeEach(() => {
  container = document.createElement("div");
  target = document.createElement("button");
  document.body.append(container, target);
});

afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup();
  document.body.replaceChildren();
});

const [{ createRawSnippet, flushSync, hydrate, mount, unmount }, runtime, fixtures] =
  await Promise.all([
    import("svelte"),
    import("./index.js"),
    Promise.all([
      import("../fixtures/Composition.svelte"),
      import("../fixtures/DuplicateRoot.svelte"),
      import("../fixtures/Harness.svelte"),
      import("../fixtures/NestedRoots.svelte"),
      import("../fixtures/StartOnMount.svelte"),
      import("../fixtures/StateObserver.svelte"),
      import("../fixtures/UseGlowTour.svelte"),
    ]),
  ]);
const [Composition, DuplicateRoot, Harness, NestedRoots, StartOnMount, StateObserver, UseGlowTour] =
  fixtures.map((fixture) => fixture.default) as Component<Record<string, unknown>>[];

type CompositionProps = {
  advance?: ComponentProps<typeof runtime.GlowTourAdvanceTrigger> | null;
  cancel?: ComponentProps<typeof runtime.GlowTourCancelTrigger> | null;
  idPrefix?: string;
  overlay?: ComponentProps<typeof runtime.GlowTourOverlay>;
  popover?: ComponentProps<typeof runtime.GlowTourPopover>;
  previous?: ComponentProps<typeof runtime.GlowTourPreviousTrigger> | null;
  tour: Tour;
};

/** Mounts a component and lets a test change its props and unmount it. */
function render(component: unknown, props: Record<string, unknown>, into = container) {
  const app = mount(Harness as Component<Record<string, unknown>>, {
    props: { component, props },
    target: into,
  }) as { update(patch: Record<string, unknown>): void };
  let mounted = true;
  const dispose = async () => {
    if (!mounted) return;
    mounted = false;
    await unmount(app);
    flushSync();
  };
  cleanups.push(dispose);
  flushSync();
  return {
    dispose,
    update(patch: Record<string, unknown>) {
      app.update(patch);
      flushSync();
    },
  };
}
const renderComposition = (props: CompositionProps) => {
  const { dispose, update } = render(Composition, props);
  return { dispose, update: (patch: Partial<CompositionProps>) => update(patch) };
};

const settle = (delay = 10) => new Promise<void>((resolve) => void setTimeout(resolve, delay));
const find = <T extends Element = HTMLElement>(name: string, root: Element = container) => {
  const element = root.querySelector<T>(`[data-glow-tour-${name}]`);
  assert.ok(element, `missing ${name}`);
  return element;
};
const click = (element: Element) =>
  element.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
const twoSteps = (tour: Tour, name = "two steps", allowInteraction = false) =>
  tour
    .create(name)
    .step({
      id: "first",
      behavior: { allowInteraction },
      content: "First content",
      target,
      title: "First",
    })
    .step({
      id: "second",
      behavior: { allowInteraction },
      content: "Second content",
      target,
      title: "Second",
    })
    .build();

describe("svelte adapter browser behavior", () => {
  test("hydrates server-rendered GlowTourDefault markup without a mismatch and stays interactive", async () => {
    // Svelte's server renderer is another build of the package, selected by the export conditions
    // of the process, so the server markup comes from a process without `--conditions=browser`.
    const script = `
      const { render } = await import("svelte/server");
      const runtime = await import("./index.ts");
      const { body } = render(runtime.GlowTourDefault, {
        props: { tour: runtime.createGlowTour() },
      });
      process.stdout.write(body);
    `;
    const result = Bun.spawnSync({
      cmd: ["bun", "--preload", "../svelte-loader.ts", "-e", script],
      cwd: import.meta.dir,
      stderr: "pipe",
      stdout: "pipe",
    });
    assert.equal(result.exitCode, 0, result.stderr.toString());
    container.innerHTML = result.stdout.toString();
    const serverRoot = find("root");
    const serverPopover = find("popover");

    const warnings: unknown[][] = [];
    const { error, warn } = console;
    console.error = console.warn = (...values: unknown[]) => void warnings.push(values);
    const tour = runtime.createGlowTour();
    try {
      const app = hydrate(runtime.GlowTourDefault, { props: { tour }, target: container });
      cleanups.push(() => unmount(app));
      flushSync();
    } finally {
      console.error = error;
      console.warn = warn;
    }
    assert.deepEqual(warnings, []);
    assert.equal(find("root"), serverRoot);
    assert.equal(find("popover"), serverPopover);
    assert.equal(container.querySelectorAll("[data-glow-tour-root]").length, 1);

    await tour.start(twoSteps(tour));
    await settle();
    assert.equal(find("header").textContent, "First");
    click(find("advance-trigger"));
    await settle();
    assert.equal(find("header").textContent, "Second");
  });

  test("passes the shared default-tour acceptance contract", async () => {
    const tour = runtime.createGlowTour();
    const { dispose } = render(runtime.GlowTourDefault, { idPrefix: "svelte-default", tour });

    await runDefaultTourAcceptance({
      content: (value) => value,
      idPrefix: "svelte-default",
      name: "svelte default",
      root: find("root"),
      settle,
      target,
      tour,
      unmount: dispose,
    });
  });

  test("passes the shared adapter acceptance contract with sibling roots", async () => {
    const primaryTour = runtime.createGlowTour();
    const secondaryTour = runtime.createGlowTour();
    const secondaryTarget = document.createElement("button");
    document.body.append(secondaryTarget);
    const primary = render(Composition, { idPrefix: "svelte-primary", tour: primaryTour });
    const secondary = render(Composition, { idPrefix: "svelte-secondary", tour: secondaryTour });
    const [primaryRoot, secondaryRoot] = Array.from(
      container.querySelectorAll<HTMLElement>("[data-glow-tour-root]"),
    );
    assert.ok(primaryRoot && secondaryRoot);

    await runAdapterAcceptance({
      content: (value) => value,
      name: "svelte",
      async mountDuplicatePrimary() {
        let mountError: unknown;
        const duplicate = render(DuplicateRoot, {
          onerror: (error: unknown) => {
            mountError = error;
          },
          tour: primaryTour,
        });
        await duplicate.dispose();
        if (mountError) throw mountError;
      },
      primaryRoot,
      primaryTarget: target,
      primaryTour,
      secondaryRoot,
      secondaryTarget,
      secondaryTour,
      settle,
      async unmount() {
        await primary.dispose();
        await secondary.dispose();
      },
    });
  });

  test("renders snippets as step and pointer content", async () => {
    const markup = (html: string) => createRawSnippet(() => ({ render: () => html }));
    const tour = runtime.createGlowTour();
    render(Composition, {
      pointer: { directionContent: { bottom: markup("<i>down</i>"), top: "up" } },
      tour,
    });
    assert.equal(find("pointer").querySelector("i")?.textContent, "down");
    assert.equal(find('pointer-direction="top"').textContent?.trim(), "up");
    assert.equal(find('pointer-direction="left"').textContent?.trim(), "👈");

    await tour.start(
      tour
        .create("snippets")
        .step({ id: "rich", content: markup("<b>rich</b>"), target, title: markup("<em>hi</em>") })
        .step({ id: "plain", content: 42, target, title: "Plain" })
        .build(),
    );
    await settle();
    assert.equal(find("header").querySelector("em")?.textContent, "hi");
    assert.equal(find("content").querySelector("b")?.textContent, "rich");
    await tour.advance();
    await settle();
    assert.equal(find("header").textContent, "Plain");
    assert.equal(find("content").textContent, "42");
  });

  test("exposes reactive tour state to descendants", async () => {
    const tour = runtime.createGlowTour();
    renderComposition({ tour });
    const output = () => container.querySelector("output")?.textContent;

    await tour.start(twoSteps(tour));
    flushSync();
    assert.equal(output(), "active:0");
    await tour.advance();
    flushSync();
    assert.equal(output(), "active:1");
  });

  test("useGlowTour exposes reactive state outside the root and disposes the tour it creates", async () => {
    let glow!: UseGlowTourResult;
    const { dispose } = render(UseGlowTour, {
      onglow: (value: UseGlowTourResult) => {
        glow = value;
      },
    });
    const output = () => container.querySelector("output")?.textContent;

    await glow.start(twoSteps(glow.tour));
    flushSync();
    assert.equal(output(), "active:0");
    await glow.advance();
    flushSync();
    assert.equal(output(), "active:1");
    glow.hidePopover();
    assert.equal(glow.popoverHidden, true);
    glow.showPopover();
    assert.equal(glow.popoverHidden, false);
    await glow.cancel();
    assert.equal(glow.status, "cancelled");
    await dispose();
    assert.equal(glow.tour.state.get().status, "disposed");
  });

  test("useGlowTour never disposes a tour it is given", async () => {
    const tour = runtime.createGlowTour();
    let glow!: UseGlowTourResult;
    const { dispose } = render(UseGlowTour, {
      onglow: (value: UseGlowTourResult) => {
        glow = value;
      },
      source: tour,
    });
    assert.equal(glow.tour, tour);
    await dispose();
    assert.equal(tour.state.get().status, "idle");
  });

  test("runs a tour started from the onMount of the component that renders it", async () => {
    const tour = runtime.createGlowTour();
    let run: Promise<void> | undefined;
    render(StartOnMount, {
      onrun: (value: Promise<void>) => {
        run = value;
      },
      tour,
      workflow: twoSteps(tour),
    });
    assert.ok(run);
    await run;
    await settle();
    assert.equal(find("header").textContent, "First");
    assert.equal(find("popover").hasAttribute("aria-hidden"), false);
  });

  test("keeps nested tour controls isolated from the outer root", async () => {
    const outer = runtime.createGlowTour();
    const inner = runtime.createGlowTour();
    render(NestedRoots, { inner, outer });
    await outer.start(twoSteps(outer, "outer"));
    await inner.start(twoSteps(inner, "inner", true));
    await settle();
    const innerRoot = container.querySelector<HTMLElement>("#inner-root");
    assert.ok(innerRoot);
    click(find("advance-trigger", innerRoot));
    await settle();
    assert.equal(inner.state.get().currentStepIndex, 1);
    assert.equal(outer.state.get().currentStepIndex, 0);
  });

  test("connects one coherent root ID family and releases it on unmount", async () => {
    const { dispose } = renderComposition({ tour: runtime.createGlowTour() });
    const root = find("root");
    const popover = find("popover");
    assert.equal(root.id, "glow-tour-root");
    assert.equal(popover.id, "glow-tour-popover");
    assert.equal(find("header").id, "glow-tour-title");
    assert.equal(find("content").id, "glow-tour-description");
    assert.equal(popover.getAttribute("aria-labelledby"), "glow-tour-title");
    assert.equal(popover.getAttribute("aria-describedby"), "glow-tour-description");
    assert.equal(find("advance-trigger").getAttribute("aria-controls"), popover.id);
    await dispose();
    assert.equal(root.id, "");
  });

  test("replaces the root lease and subscription when its tour or ID prefix changes", async () => {
    const track = () => {
      const tour = runtime.createGlowTour();
      const counts = { live: 0 };
      const { get, subscribe } = tour.state;
      const bridge = Symbol.for("@glowhop/core-tour/adapter-bridge/v1");
      const tracked = {
        ...tour,
        state: {
          get,
          subscribe(listener: Parameters<typeof subscribe>[0]) {
            counts.live += 1;
            const unsubscribe = subscribe(listener);
            return () => {
              counts.live -= 1;
              unsubscribe();
            };
          },
        },
      };
      Object.defineProperty(tracked, bridge, { value: Reflect.get(tour, bridge) });
      return { counts, tour: tracked as Tour };
    };
    const first = track();
    const second = track();
    const { dispose, update } = renderComposition({ idPrefix: "a", tour: first.tour });
    await first.tour.start(twoSteps(first.tour));
    await settle();
    // Every component of a root shares one subscription.
    assert.equal(first.counts.live, 1);

    update({ idPrefix: "b", tour: second.tour });
    await settle();
    assert.equal(first.counts.live, 0);
    assert.equal(second.counts.live, 1);
    assert.equal(find("root").id, "b-root");
    assert.equal(find("popover").id, "b-popover");
    await assert.rejects(() => first.tour.start(twoSteps(first.tour)), /connected root/i);

    await second.tour.start(twoSteps(second.tour));
    click(find("advance-trigger"));
    await settle();
    assert.equal(second.tour.state.get().currentStepIndex, 1);
    assert.equal(find("header").textContent, "Second");

    await dispose();
    await settle();
    assert.equal(second.counts.live, 0);
  });

  test("labels triggers from their props and reflects the final step", async () => {
    const tour = runtime.createGlowTour();
    const { update } = renderComposition({
      advance: { advanceLabel: "Continue", finishLabel: "Complete" },
      tour,
    });
    assert.equal(find("cancel-trigger").textContent, "Skip");
    assert.equal(find("previous-trigger").textContent, "Previous step");
    update({ cancel: { cancelLabel: "Leave" }, previous: { previousLabel: "Back" } });
    assert.equal(find("cancel-trigger").textContent, "Leave");
    assert.equal(find("cancel-trigger").getAttribute("aria-label"), "Leave");
    assert.equal(find("previous-trigger").textContent, "Back");

    // An idle tour does not disable its triggers: tour state only counts while the tour is active.
    assert.equal(find<HTMLButtonElement>("advance-trigger").disabled, false);
    await tour.start(twoSteps(tour));
    flushSync();
    assert.equal(find("advance-trigger").textContent, "Continue");
    assert.equal(find<HTMLButtonElement>("previous-trigger").disabled, true);
    await tour.advance();
    flushSync();
    assert.equal(find("advance-trigger").textContent, "Complete");
    assert.equal(find<HTMLButtonElement>("previous-trigger").disabled, false);
  });

  test("renders trigger children inside the button", async () => {
    const tour = runtime.createGlowTour();
    renderComposition({
      advance: {
        "aria-label": "Go on",
        children: createRawSnippet(() => ({ render: () => "<b>Go</b>" })),
      },
      tour,
    });
    const advance = find("advance-trigger");
    assert.equal(advance.tagName, "BUTTON");
    assert.equal(advance.textContent, "Go");
    assert.equal(advance.getAttribute("aria-label"), "Go on");
  });

  test("delegates commands to controls that appear while a tour is active", async () => {
    const tour = runtime.createGlowTour();
    const { update } = renderComposition({ advance: null, tour });
    await tour.start(twoSteps(tour));
    update({ advance: {} });
    click(find("advance-trigger"));
    await settle();
    assert.equal(tour.state.get().currentStepIndex, 1);
    assert.equal(find("previous-trigger").getAttribute("aria-keyshortcuts"), "ArrowLeft Backspace");
    click(find("previous-trigger"));
    await settle();
    assert.equal(tour.state.get().currentStepIndex, 0);
    click(find("cancel-trigger"));
    await settle();
    assert.equal(tour.state.get().status, "cancelled");
  });

  test("runs consumer click handlers before navigation and lets them prevent it", async () => {
    const tour = runtime.createGlowTour();
    const indexes: number[] = [];
    let prevent = true;
    renderComposition({
      advance: {
        onclick: (event) => {
          indexes.push(tour.state.get().currentStepIndex);
          if (prevent) event.preventDefault();
        },
      },
      tour,
    });
    await tour.start(twoSteps(tour));
    click(find("advance-trigger"));
    await settle();
    assert.equal(tour.state.get().currentStepIndex, 0);
    prevent = false;
    click(find("advance-trigger"));
    await settle();
    assert.equal(tour.state.get().currentStepIndex, 1);
    assert.deepEqual(indexes, [0, 0]);
  });

  test("keeps native disabled, consumer marker, and aria-disabled coherent when disabled toggles", async () => {
    const tour = runtime.createGlowTour();
    const { update } = renderComposition({ advance: { disabled: true }, tour });
    await tour.start(twoSteps(tour));
    flushSync();
    const advance = find<HTMLButtonElement>("advance-trigger");
    assert.equal(advance.disabled, true);
    assert.equal(advance.getAttribute("data-glow-tour-consumer-disabled"), "true");
    assert.equal(advance.getAttribute("aria-disabled"), "true");
    click(advance);
    await settle();
    assert.equal(tour.state.get().currentStepIndex, 0);

    update({ advance: { disabled: false } });
    assert.equal(advance.disabled, false);
    assert.equal(advance.hasAttribute("data-glow-tour-consumer-disabled"), false);
    assert.equal(advance.getAttribute("aria-disabled"), "false");
    click(advance);
    await settle();
    assert.equal(tour.state.get().currentStepIndex, 1);
  });

  test("keeps the inline styles the core owns when consumer attributes change", async () => {
    const tour = runtime.createGlowTour();
    const { update } = renderComposition({
      overlay: { style: "--overlay: 1" },
      popover: { class: "one", style: "--consumer: 1; color: red" },
      tour,
    });
    await tour.start(twoSteps(tour));
    await settle();
    const popover = find("popover");
    const overlay = find<SVGSVGElement>("overlay");
    // happy-dom drops the core's `max(100%, 100lvh)` overlay height, so it is not checked here.
    const owned = () => ({
      hidden: popover.hasAttribute("aria-hidden"),
      inert: popover.hasAttribute("inert"),
      overlayPointerEvents: overlay.style.getPropertyValue("pointer-events"),
      popoverOpacity: popover.style.getPropertyValue("opacity"),
      popoverTransform: popover.style.getPropertyValue("transform"),
    });
    const shown = owned();
    assert.equal(shown.popoverOpacity, "1");
    assert.equal(shown.overlayPointerEvents, "auto");
    assert.equal(shown.hidden, false);

    update({
      overlay: { style: "--overlay: 2" },
      popover: { class: "two", style: "--consumer: 2; font-weight: bold" },
    });
    assert.deepEqual(owned(), shown);
    assert.equal(popover.className, "two");
    assert.equal(overlay.style.getPropertyValue("--overlay"), "2");
    assert.equal(popover.style.getPropertyValue("--consumer"), "2");
    assert.equal(popover.style.getPropertyValue("font-weight"), "bold");
    assert.equal(popover.style.getPropertyValue("color"), "");
    assert.equal(popover.style.getPropertyValue("position"), "fixed");
  });

  test("rejects components mounted outside a root context", () => {
    assert.throws(() => render(StateObserver, {}), /must be rendered inside <GlowTourRoot/);
  });
});
