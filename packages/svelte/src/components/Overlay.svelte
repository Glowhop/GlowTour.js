<script lang="ts">
import {
  OVERLAY_IDLE_ATTRIBUTES,
  OVERLAY_IDLE_STYLE,
  OVERLAY_PATH_IDLE_ATTRIBUTES,
} from "@glowhop/core-tour/adapter";
import { useIdleStyle, useTourScope } from "../scope.svelte.js";
import type { OverlayProps } from "./types.js";

let { children, class: className, style, viewBox = "0 0 0 0", ...rest }: OverlayProps = $props();
const scope = useTourScope();
let element: SVGSVGElement;
const idleStyle = useIdleStyle(
  OVERLAY_IDLE_STYLE,
  () => element,
  () => style,
);

scope.bindElement((binding) => binding.bindOverlay(element));
</script>

<svg
  {...rest}
  {...OVERLAY_IDLE_ATTRIBUTES}
  aria-hidden="true"
  class={[className, scope.step?.classNames?.overlay]}
  data-glow-tour-overlay=""
  focusable="false"
  role="presentation"
  style={idleStyle}
  {viewBox}
  bind:this={element}
>
  <path {...OVERLAY_PATH_IDLE_ATTRIBUTES} data-glow-tour-overlay-path="" fill-rule="evenodd"></path>
  {@render children?.()}
</svg>
