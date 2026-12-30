<script lang="ts">
import { useTourScope } from "../scope.svelte.js";
import Trigger from "./Trigger.svelte";
import type { CancelTriggerProps } from "./types.js";

let { cancelLabel = "Skip", ...rest }: CancelTriggerProps = $props();
const scope = useTourScope();
const capabilityDisabled = $derived(
  (scope.state.status === "active" && !scope.state.canCancel) ||
    scope.step?.controls?.cancel?.state === "disabled",
);
</script>

<Trigger {...rest} {capabilityDisabled} label={cancelLabel} marker="cancel" />
