<script lang="ts">
import { useTourScope } from "../scope.svelte.js";
import Trigger from "./Trigger.svelte";
import type { AdvanceTriggerProps } from "./types.js";

let {
  advanceLabel = "Advance step",
  finishLabel = "Finish tour",
  ...rest
}: AdvanceTriggerProps = $props();
const scope = useTourScope();
// The wait on the next step's target refuses an advance, whoever owns the button.
const capabilityDisabled = $derived(
  scope.state.awaitingTarget ||
    (scope.state.status === "active" && !scope.state.canAdvance) ||
    scope.step?.controls?.advance?.state === "disabled",
);
</script>

<Trigger
  {...rest}
  {capabilityDisabled}
  label={scope.state.isLastStep ? finishLabel : advanceLabel}
  marker="advance"
/>
