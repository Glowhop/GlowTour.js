<script lang="ts">
import type { Tour } from "../src/index.js";
import Composition from "./Composition.svelte";

let { inner, outer }: { inner: Tour; outer: Tour } = $props();
</script>

<Composition idPrefix="outer" tour={outer}>
  <Composition idPrefix="inner" tour={inner} />
</Composition>
