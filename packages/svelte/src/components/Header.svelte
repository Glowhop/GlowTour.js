<script lang="ts">
import { useTourScope } from "../scope.svelte.js";
import StepContent from "./StepContent.svelte";
import type { ContentProps } from "./types.js";

let { class: className, ...rest }: ContentProps = $props();
const scope = useTourScope();
const step = $derived(scope.step);
</script>

{#if !step || step.title != null}
  <header
    {...rest}
    class={[className, step?.classNames?.header]}
    data-glow-tour-header=""
    id={scope.ids?.title}
  ><StepContent value={step?.title} /></header>
{/if}
