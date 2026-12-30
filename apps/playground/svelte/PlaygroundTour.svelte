<script lang="ts">
import { GlowTour, type Tour } from "@glowhop/svelte-tour";

let { tour }: { tour: Tour } = $props();
</script>

<GlowTour.Root {tour}>
  <GlowTour.Overlay />
  <GlowTour.Pointer />
  <GlowTour.Popover>
    <GlowTour.Header />
    <GlowTour.Content />
    <GlowTour.Footer>
      <GlowTour.PreviousTrigger />
      <GlowTour.AdvanceTrigger />
      <GlowTour.CancelTrigger />
    </GlowTour.Footer>
  </GlowTour.Popover>
</GlowTour.Root>
