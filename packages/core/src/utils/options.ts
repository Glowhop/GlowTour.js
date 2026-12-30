import type { DeepReadonly, ReadonlyStepProps } from "../definition";
import type {
  AnimationOptions,
  BaseOptions,
  IndicatorOptions,
  OverlayOptions,
  PopoverOptions,
  ScrollOptions,
  StepBehavior,
  StepPropsPatch,
  TourClassNames,
  TourControls,
} from "../types";

/**
 * Merges a partial change into step props: fields it leaves out are kept, `data` is merged key by
 * key, `overlay` / `popover` / `indicator` / `behavior` / `controls` go through their option merges,
 * `classNames` is merged per component, and arrays are replaced.
 * Builds a step's initial props over the workflow defaults, and backs `StepPropsStore.update`.
 */
export function mergeStepProps<T>(
  base: StepPropsPatch<T>,
  patch: StepPropsPatch<T>,
): ReadonlyStepProps<T> {
  return {
    ...base,
    ...patch,
    data: patch.data ? { ...base.data, ...patch.data } : base.data,
    overlay: mergeOverlayOptions(base.overlay, patch.overlay),
    popover: mergePopoverOptions(base.popover, patch.popover),
    indicator: mergeIndicatorOptions(base.indicator, patch.indicator),
    behavior: mergeStepBehavior(base.behavior, patch.behavior),
    controls: mergeControls(base.controls, patch.controls),
    classNames: mergeClassNames(base.classNames, patch.classNames),
  } as ReadonlyStepProps<T>;
}

/**
 * Merges flat options field by field: a field the overrides leave out or set to `undefined` keeps
 * its default. Always returns a new object, or `undefined` when neither side is given.
 */
function mergeFields<T extends object>(defaults?: T, overrides?: T): T | undefined {
  if (!defaults && !overrides) return undefined;
  const merged = { ...defaults } as T;
  for (const key in overrides) merged[key] = overrides[key] ?? merged[key];
  return merged;
}

/** Merges `classNames` per component: a component the patch leaves out keeps its classes. */
const mergeClassNames = mergeFields<TourClassNames>;

/** Merges the options of an animated element, `animation` included. */
function mergeElementOptions<T extends BaseOptions>(defaults?: T, overrides?: T): T | undefined {
  const merged = mergeFields(defaults, overrides);
  if (merged) merged.animation = mergeFields(defaults?.animation, overrides?.animation);
  return merged;
}

export const mergeOverlayOptions = mergeElementOptions<OverlayOptions>;

export const mergeIndicatorOptions = mergeElementOptions<IndicatorOptions>;

export function mergePopoverOptions(
  defaults?: PopoverOptions,
  overrides?: PopoverOptions,
): PopoverOptions | undefined {
  const merged = mergeElementOptions(defaults, overrides);
  if (merged) merged.arrow = mergeFields(defaults?.arrow, overrides?.arrow);
  return merged;
}

export const mergeScrollOptions = mergeFields<ScrollOptions>;

export const mergeAnimationOptions = mergeFields<AnimationOptions>;

export function mergeStepBehavior(
  defaults?: StepBehavior,
  overrides?: StepBehavior,
): StepBehavior | undefined {
  const merged = mergeFields(defaults, overrides);
  if (merged) {
    merged.missingTarget = mergeFields(defaults?.missingTarget, overrides?.missingTarget);
    merged.scroll = mergeFields(defaults?.scroll, overrides?.scroll);
  }
  return merged;
}

/** Merges `controls` per command, then per field: a step setting `advance.state` keeps the workflow `advance.keys`. */
function mergeControls(
  defaults?: TourControls,
  overrides?: TourControls,
): TourControls | undefined {
  if (!defaults && !overrides) return undefined;
  return {
    previous: mergeFields(defaults?.previous, overrides?.previous),
    advance: mergeFields(defaults?.advance, overrides?.advance),
    cancel: mergeFields(defaults?.cancel, overrides?.cancel),
  };
}

/** Whether a control is enabled, so its button, keys and `overlayClick` may run its command. */
export function isControlAvailable(
  props: { readonly controls?: DeepReadonly<TourControls> } | undefined,
  command: "advance" | "previous" | "cancel",
) {
  return props !== undefined && props.controls?.[command]?.state !== "disabled";
}
