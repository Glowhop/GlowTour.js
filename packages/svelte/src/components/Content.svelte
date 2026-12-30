<script lang="ts">
import { useTourScope } from "../scope.svelte.js";
import StepContent from "./StepContent.svelte";
import type { ContentProps } from "./types.js";

let { class: className, ...rest }: ContentProps = $props();
const scope = useTourScope();
const step = $derived(scope.step);
</script>

<div
  {...rest}
  aria-live="polite"
  class={[className, step?.classNames?.content]}
  data-glow-tour-content=""
  id={scope.ids?.description}
><StepContent value={step?.content} /></div>
