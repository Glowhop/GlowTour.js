<script lang="ts">
import type { Tour } from "../src/index.js";
import Composition from "./Composition.svelte";

let { onerror, tour }: { onerror: (error: unknown) => void; tour: Tour } = $props();
</script>

<svelte:boundary {onerror}>
  <Composition idPrefix="svelte-duplicate" {tour} />
</svelte:boundary>
