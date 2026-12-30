import type { Component } from "svelte";
import Advance from "./AdvanceTrigger.svelte";
import Cancel from "./CancelTrigger.svelte";
import Content from "./Content.svelte";
import Default from "./DefaultTour.svelte";
import Footer from "./Footer.svelte";
import Header from "./Header.svelte";
import Overlay from "./Overlay.svelte";
import Pointer from "./Pointer.svelte";
import Popover from "./Popover.svelte";
import Previous from "./PreviousTrigger.svelte";
import Root from "./Root.svelte";
import type {
  AdvanceTriggerProps,
  CancelTriggerProps,
  ContentProps,
  ElementProps,
  GlowTourDefaultProps,
  OverlayProps,
  PointerProps,
  PreviousTriggerProps,
  RootProps,
} from "./types.js";

// The props are declared here rather than inferred from the `.svelte` files, so the published
// declarations and the API report come from plain TypeScript. `svelte-check` verifies that each
// component accepts them.

/**
 * Root component that must wrap all other tour components.
 *
 * Manages tour initialization and connects the tour instance to the DOM.
 */
export const GlowTourRoot: Component<RootProps> = Root;

/**
 * The popover container that displays step content.
 *
 * Renders as a `<section>`.
 * Should contain GlowTourHeader, GlowTourContent, and GlowTourFooter components.
 */
export const GlowTourPopover: Component<ElementProps> = Popover;

/** Displays the title of the current step. */
export const GlowTourHeader: Component<ContentProps> = Header;

/** Displays the body content of the current step. */
export const GlowTourContent: Component<ContentProps> = Content;

/** The footer section of the popover, typically containing navigation buttons. */
export const GlowTourFooter: Component<ElementProps> = Footer;

/**
 * The dimmed overlay backdrop that highlights the target element.
 * Renders as an SVG with a cutout around the target.
 */
export const GlowTourOverlay: Component<OverlayProps> = Overlay;

/**
 * A pointer/indicator that visually highlights the target element.
 * Displays directional content (emoji or custom content) based on pointer position.
 * Renders as a `<div>`.
 */
export const GlowTourPointer: Component<PointerProps> = Pointer;

/**
 * Button that navigates to the previous step.
 * Automatically disabled based on tour state.
 */
export const GlowTourPreviousTrigger: Component<PreviousTriggerProps> = Previous;

/**
 * Button that navigates to the next step, or finishes the tour on the last step.
 * Automatically disabled based on tour state.
 */
export const GlowTourAdvanceTrigger: Component<AdvanceTriggerProps> = Advance;

/**
 * Button that cancels the tour.
 * Automatically disabled based on tour state.
 */
export const GlowTourCancelTrigger: Component<CancelTriggerProps> = Cancel;

/**
 * A default tour UI component that includes overlay, pointer, popover with header, content, and footer.
 * Provides all standard tour controls (previous, advance, cancel buttons).
 */
export const GlowTourDefault: Component<GlowTourDefaultProps> = Default;
