<script lang="ts">
import { POINTER_IDLE_STYLE } from "@glowhop/core-tour/adapter";
import { useIdleStyle, useTourScope } from "../scope.svelte.js";
import StepContent from "./StepContent.svelte";
import type { PointerProps } from "./types.js";

const DEFAULT_DIRECTION_CONTENT = { bottom: "👇", left: "👈", right: "👉", top: "👆" };
const directions = ["bottom", "left", "right", "top"] as const;

let { class: className, directionContent, style, ...rest }: PointerProps = $props();
const scope = useTourScope();
let element: HTMLElement;
const idleStyle = useIdleStyle(
  POINTER_IDLE_STYLE,
  () => element,
  () => style,
);

scope.bindElement((binding) => binding.bindPointer(element));
</script>

<div
  {...rest}
  aria-hidden="true"
  class={[className, scope.step?.classNames?.pointer]}
  data-glow-tour-pointer=""
  style={idleStyle}
  bind:this={element}
>
  {#each directions as direction (direction)}
    <div data-glow-tour-pointer-direction={direction}>
      <StepContent value={directionContent?.[direction] ?? DEFAULT_DIRECTION_CONTENT[direction]} />
    </div>
  {/each}
</div>
