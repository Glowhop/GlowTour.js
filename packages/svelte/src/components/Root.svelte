<script lang="ts">
import { provideTourScope } from "../scope.svelte.js";
import type { RootProps } from "./types.js";

let { children, idPrefix, tour, ...rest }: RootProps = $props();
const scope = provideTourScope(() => tour);
let root: HTMLElement;

scope.connectRoot(
  () => root,
  () => idPrefix,
);
</script>

<div {...rest} data-glow-tour-root="" bind:this={root}>{@render children?.()}</div>
