import type { Snippet } from "svelte";
import type { HTMLAttributes, HTMLButtonAttributes, SVGAttributes } from "svelte/elements";
import type { SvelteTourContent, Tour } from "../glow-tour.js";

export type RootProps = Omit<HTMLAttributes<HTMLDivElement>, "id"> & {
  idPrefix?: string;
  tour: Tour;
};
export type ElementProps = Omit<HTMLAttributes<HTMLElement>, "id">;
export type ContentProps = Omit<ElementProps, "children">;
export type OverlayProps = SVGAttributes<SVGSVGElement>;

/** Content displayed in the pointer indicator for each direction. */
export interface PointerDirectionContent {
  readonly top?: SvelteTourContent;
  readonly bottom?: SvelteTourContent;
  readonly left?: SvelteTourContent;
  readonly right?: SvelteTourContent;
}

export type PointerProps = Omit<ContentProps, "aria-hidden"> & {
  directionContent?: PointerDirectionContent;
};
/** `children` replaces the label inside the button. */
export type ButtonProps = Omit<HTMLButtonAttributes, "type"> & { children?: Snippet };
export type PreviousTriggerProps = ButtonProps & { previousLabel?: string };
export type AdvanceTriggerProps = ButtonProps & { finishLabel?: string; advanceLabel?: string };
export type CancelTriggerProps = ButtonProps & { cancelLabel?: string };

/** Props for the GlowTourDefault component. */
export interface GlowTourDefaultProps {
  /** Optional prefix for internal element IDs. */
  readonly idPrefix?: string;
  /** The tour controller instance. */
  readonly tour: Tour;
}
