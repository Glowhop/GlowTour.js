<script lang="ts">
import "@glowhop/styles-tour/default.css";
import { createGlowTour, GlowTourDefault } from "@glowhop/svelte-tour";

const tour = createGlowTour();
const workflow = tour
  .create("welcome")
  .step({ id: "welcome", target: "#welcome", title: "Welcome", content: "Hello world!" })
  .build();
</script>

<div style="padding: 20px">
  <h1>GlowTour.js - Svelte Example</h1>
  <button
    id="welcome"
    type="button"
    onclick={() => tour.start(workflow)}
    style="padding: 10px 20px; font-size: 16px"
  >
    Start tour
  </button>
</div>
<GlowTourDefault {tour} />
