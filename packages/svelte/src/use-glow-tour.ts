import type { GlowTourOptions } from "@glowhop/core-tour";
import { onDestroy } from "svelte";
import { createSubscriber } from "svelte/reactivity";
import { createGlowTour, type Tour, type TourState } from "./glow-tour.js";
import { defineStateGetters, useTourScope } from "./scope.svelte.js";

/** What `useGlowTour` returns: the tour, its methods, and one reactive getter per state field. */
export type UseGlowTourResult = Pick<
  Tour,
  "advance" | "cancel" | "create" | "goTo" | "hidePopover" | "previous" | "showPopover" | "start"
> & {
  /** The tour instance, to pass to `GlowTourDefault` or `GlowTourRoot`. */
  readonly tour: Tour;
} & Readonly<TourState>;

/**
 * Runs a tour from a component, with its state as reactive getters.
 *
 * Read state from the returned object (`glow.status`): destructuring a state field copies its
 * current value. Methods can be destructured.
 *
 * Called with options, it creates a tour and disposes it when the component is destroyed.
 * Called with an existing tour, it only reads it and never disposes it.
 * @param source Options for a new tour, or an existing tour to share.
 * @returns The tour, its methods, and one reactive getter per state field.
 */
export function useGlowTour(source: GlowTourOptions | Tour = {}): UseGlowTourResult {
  const shared = "start" in source;
  const tour = shared ? source : createGlowTour(source);
  if (!shared) onDestroy(tour.dispose);
  const subscribe = createSubscriber((update) => tour.state.subscribe(update));
  const { advance, cancel, create, goTo, hidePopover, previous, showPopover, start } = tour;
  return defineStateGetters(
    { advance, cancel, create, goTo, hidePopover, previous, showPopover, start, tour },
    () => {
      subscribe();
      return tour.state.get();
    },
  );
}

/**
 * Reads the state of the tour rendered by the enclosing `<GlowTourRoot>`.
 *
 * Use it to build tour UI inside the root; use `useGlowTour` to run a tour from a component. Read
 * fields from the returned object (`context.status`) to keep them reactive.
 * @returns The current tour state, as reactive getters.
 */
export function useGlowTourContext(): Readonly<TourState> {
  const scope = useTourScope();
  return defineStateGetters({}, () => scope.state);
}
