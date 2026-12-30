<script lang="ts">
import type { ComponentProps, Snippet } from "svelte";
import { GlowTour, type Tour } from "../src/index.js";
import StateObserver from "./StateObserver.svelte";

// A root with every primitive; `null` leaves a trigger out.
type Props = {
  advance?: ComponentProps<typeof GlowTour.AdvanceTrigger> | null;
  cancel?: ComponentProps<typeof GlowTour.CancelTrigger> | null;
  children?: Snippet;
  idPrefix?: string;
  overlay?: ComponentProps<typeof GlowTour.Overlay>;
  pointer?: ComponentProps<typeof GlowTour.Pointer>;
  popover?: ComponentProps<typeof GlowTour.Popover>;
  previous?: ComponentProps<typeof GlowTour.PreviousTrigger> | null;
  root?: Omit<ComponentProps<typeof GlowTour.Root>, "idPrefix" | "tour">;
  tour: Tour;
};
let {
  advance = {},
  cancel = {},
  children,
  idPrefix,
  overlay = {},
  pointer = {},
  popover = {},
  previous = {},
  root = {},
  tour,
}: Props = $props();
</script>

<GlowTour.Root {...root} {idPrefix} {tour}>
  <GlowTour.Overlay {...overlay} />
  <GlowTour.Pointer {...pointer} />
  <GlowTour.Popover {...popover}>
    <GlowTour.Header />
    <GlowTour.Content />
    <GlowTour.Footer>
      {#if cancel}<GlowTour.CancelTrigger {...cancel} />{/if}
      {#if previous}<GlowTour.PreviousTrigger {...previous} />{/if}
      {#if advance}<GlowTour.AdvanceTrigger {...advance} />{/if}
    </GlowTour.Footer>
  </GlowTour.Popover>
  <StateObserver />
  {@render children?.()}
</GlowTour.Root>
