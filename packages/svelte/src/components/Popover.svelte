<script lang="ts">
import { POPOVER_IDLE_STYLE } from "@glowhop/core-tour/adapter";
import { useIdleStyle, useTourScope } from "../scope.svelte.js";
import type { ElementProps } from "./types.js";

let { children, class: className, style, ...rest }: ElementProps = $props();
const scope = useTourScope();
let element: HTMLElement;
const idleStyle = useIdleStyle(
  POPOVER_IDLE_STYLE,
  () => element,
  () => style,
);
// Without a title, the content names the dialog instead of describing it.
const titled = $derived(!scope.step || scope.step.title != null);

scope.bindElement((binding) => binding.bindPopover(element));
</script>

<section
  {...rest}
  aria-describedby={titled ? scope.ids?.description : undefined}
  aria-hidden="true"
  aria-labelledby={titled ? scope.ids?.title : scope.ids?.description}
  class={[className, scope.step?.classNames?.popover]}
  data-glow-tour-popover=""
  id={scope.ids?.popover}
  inert
  role="dialog"
  style={idleStyle}
  tabindex={-1}
  bind:this={element}
>{@render children?.()}</section>
