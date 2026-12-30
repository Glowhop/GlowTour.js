# @glowhop/svelte-tour

Published with the upcoming 1.6.

ESM-only Svelte 5 adapter with native components, snippets, and rune-compatible reactive state. Content is text or a snippet. See the [Core guide](https://github.com/Glowhop/GlowTour.js/tree/main/packages/core) for workflow options and actions.

Compatibility: Svelte 5.16+ (`^5.16.0`); Svelte 4 is not supported. SSR: the root renders through Svelte's server build and browser work starts on mount; hydration is verified at package level and in a production SvelteKit app. Full contract: [compatibility](https://github.com/Glowhop/GlowTour.js/blob/main/docs/compatibility.md).

<!-- glow-tour:snippet svelte-quick-start -->
```svelte
<script lang="ts">
  import "@glowhop/styles-tour/default.css";
  import { GlowTourDefault, createGlowTour } from "@glowhop/svelte-tour";

  const tour = createGlowTour();
  const workflow = tour
    .create("intro")
    .step({ id: "welcome", target: "#welcome", title: "Welcome", content: "Hello." })
    .build();
</script>

<button id="welcome" type="button" onclick={() => tour.start(workflow)}>Start tour</button>
<GlowTourDefault {tour} />
```

<!-- glow-tour:snippet svelte-advanced -->
```svelte
<script lang="ts">
  import {
    GlowTourAdvanceTrigger,
    GlowTourContent,
    GlowTourFooter,
    GlowTourHeader,
    GlowTourOverlay,
    GlowTourPopover,
    GlowTourRoot,
    useGlowTour,
  } from "@glowhop/svelte-tour";

  const glow = useGlowTour();
  const workflow = glow
    .create("custom")
    .step({ id: "welcome", target: "#welcome", title: "Welcome", content: details })
    .build();
</script>

{#snippet details()}
  <p>Content with <strong>markup</strong>.</p>
{/snippet}

<button id="welcome" type="button" onclick={() => glow.start(workflow)}>Start</button>
<p>Tour is {glow.status}</p>
<GlowTourRoot tour={glow.tour}>
  <GlowTourOverlay />
  <GlowTourPopover>
    <GlowTourHeader />
    <GlowTourContent />
    <GlowTourFooter>
      <GlowTourAdvanceTrigger>Go on</GlowTourAdvanceTrigger>
    </GlowTourFooter>
  </GlowTourPopover>
</GlowTourRoot>
```

`GlowTourRoot` and named primitives (`GlowTourOverlay`, `GlowTourPointer`, `GlowTourPopover`, `GlowTourHeader`, `GlowTourContent`, `GlowTourFooter`, and triggers) provide composition. `useGlowTour()` runs a tour from a component and returns its state as reactive getters; `useGlowTourContext()` reads that state inside `GlowTourRoot`. Read fields from the returned object (`glow.status`): destructuring one copies its current value. Static/dynamic targets, placement, interaction, scroll, callbacks, actions/events, cancellation, and cleanup follow Core.
