<script lang="ts">
import { useTourScope } from "../scope.svelte.js";
import type { ElementProps } from "./types.js";

let { children, class: className, ...rest }: ElementProps = $props();
const scope = useTourScope();
</script>

<footer {...rest} class={[className, scope.step?.classNames?.footer]} data-glow-tour-footer="">
  {@render children?.()}
</footer>
