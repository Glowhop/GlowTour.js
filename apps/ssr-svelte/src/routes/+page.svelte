<script lang="ts">
import "@glowhop/styles-tour/default.css";
import { GlowTourDefault, useGlowTour } from "@glowhop/svelte-tour";

// Created inside the component, as the SSR guide recommends: one tour per request on the server.
const glow = useGlowTour();
const workflow = glow
  .create("welcome")
  .step({
    id: "tour-target",
    target: "#tour-target",
    title: "Welcome",
    content: "This is the first step.",
  })
  .step({ id: "tour-trigger", target: "#tour-trigger", title: "Trigger", content: secondStep })
  .build();
</script>

{#snippet secondStep()}
  This is the <strong>second</strong> step.
{/snippet}

<main style="padding: 24px">
  <h1 id="tour-target">GlowTour.js SSR (SvelteKit) verification</h1>
  <button id="tour-trigger" type="button" onclick={() => glow.start(workflow)}>Start tour</button>
  <output id="tour-status">{glow.status}</output>
  <GlowTourDefault tour={glow.tour} />
</main>
