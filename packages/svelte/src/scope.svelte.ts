import {
  type AdapterRootBinding,
  type CssStyleRecord,
  connectGlowTourRoot,
  styleRecordToCssText,
} from "@glowhop/core-tour/adapter";
import { getContext, setContext, untrack } from "svelte";
import { createSubscriber } from "svelte/reactivity";
import type { Tour, TourState } from "./glow-tour.js";

const TOUR_SCOPE = Symbol("GlowTourScope");

type Bind = (binding: AdapterRootBinding) => () => void;

/** What `GlowTourRoot` shares with the components rendered inside it. */
export class TourScope {
  readonly #source: () => Tour;
  // Derived so that a parent passing the same tour again does not reconnect the root.
  readonly #tour = $derived.by(() => this.#source());
  readonly #subscribe = $derived.by(() => {
    const { state } = this.#tour;
    return createSubscriber((update) => state.subscribe(update));
  });
  readonly #elements = new Map<Bind, (() => void) | undefined>();
  #binding = $state.raw<AdapterRootBinding | null>(null);

  constructor(tour: () => Tour) {
    this.#source = tour;
  }

  /** The IDs of the live root lease, or `undefined` on the server and until the root is mounted. */
  get ids() {
    return this.#binding?.ids;
  }

  /** The state of the root's current tour, tracked by the effect or template that reads it. */
  get state(): TourState {
    this.#subscribe();
    return this.#tour.state.get();
  }

  get step() {
    return this.state.currentStep?.currentProps ?? null;
  }

  /** Connects the root element while the calling component is mounted. */
  connectRoot(root: () => HTMLElement, idPrefix: () => string | undefined) {
    const prefix = $derived(idPrefix());
    $effect(() => {
      const binding = connectGlowTourRoot(this.#tour, { idPrefix: prefix, root: root() });
      this.#binding = binding;
      // The effects of the elements inside the root ran first. Binding them here, rather than in
      // an effect that depends on `#binding`, lets `onMount` start a tour.
      for (const bind of this.#elements.keys()) this.#elements.set(bind, bind(binding));
      return () => {
        binding.release();
        this.#binding = null;
      };
    });
  }

  /** Binds an element to every root lease that is live while the calling component is mounted. */
  bindElement(bind: Bind) {
    $effect(() => {
      const binding = untrack(() => this.#binding);
      this.#elements.set(bind, binding ? bind(binding) : undefined);
      return () => {
        this.#elements.get(bind)?.();
        this.#elements.delete(bind);
      };
    });
  }
}

export function provideTourScope(tour: () => Tour): TourScope {
  return setContext(TOUR_SCOPE, new TourScope(tour));
}

export function useTourScope(): TourScope {
  const scope = getContext<TourScope | undefined>(TOUR_SCOPE);
  if (!scope) {
    throw new Error("GlowTour components must be rendered inside <GlowTourRoot tour={...}>.");
  }
  return scope;
}

/** Defines one reactive getter per tour state field on `target`. */
export function defineStateGetters<T extends object>(target: T, read: () => TourState) {
  for (const key of Object.keys(untrack(read)) as (keyof TourState)[]) {
    Object.defineProperty(target, key, { enumerable: true, get: () => read()[key] });
  }
  return target as T & TourState;
}

/**
 * Renders the consumer's `style` over an element's idle style, then applies later changes to it
 * one property at a time.
 *
 * Svelte replaces the whole inline style when a `style` attribute changes, which would drop the
 * values the core sets during a tour (`opacity`, `transform`, `pointer-events`).
 * @returns The `style` attribute to render, which never changes.
 */
export function useIdleStyle(
  idle: CssStyleRecord,
  element: () => HTMLElement | SVGElement,
  style: () => string | null | undefined,
): string {
  let applied = untrack(style) ?? "";
  const rendered = `${styleRecordToCssText(idle)} ${applied}`.trim();
  $effect(() => {
    const next = style() ?? "";
    if (next === applied) return;
    const target = element();
    const parse = (css: string) => {
      const declarations = target.ownerDocument.createElement("i").style;
      declarations.cssText = css;
      return declarations;
    };
    const before = parse(applied);
    const after = parse(next);
    for (const name of new Set([...Array.from(before), ...Array.from(after)])) {
      const value = after.getPropertyValue(name);
      const priority = after.getPropertyPriority(name);
      if (
        value === before.getPropertyValue(name) &&
        priority === before.getPropertyPriority(name)
      ) {
        continue;
      }
      // An empty value removes the property.
      target.style.setProperty(name, value, priority);
    }
    applied = next;
  });
  return rendered;
}
