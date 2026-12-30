<script lang="ts">
import { useTourScope } from "../scope.svelte.js";
import Trigger from "./Trigger.svelte";
import type { PreviousTriggerProps } from "./types.js";

let { previousLabel = "Previous step", ...rest }: PreviousTriggerProps = $props();
const scope = useTourScope();
// Tour state disables a trigger only while the tour is active: disabling it natively outside
// of that, as a replacing start does, would blur the focused trigger. The first step is the
// exception: it has nothing to go back to as soon as it is committed, transition included.
const capabilityDisabled = $derived(
  scope.state.isFirstStep ||
    (scope.state.status === "active" && !scope.state.canPrevious) ||
    scope.step?.controls?.previous?.state === "disabled",
);
</script>

<Trigger {...rest} {capabilityDisabled} label={previousLabel} marker="previous" />
