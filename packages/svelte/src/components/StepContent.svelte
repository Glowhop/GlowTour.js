<script lang="ts">
import type { SvelteTourContent } from "../glow-tour.js";

let { value }: { value: SvelteTourContent } = $props();
</script>

{#if typeof value === "function"}{@render value()}{:else}{value}{/if}
