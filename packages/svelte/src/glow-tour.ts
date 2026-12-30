import type {
  GlowTour as CoreGlowTour,
  StartOptions as CoreStartOptions,
  StepPropsStore as CoreStepPropsStore,
  TourState as CoreTourState,
  WorkflowDefinition as CoreWorkflowDefinition,
  GlowTourOptions,
} from "@glowhop/core-tour";
import { createGlowTour as createCoreGlowTour } from "@glowhop/core-tour";
import type { Snippet } from "svelte";

/**
 * Svelte content type: text, or a snippet without parameters for markup.
 *
 * A component is not accepted, because nothing tells it apart from a snippet at runtime: render it
 * inside a snippet.
 */
export type SvelteTourContent = Snippet | string | number | null | undefined;
/** Svelte tour controller instance. */
export type Tour = CoreGlowTour<SvelteTourContent>;
/** Svelte tour state snapshot. */
export type TourState = CoreTourState<SvelteTourContent>;
/** Svelte step properties store. */
export type StepPropsStore = CoreStepPropsStore<SvelteTourContent>;
/** Svelte workflow definition. */
export type WorkflowDefinition = CoreWorkflowDefinition<SvelteTourContent>;
/** Svelte tour start options. */
export type StartOptions = CoreStartOptions<SvelteTourContent>;

/**
 * Creates a new GlowTour.js instance for Svelte.
 * @param options Tour options for error handling.
 * @returns A tour controller ready to run Svelte workflows.
 */
export function createGlowTour(options: GlowTourOptions = {}): Tour {
  return createCoreGlowTour<SvelteTourContent>(options);
}
