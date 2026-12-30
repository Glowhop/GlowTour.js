---

title: Svelte API reference
description: "API reference for @glowhop/svelte-tour: useGlowTour, GlowTourDefault and the composable components for building Svelte 5 product tours."
---

The Svelte adapter (`@glowhop/svelte-tour`) exports components and functions for Svelte 5.

## State functions

### `useGlowTour(source?)`

Runs a tour from a component. This is the main entry point: it returns the tour to render, its methods, and one reactive getter per state field. Call it while the component initializes.

**Signature**:

```typescript
function useGlowTour(source?: GlowTourOptions | Tour): UseGlowTourResult;

type UseGlowTourResult = Pick<
  Tour,
  "advance" | "cancel" | "create" | "goTo" | "hidePopover" | "previous" | "showPopover" | "start"
> & {
  readonly tour: Tour;
} & Readonly<TourState>;
```

**Parameters**:

- `source` - Options for a new tour, or an existing tour created with `createGlowTour()` to share it.

With options, the tour is disposed when the component is destroyed. With a tour, the function only reads it and never disposes it.

**Usage**:

```svelte
<script lang="ts">
  import { GlowTourDefault, useGlowTour } from "@glowhop/svelte-tour";

  const glow = useGlowTour();
  const workflow = glow
    .create("welcome")
    .step({ id: "search", target: '[data-tour="search"]', content: "Find anything here." })
    .build();
</script>

<button disabled={glow.status === "active"} onclick={() => glow.start(workflow)}>Start tour</button>
<GlowTourDefault tour={glow.tour} />
```

Read state from the returned object (`glow.status`): destructuring a state field copies its current value. `tour` and the methods can be destructured.

See the guide to [choose step targets](/docs/guides/svelte/#step-targets) and [share one tour between components](/docs/guides/svelte/#share-one-tour-between-components).

### `useGlowTourContext()`

Reads the state of the tour rendered by the enclosing `GlowTourRoot`, to build tour UI inside the root. To run a tour or read its state elsewhere, use `useGlowTour`.

Must be called while a component rendered inside `<GlowTourRoot tour={...}>` initializes. Read fields from the returned object to keep them reactive.

**Signature**:

```typescript
function useGlowTourContext(): Readonly<TourState>;
```

**Returns**:

```typescript
{
  name: string;
  totalSteps: number;
  currentStepIndex: number;
  currentStep: TourCurrentStep<SvelteTourContent> | null;
  direction: "advance" | "previous";
  canAdvance: boolean;
  canPrevious: boolean;
  canCancel: boolean;
  isFirstStep: boolean;
  isLastStep: boolean;
  status: "idle" |
    "starting" |
    "transitioning" |
    "active" |
    "finished" |
    "cancelled" |
    "error" |
    "disposed";
  error: Error | null;
}
```

**Usage**:

```svelte
<script lang="ts">
  import { useGlowTourContext } from "@glowhop/svelte-tour";

  const context = useGlowTourContext();
</script>

<p>Step {context.currentStepIndex + 1} of {context.totalSteps}</p>
```

## Functions

### `createGlowTour(options?)`

Creates a tour instance to share between components, passed to `useGlowTour(tour)`, or to drive outside components. Inherited from Core.

**Signature**:

```typescript
function createGlowTour(options?: GlowTourOptions): Tour;
```

## Components

### `GlowTourDefault`

Complete tour: overlay, pointer, popover, header, content, and the three navigation controls.

**Props**:

```typescript
interface GlowTourDefaultProps {
  tour: Tour;
  idPrefix?: string; // Prefix for internal element IDs
}
```

**Usage**:

```svelte
<GlowTourDefault {tour} />
```

### Composition components

Primitives for custom layouts:

- `GlowTourRoot` - Root container
- `GlowTourOverlay` - Backdrop overlay
- `GlowTourPointer` - Decorative pointer indicator (not the popover arrow)
- `GlowTourPopover` - Dialog container
- `GlowTourHeader` - Title area
- `GlowTourContent` - Description area
- `GlowTourFooter` - Navigation button container
- `GlowTourAdvanceTrigger` - Next step button
- `GlowTourPreviousTrigger` - Previous step button
- `GlowTourCancelTrigger` - Cancel button, labelled "Skip" by default

The same components are grouped under the `GlowTour` object without their prefix (`Root`, `Overlay`, `Pointer`, `Popover`, `Header`, `Content`, `Footer`, `AdvanceTrigger`, `PreviousTrigger`, `CancelTrigger`), for compound markup:

```svelte
<script lang="ts">
  import { GlowTour, useGlowTour } from "@glowhop/svelte-tour";

  const { tour } = useGlowTour();
</script>

<GlowTour.Root {tour}>
  <GlowTour.Popover>
    <GlowTour.Content />
  </GlowTour.Popover>
</GlowTour.Root>
```

`GlowTourDefault` is not part of the `GlowTour` object. The named exports stay the tree-shakeable choice: using `GlowTour` includes every composition component in your bundle.

### Component props

Every composition component must be rendered inside `GlowTourRoot`, which is the only one that receives the tour. Each component also accepts the standard attributes of the element it renders (`class`, `style`, `data-*`, event handlers, …), except the attributes it manages itself, such as `id`, `role`, and its ARIA relationships.

| Component                 | Renders     | Props                                                                                                                                 |
| ------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `GlowTourRoot`            | `<div>`     | `tour: Tour` (required), `idPrefix?: string`, `children?: Snippet`                                                                    |
| `GlowTourOverlay`         | `<svg>`     | `children?: Snippet` (extra SVG content), SVG attributes                                                                              |
| `GlowTourPointer`         | `<div>`     | `directionContent?: PointerDirectionContent`                                                                                          |
| `GlowTourPopover`         | `<section>` | `children?: Snippet`                                                                                                                  |
| `GlowTourHeader`          | `<header>`  | No children: renders the step `title`, and nothing when the step has no title                                                         |
| `GlowTourContent`         | `<div>`     | No children: renders the step `content` in a polite live region                                                                       |
| `GlowTourFooter`          | `<footer>`  | `children?: Snippet`                                                                                                                  |
| `GlowTourPreviousTrigger` | `<button>`  | `previousLabel?: string` (default `"Previous step"`), trigger props                                                                   |
| `GlowTourAdvanceTrigger`  | `<button>`  | `advanceLabel?: string` (default `"Advance step"`), `finishLabel?: string` (default `"Finish tour"`, on the last step), trigger props |
| `GlowTourCancelTrigger`   | `<button>`  | `cancelLabel?: string` (default `"Skip"`), trigger props                                                                              |

`idPrefix` sets the prefix of the ids the root generates for ARIA relationships. Set it when a page renders several tours.

**Trigger props**: every button attribute except `type`, plus `children`. The label is used as the button text and as its default `aria-label`. `children` replaces the text inside the button, which keeps its accessible name:

```svelte
<GlowTourAdvanceTrigger advanceLabel="Next" finishLabel="Done">
  <span class="icon-arrow" aria-hidden="true"></span> Next
</GlowTourAdvanceTrigger>
```

`disabled` adds to the tour's own state: a trigger is also disabled when its navigation is not available, or when the step sets its control to `"disabled"`. To hide a trigger, see [Hiding a control's button](/docs/reference/builder/#hiding-a-controls-button).

### `GlowTourPointer`

Customizes the directional content (emoji or custom content) of the pointer indicator.

```typescript
interface PointerDirectionContent {
  top?: SvelteTourContent;
  bottom?: SvelteTourContent;
  left?: SvelteTourContent;
  right?: SvelteTourContent;
}
```

**Default glyphs** (for each direction `directionContent` does not set):

- `top`: `👆`
- `bottom`: `👇`
- `left`: `👈`
- `right`: `👉`

**Usage** (with custom content):

```svelte
<GlowTourPointer directionContent={{ top: "⬆️", bottom: "⬇️", left: "⬅️", right: "➡️" }} />
```

**Usage** (with a snippet):

```svelte
{#snippet arrow()}
  <span class="custom-pointer">↓</span>
{/snippet}

<GlowTourPointer directionContent={{ bottom: arrow }} />
```

## Types

- `Tour` - Tour controller
- `UseGlowTourResult` - Value returned by `useGlowTour`
- `TourState` - Tour state
- `WorkflowDefinition` - Immutable workflow
- `StepPropsStore` - Step state store
- `SvelteTourContent` - Svelte content type: text, a number, or a snippet without parameters
- `PointerDirectionContent` - Content configuration for `GlowTourPointer` component directions
- `GlowTourDefaultProps` - Props of `GlowTourDefault`
- `GlowTourOptions` - Options for `createGlowTour`
- `StartOptions` - Options for `tour.create`
