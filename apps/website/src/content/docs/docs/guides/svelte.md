---

title: How to build a product tour in Svelte
description: "Build a product tour or onboarding tour in Svelte 5 and SvelteKit with @glowhop/svelte-tour: setup, steps, reactive state, snippet content and theming."
---

This guide shows how to build a product tour or onboarding tour in Svelte 5 with `@glowhop/svelte-tour`, the GlowTour.js Svelte adapter. It provides components and reactive tour state. Step content is text or a Svelte snippet.

`@glowhop/svelte-tour` is published with the upcoming 1.6.

## Setup

Install the adapter and the default theme. The theme is imported once, as shown in the example below.

```bash
npm i @glowhop/svelte-tour @glowhop/styles-tour
```

## Run a tour from a component

`useGlowTour()` creates a tour for the component and returns an object with everything needed to drive it: the `tour` to render, its methods (`create`, `start`, `advance`, `previous`, `goTo`, `cancel`), and one reactive getter per state field.

```svelte
<script lang="ts">
  import "@glowhop/styles-tour/default.css";
  import { GlowTourDefault, useGlowTour } from "@glowhop/svelte-tour";

  const glow = useGlowTour();

  const workflow = glow
    .create("product-tour")
    .step({
      id: "features",
      target: '[data-tour="features"]',
      title: "Explore features",
      content: "Learn about all the capabilities.",
    })
    .step({
      id: "pricing",
      target: '[data-tour="pricing"]',
      title: "Check pricing",
      content: "See plans that fit your needs.",
    })
    .build();
</script>

<main>
  <section data-tour="features">
    <h2>Features</h2>
    <p>We offer guided tours, SSR support, and full keyboard navigation.</p>
  </section>
  <section data-tour="pricing">
    <h2>Pricing</h2>
    <p>Open source and free.</p>
  </section>
  {#if glow.status === "active"}
    <p>
      Step {glow.currentStepIndex + 1} of {glow.totalSteps}
      <button onclick={() => glow.cancel()}>Stop</button>
    </p>
  {:else}
    <button onclick={() => glow.start(workflow)}>Start tour</button>
  {/if}
</main>
<GlowTourDefault tour={glow.tour} />
```

The tour is disposed when the component is destroyed.

Read state from the returned object, as in `glow.status`. Destructuring a state field copies its current value, so it stops updating:

```ts
const { status } = useGlowTour(); // status stays "idle"
```

`tour` and the methods never change, so they can be destructured.

To drive the same tour from several components, see [Share one tour between components](#share-one-tour-between-components).

## Use a snippet as content

`title` and `content` accept text or a snippet without parameters. Declare the snippet at the top level of the markup so the script can use it:

```svelte
<script lang="ts">
  import { GlowTourDefault, useGlowTour } from "@glowhop/svelte-tour";

  const { tour, create, start } = useGlowTour();
  const workflow = create("shortcuts")
    .step({ id: "search", target: "#search", title: "Search", content: searchHelp })
    .build();
</script>

{#snippet searchHelp()}
  <p>Press <kbd>/</kbd> to search from <strong>any page</strong>.</p>
{/snippet}

<input id="search" type="search" />
<button onclick={() => start(workflow)}>Show me</button>
<GlowTourDefault {tour} />
```

State read inside the snippet stays reactive. To show a component, render it inside a snippet: a component passed directly as `content` is rejected by the types.

## Step targets

A step's `target` is the element the tour highlights. It accepts three forms:

| Form          | Example                                 | Use it for                                                   |
| ------------- | --------------------------------------- | ------------------------------------------------------------ |
| CSS selector  | `'[data-tour="pricing"]'`, `"#pricing"` | Markup you render yourself                                   |
| Function      | `() => element`                         | An element bound with `bind:this`, or one that appears later |
| `HTMLElement` | `document.body`                         | An element that already exists when the workflow is built    |

Selectors and functions are resolved each time the step is entered, not when the workflow is built.

### Mark elements with `data-tour`

Ids break as soon as a component renders twice, and classes change with styling. A dedicated attribute states the intent and survives both:

```html
<section data-tour="pricing">
  <h2>Pricing</h2>
</section>
```

```ts
.step({ id: "pricing", target: '[data-tour="pricing"]', title: "Pricing", content: "Pick a plan." })
```

A selector matches the first element in the document, wherever it is rendered, so it keeps working when a component moves elements elsewhere in the page. When a component renders several times, target the one you mean through `bind:this`.

### Target a bound element through a function

Wrap an element bound with `bind:this` in a function. The function runs when the step is entered, after the component has mounted, so it reads the rendered element:

```svelte
<script lang="ts">
  import { GlowTourDefault, useGlowTour } from "@glowhop/svelte-tour";

  let payButton = $state<HTMLButtonElement>();
  const { tour, create, start } = useGlowTour();

  const workflow = create("checkout")
    .step({
      id: "pay",
      target: () => payButton ?? null,
      title: "Pay",
      content: "Confirm your order here.",
    })
    .build();
</script>

<button bind:this={payButton}>Pay</button>
<button onclick={() => start(workflow)}>Show me</button>
<GlowTourDefault {tour} />
```

Do not read the variable while building the workflow (`target: payButton`): the element is not rendered yet, so the step would get nothing.

### Wait for an element that appears later

The function can return a promise, for content that loads or opens after the tour has started. It receives a `signal` that aborts when the tour is cancelled or disposed, so a pending wait can stop:

```ts
.step({
  id: "results",
  target: async ({ signal }) => {
    await loadResults({ signal }); // your own async work
    return document.querySelector<HTMLElement>('[data-tour="results"]');
  },
  title: "Results",
  content: "Your matches appear here.",
})
```

### When no element is found

A selector that matches nothing, a function that returns `null`, or an element that is no longer in the page makes the step follow `behavior.missingTarget`. By default the tour fails with an error. Use `"wait"` to resolve the target again every 16 ms until a timeout (a function target is called each time, so keep it cheap), `"skip"` to move past the step, or `"detached"` to show the popover centered on the screen. See [Handling errors](/docs/guides/handling-errors/#missing-target-strategies).

The target must be an HTML element of the page: an SVG element makes the tour fail with a `TypeError`. To highlight an SVG graphic, target its HTML container.

## Customize progressively

`GlowTourDefault` is the shortest path to a complete tour. Keep it while you only need visual changes, then move to composition when you need to change the popover structure.

### Style `GlowTourDefault` with CSS

The default component reads the theme's CSS custom properties, so colors, spacing, and shape can change without replacing any components:

```css
:where([data-glow-tour-root]) {
  --glow-tour-color-accent: #7c3aed;
  --glow-tour-color-surface: #faf5ff;
  --glow-tour-radius: 16px;
}
```

Keep rendering `<GlowTourDefault {tour} />`. See the [theming guide](/docs/guides/theming/) for all available tokens.

### Compose the default layout

When you need to add, remove, or rearrange content, expand `GlowTourDefault` into the primitives it assembles for you:

```svelte
<script lang="ts">
  import {
    GlowTourAdvanceTrigger,
    GlowTourCancelTrigger,
    GlowTourContent,
    GlowTourFooter,
    GlowTourHeader,
    GlowTourOverlay,
    GlowTourPointer,
    GlowTourPopover,
    GlowTourPreviousTrigger,
    GlowTourRoot,
    useGlowTour,
  } from "@glowhop/svelte-tour";

  const glow = useGlowTour();
</script>

<GlowTourRoot tour={glow.tour}>
  <GlowTourOverlay />
  <GlowTourPointer />
  <GlowTourPopover>
    <GlowTourHeader />
    <GlowTourContent />
    <GlowTourFooter>
      <GlowTourCancelTrigger />
      <GlowTourPreviousTrigger />
      <GlowTourAdvanceTrigger />
    </GlowTourFooter>
  </GlowTourPopover>
</GlowTourRoot>
```

The same layout can use the `GlowTour` object, which groups the composition components without their prefix:

```svelte
<script lang="ts">
  import { GlowTour, useGlowTour } from "@glowhop/svelte-tour";

  const glow = useGlowTour();
</script>

<GlowTour.Root tour={glow.tour}>
  <GlowTour.Overlay />
  <GlowTour.Pointer />
  <GlowTour.Popover>
    <GlowTour.Header />
    <GlowTour.Content />
    <GlowTour.Footer>
      <GlowTour.CancelTrigger />
      <GlowTour.PreviousTrigger />
      <GlowTour.AdvanceTrigger />
    </GlowTour.Footer>
  </GlowTour.Popover>
</GlowTour.Root>
```

The object brings every composition component into your bundle. Import components by name to keep only the ones you use.

### Add a custom step counter

`useGlowTour()` gives state to the component that starts the tour. Components rendered inside `GlowTourRoot` read the same state with `useGlowTourContext()`, without receiving the tour. Add this small component to the popover from the previous example:

```svelte
<!-- StepCounter.svelte -->
<script lang="ts">
  import { useGlowTourContext } from "@glowhop/svelte-tour";

  const context = useGlowTourContext();
</script>

{#if context.currentStepIndex >= 0 && context.totalSteps > 0}
  <p>Step {context.currentStepIndex + 1} of {context.totalSteps}</p>
{/if}
```

Then place it between the header and the content:

```svelte
<GlowTourPopover>
  <GlowTourHeader />
  <StepCounter />
  <GlowTourContent />
  <!-- Keep the same footer as above. -->
</GlowTourPopover>
```

To have assistive technologies announce the complete counter when it changes, you can add `aria-live="polite"` and `aria-atomic="true"` to the `<p>`. `GlowTourContent` is already a polite live region, so enable a second one only when the counter conveys useful distinct information, and test the result with a screen reader.

## Share one tour between components

When several components drive the same tour, for example a layout that renders it and pages that start it, create the tour once with `createGlowTour()` and pass it to `useGlowTour`:

```ts
// tour.ts
import { createGlowTour } from "@glowhop/svelte-tour";

export const tour = createGlowTour();
```

```svelte
<!-- HelpButton.svelte -->
<script lang="ts">
  import { useGlowTour } from "@glowhop/svelte-tour";
  import { tour } from "./tour";

  const glow = useGlowTour(tour);
</script>

<button disabled={glow.status === "active"}>Help</button>
```

`useGlowTour(tour)` reads a tour it is given and never disposes it. Outside components, drive the same instance directly with `tour.start(workflow)`, `tour.cancel()`, and `tour.state`.

A module-level tour is for apps that only render in the browser. With SvelteKit, create it in a layout and share it through Svelte's context, so that server requests do not share an instance.

## Svelte 5.16+

GlowTour.js requires Svelte 5.16 or later. Svelte 4 is not supported.

## SSR

`GlowTourDefault` supports server-side rendering. The component renders as an inert container on the server and hydrates correctly on the client. With SvelteKit, see [With SvelteKit](/docs/guides/ssr/#with-sveltekit) in the SSR guide.
