# Svelte Example

Minimal Svelte 5 example showing how to use GlowTour.js with the Svelte adapter.

## Quick Start

The example is part of the monorepo workspace and uses the local packages, so build them first. From the monorepo root:

```bash
bun install
bun run build
bun run --cwd examples/svelte dev
```

Open `http://localhost:5173` in your browser.

## What This Example Shows

- Using `createGlowTour()` to initialize a tour instance
- Building a workflow with `.create()` and `.step()`
- Rendering the `GlowTourDefault` component
- Triggering the tour with `tour.start(workflow)`

## API Used

- `createGlowTour()` from `@glowhop/svelte-tour`
- `GlowTourDefault` component
- Tour workflow builder
- Svelte 5 components and event attributes
