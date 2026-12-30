<script lang="ts">
import { useGlowTourContext } from "@glowhop/svelte-tour";

const context = useGlowTourContext();
</script>

<div class="tutorial-status">
  <output data-testid="tour-status">
    {context.status}{context.status === "active"
      ? ` · step ${context.currentStepIndex + 1} / ${context.totalSteps}`
      : ""}
  </output>
</div>
