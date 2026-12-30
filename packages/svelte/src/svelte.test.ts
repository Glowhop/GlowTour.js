import { describe, test } from "bun:test";
import assert from "node:assert/strict";
import type { ComponentProps } from "svelte";
import { render } from "svelte/server";
import Composition from "../fixtures/Composition.svelte";
import StateObserver from "../fixtures/StateObserver.svelte";
import UseGlowTour from "../fixtures/UseGlowTour.svelte";
import type {
  GlowTourOptions,
  StartOptions,
  StepPropsStore,
  Tour,
  TourState,
  UseGlowTourResult,
  WorkflowDefinition,
} from "./index.js";
import * as runtime from "./index.js";

const tour: Tour = runtime.createGlowTour();
const tourState: TourState | null = null;
const stepPropsStore: StepPropsStore | null = null;
const workflowDefinition: WorkflowDefinition | null = null;
const startOptions: StartOptions | null = null;
const glowTourOptions: GlowTourOptions = {
  onSubscriberError: (error) => {
    const typedError: Error = error;
    void typedError;
  },
};
void [tour, tourState, stepPropsStore, workflowDefinition, startOptions, glowTourOptions];

// Components render a fixed element that core binds to: none of them takes an `as` prop.
type FooterProps = ComponentProps<typeof runtime.GlowTourFooter>;
type PopoverProps = ComponentProps<typeof runtime.GlowTourPopover>;
type PointerProps = ComponentProps<typeof runtime.GlowTourPointer>;
const footerProps: FooterProps = { class: "tour-footer" };
const popoverProps: PopoverProps = { class: ["tour-popover", { open: true }] };
const pointerProps: PointerProps = { class: "tour-pointer", directionContent: { top: "^" } };
// @ts-expect-error GlowTourFooter has no `as` prop.
const footerWithAs: FooterProps = { as: "div" };
// @ts-expect-error GlowTourPopover has no `as` prop.
const popoverWithAs: PopoverProps = { as: "div" };
// @ts-expect-error GlowTourPointer has no `as` prop.
const pointerWithAs: PointerProps = { as: "span" };
void [footerProps, popoverProps, pointerProps, footerWithAs, popoverWithAs, pointerWithAs];

const attributesOf = (html: string, marker: string) =>
  html.match(new RegExp(`<[^>]*\\s${marker}(?:=|\\s|>)[^>]*>`))?.[0] ?? "";

describe("svelte adapter contract", () => {
  test("forwards subscriber error handlers to the core tour", () => {
    const errors: Error[] = [];
    const tour = runtime.createGlowTour({ onSubscriberError: (error) => void errors.push(error) });

    tour.state.subscribe(() => {
      throw new Error("svelte subscriber failure");
    });

    assert.deepEqual(
      errors.map((error) => error.message),
      ["svelte subscriber failure"],
    );
  });

  test("exports an instance factory and component namespace without legacy runtime values", () => {
    assert.deepEqual(Object.keys(runtime).sort(), [
      "GlowTour",
      "GlowTourAdvanceTrigger",
      "GlowTourCancelTrigger",
      "GlowTourContent",
      "GlowTourDefault",
      "GlowTourFooter",
      "GlowTourHeader",
      "GlowTourOverlay",
      "GlowTourPointer",
      "GlowTourPopover",
      "GlowTourPreviousTrigger",
      "GlowTourRoot",
      "createGlowTour",
      "useGlowTour",
      "useGlowTourContext",
    ]);
    for (const value of Object.values(runtime)) {
      assert.equal(typeof value, value === runtime.GlowTour ? "object" : "function");
    }
  });

  test("exposes the composition components under the GlowTour namespace", () => {
    const { GlowTourDefault: _default, ...components } = Object.fromEntries(
      Object.entries(runtime).filter(([name]) => /^GlowTour./.test(name)),
    );
    assert.deepEqual(
      { ...runtime.GlowTour },
      Object.fromEntries(
        Object.entries(components).map(([name, value]) => [name.replace("GlowTour", ""), value]),
      ),
    );
  });

  test("renders a root boundary without client-generated IDs during SSR", () => {
    const { body } = render(Composition, { props: { tour: runtime.createGlowTour() } });

    assert.match(body, /data-glow-tour-root/);
    assert.match(body, /<output>idle:-?\d+<\/output>/);
    assert.doesNotMatch(body, /id="glow-tour/);
    assert.doesNotMatch(body, /aria-labelledby/);
    assert.doesNotMatch(body, /aria-describedby/);
  });

  test("renders the idle presentation into the GlowTourDefault markup before any binding runs", () => {
    // Overlay, pointer and popover are always rendered: server markup must keep them out of flow
    // and invisible until the core binds them.
    const { body } = render(runtime.GlowTourDefault, {
      props: { idPrefix: "svelte-idle", tour: runtime.createGlowTour() },
    });

    const popover = attributesOf(body, "data-glow-tour-popover");
    assert.match(popover, /^<section/);
    assert.match(popover, /style="[^"]*position: fixed[^"]*"/);
    assert.match(popover, /style="[^"]*opacity: 0[^"]*"/);
    assert.match(popover, /aria-hidden="true"/);
    assert.match(popover, /\sinert\b/);

    const pointer = attributesOf(body, "data-glow-tour-pointer");
    assert.match(pointer, /style="[^"]*position: fixed[^"]*"/);
    assert.match(pointer, /style="[^"]*opacity: 0[^"]*"/);
    assert.match(pointer, /aria-hidden="true"/);

    const overlay = attributesOf(body, "data-glow-tour-overlay");
    assert.match(overlay, /viewBox="0 0 0 0"/);
    assert.match(overlay, /preserveAspectRatio="xMinYMin slice"/);
    assert.match(overlay, /\sinert\b/);

    const path = attributesOf(body, "data-glow-tour-overlay-path");
    assert.match(path, /opacity="0"/);
    assert.match(path, /pointer-events="auto"/);
    assert.match(path, /cursor="auto"/);
  });

  test("keeps the idle style under the consumer's own on the server", () => {
    const { body } = render(Composition, {
      props: { popover: { style: "color: red" }, tour: runtime.createGlowTour() },
    });
    const popover = attributesOf(body, "data-glow-tour-popover");
    assert.match(popover, /style="[^"]*opacity: 0;[^"]*color: red"/);
  });

  test("useGlowTour disposes the tour it creates once the server has rendered it", () => {
    let glow: UseGlowTourResult | undefined;
    const { body } = render(UseGlowTour, {
      props: {
        onglow: (value: UseGlowTourResult) => {
          glow = value;
        },
      },
    });
    assert.match(body, /<output>idle:/);
    assert.equal(glow?.tour.state.get().status, "disposed");
  });

  test("rejects components rendered outside a root context", () => {
    assert.throws(() => render(StateObserver).body, /must be rendered inside <GlowTourRoot/);
  });
});
