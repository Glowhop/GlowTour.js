---

title: "Server-side rendering: Next.js, Nuxt, SolidStart, SvelteKit, Angular"
description: Use GlowTour.js product tours with server-side rendering in Next.js, Nuxt, SolidStart, SvelteKit and Angular SSR, and import the vanilla adapter safely on the server.
---

The GlowTour.js adapters have varying levels of SSR support. React, Vue, Solid, Svelte, and Angular have verified coverage with real-world SSR apps. Vanilla custom elements only upgrade in the browser, but the package imports safely without DOM globals.

## React SSR

React's adapter fully supports server-side rendering.

### Server rendering

The `GlowTourDefault` component renders as an inert container via `react-dom/server`:

```typescript
import { renderToString } from "react-dom/server";
import { GlowTourDefault, createGlowTour } from "@glowhop/react-tour";

const tour = createGlowTour();

const html = renderToString(
  <>
    <YourApp />
    <GlowTourDefault tour={tour} />
  </>
);

// html contains the tour's inert markup
```

### Hydration

On the client, `hydrateRoot` hydrates the server-rendered markup:

```typescript
import { hydrateRoot } from "react-dom/client";
import { GlowTourDefault, createGlowTour } from "@glowhop/react-tour";

const tour = createGlowTour();

hydrateRoot(
  document.getElementById("root")!,
  <>
    <YourApp />
    <GlowTourDefault tour={tour} />
  </>
);

// Tour is now interactive
```

**Real-world verified**: Apps using Next.js (tested in production builds with Playwright) work end-to-end with zero hydration errors.

### With Next.js (App Router)

Import the theme once in the root layout:

```tsx title="app/layout.tsx"
import type { ReactNode } from "react";
import "@glowhop/styles-tour/default.css";

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
```

The tour reacts to clicks, so it lives in a client component. Client components are still rendered on the server first, then hydrated:

```tsx title="app/onboarding.tsx"
"use client";

import { GlowTourDefault, useGlowTour } from "@glowhop/react-tour";
import { useState } from "react";

export function Onboarding() {
  // useGlowTour creates the tour once per mounted component, never once per render.
  const { tour, create, start } = useGlowTour();
  const [workflow] = useState(() =>
    create("welcome")
      .step({ id: "search", target: "#search", title: "Search", content: "Find anything here." })
      .build(),
  );

  return (
    <>
      <button type="button" onClick={() => void start(workflow)}>
        Start tour
      </button>
      <GlowTourDefault tour={tour} />
    </>
  );
}
```

The page itself can stay a server component:

```tsx title="app/page.tsx"
import { Onboarding } from "./onboarding";

export default function Page() {
  return (
    <main>
      <input id="search" type="search" placeholder="Search" />
      <Onboarding />
    </main>
  );
}
```

## Vue SSR

Vue's adapter fully supports server-side rendering.

### Server rendering

```typescript
import { renderToString } from "@vue/server-renderer";
import { createSSRApp, h } from "vue";
import { GlowTourDefault, createGlowTour } from "@glowhop/vue-tour";

const tour = createGlowTour();

const html = await renderToString(
  createSSRApp({
    render: () => [h(YourApp), h(GlowTourDefault, { tour })],
  }),
);
```

### Hydration

On the client, mount the same tree with `createSSRApp` to hydrate it:

```typescript
import { createSSRApp, h } from "vue";
import { GlowTourDefault, createGlowTour } from "@glowhop/vue-tour";

const tour = createGlowTour();

createSSRApp({
  render: () => [h(YourApp), h(GlowTourDefault, { tour })],
}).mount("#app");

// Tour is now interactive with no hydration warnings
```

**Real-world verified**: Nuxt production builds (tested with Playwright) work end-to-end with zero hydration mismatches.

### With Nuxt

The Nuxt app in this repository (`apps/ssr-vue`) follows this setup and is tested end to end.

Import the theme and auto-import the composables in `nuxt.config.ts`. `useGlowTourContext` is left out on purpose: it is only needed inside a custom `GlowTourRoot`.

```ts title="nuxt.config.ts"
export default defineNuxtConfig({
  css: ["@glowhop/styles-tour/default.css"],
  imports: {
    presets: [{ from: "@glowhop/vue-tour", imports: ["createGlowTour", "useGlowTour"] }],
  },
});
```

To share one tour between pages and layouts, provide it from a plugin. Nuxt runs plugins once per request on the server and once in the browser, so each visitor gets their own tour:

```ts title="plugins/glow-tour.ts"
export default defineNuxtPlugin(() => ({
  provide: { glowTour: createGlowTour() },
}));
```

Render the tour once, in `app.vue` or a layout. `GlowTourDefault` renders an inert container on the server and hydrates without warnings:

```vue title="app.vue"
<script setup lang="ts">
import { GlowTourDefault } from "@glowhop/vue-tour";

const { $glowTour } = useNuxtApp();
</script>

<template>
  <NuxtPage />
  <GlowTourDefault :tour="$glowTour" />
</template>
```

Any page reads and drives the shared tour with `useGlowTour($glowTour)`, which never disposes a tour it is given:

```vue title="pages/index.vue"
<script setup lang="ts">
const { $glowTour } = useNuxtApp();
const { create, start, status } = useGlowTour($glowTour);

const workflow = create("welcome")
  .step({ id: "search", target: '[data-tour="search"]', title: "Search", content: "Find anything here." })
  .build();

onMounted(() => {
  if (!localStorage.getItem("welcome-tour-seen")) void start(workflow);
});
</script>

<template>
  <input data-tour="search" type="search" placeholder="Search" />
  <button type="button" :disabled="status === 'active'" @click="start(workflow)">Start tour</button>
</template>
```

A tour runs only in the browser: it measures and highlights elements of the page. Start it from `onMounted` or from an event handler, never from the top level of `setup`, a plugin, or `useAsyncData`, which also run on the server.

`status` is `idle` on the server and in the browser, so a template that displays it hydrates without `<ClientOnly>`, even when `onMounted` starts the tour right away. Keep `<ClientOnly>` for components that read `window` or `localStorage` while rendering.

## Solid SSR

Solid's adapter fully supports server-side rendering.

### Server rendering

```typescript
import { renderToString } from "solid-js/web";
import { GlowTourDefault, createGlowTour } from "@glowhop/solid-tour";

const tour = createGlowTour();

const html = await renderToString(() => (
  <>
    <YourApp />
    <GlowTourDefault tour={tour} />
  </>
));
```

### Hydration

On the client, use `hydrate`:

```typescript
import { hydrate } from "solid-js/web";
import { GlowTourDefault, createGlowTour } from "@glowhop/solid-tour";

const tour = createGlowTour();

hydrate(
  () => (
    <>
      <YourApp />
      <GlowTourDefault tour={tour} />
    </>
  ),
  document.getElementById("app")!
);

// Tour is now interactive
```

**Real-world verified**: SolidStart production builds (tested with Playwright) work end-to-end with zero hydration errors.

### With SolidStart

Import the theme once in the app root:

```tsx title="src/app.tsx"
import { Router } from "@solidjs/router";
import { FileRoutes } from "@solidjs/start/router";
import { Suspense } from "solid-js";
import "@glowhop/styles-tour/default.css";

export default function App() {
  return (
    <Router root={(props) => <Suspense>{props.children}</Suspense>}>
      <FileRoutes />
    </Router>
  );
}
```

Then render `GlowTourDefault` in any route. Solid components run once, so creating the tour inside the component gives each request its own instance on the server:

```tsx title="src/routes/index.tsx"
import { createGlowTour, GlowTourDefault } from "@glowhop/solid-tour";

export default function Home() {
  const tour = createGlowTour();
  const workflow = tour
    .create("welcome")
    .step({ id: "search", target: "#search", title: "Search", content: "Find anything here." })
    .build();

  return (
    <main>
      <input id="search" type="search" placeholder="Search" />
      <button type="button" onClick={() => void tour.start(workflow)}>
        Start tour
      </button>
      <GlowTourDefault tour={tour} />
    </main>
  );
}
```

### Hydration key constraint

A package-level test deliberately invokes components as plain functions on both server and client, which is sensitive to Solid's hydration key numbering. This is an artificial test scenario, not a real-world risk: `GlowTourDefault` (which invokes children consistently via `createComponent()`) combined with normal SolidStart usage (where your JSX compiler invokes components consistently on both sides) hydrates without issues.

## Svelte SSR

Svelte's adapter fully supports server-side rendering: `render` from `svelte/server` outputs the tour's inert markup, and `hydrate` reuses it in the browser.

### With SvelteKit

SvelteKit needs no configuration for GlowTour.js. Import the theme once in the root layout:

```svelte title="src/routes/+layout.svelte"
<script lang="ts">
  import "@glowhop/styles-tour/default.css";
  import type { Snippet } from "svelte";

  let { children }: { children: Snippet } = $props();
</script>

{@render children()}
```

Then render `GlowTourDefault` in any page. A component's script runs once per request on the server, so creating the tour there gives each request its own instance:

```svelte title="src/routes/+page.svelte"
<script lang="ts">
  import { GlowTourDefault, useGlowTour } from "@glowhop/svelte-tour";

  const glow = useGlowTour();
  const workflow = glow
    .create("welcome")
    .step({ id: "search", target: "#search", title: "Search", content: "Find anything here." })
    .build();
</script>

<input id="search" type="search" placeholder="Search" />
<button type="button" disabled={glow.status === "active"} onclick={() => glow.start(workflow)}>
  Start tour
</button>
<GlowTourDefault tour={glow.tour} />
```

Do not export a shared tour from a `.ts` module that also runs on the server: every request would use the same instance. To share one between components, create it in a layout and pass it down with Svelte's context.

A tour runs only in the browser. Start it from `onMount` or from an event handler, never from the top level of the script or from a `load` function.

**Real-world verified**: SvelteKit production builds (tested with Playwright) render the tour markup on the server and hydrate with no console errors.

## Angular SSR

Angular's adapter works with the official Angular SSR stack (`@angular/ssr`) and non-destructive hydration.

### Setup

Start from an SSR app: `ng new --ssr` creates one, and `ng add @angular/ssr` adds the server files to an existing app. Make sure client hydration is enabled in your application config:

```typescript title="src/app/app.config.ts"
import type { ApplicationConfig } from "@angular/core";
import { provideClientHydration } from "@angular/platform-browser";

export const appConfig: ApplicationConfig = {
  providers: [provideClientHydration()],
};
```

Add the theme to the build styles in `angular.json`:

```json title="angular.json (projects.<app>.architect.build.options)"
{
  "styles": ["@glowhop/styles-tour/default.css"]
}
```

### Example component

The tour components need nothing SSR-specific:

```typescript title="src/app/app.component.ts"
import { Component } from "@angular/core";
import { createGlowTour, GlowTourDefault } from "@glowhop/angular-tour";

@Component({
  selector: "app-root",
  standalone: true,
  imports: [GlowTourDefault],
  template: `
    <input id="search" type="search" placeholder="Search" />
    <button type="button" (click)="start()">Start tour</button>
    <glow-tour-default [tour]="tour" />
  `,
})
export class AppComponent {
  readonly tour = createGlowTour();
  readonly workflow = this.tour
    .create("welcome")
    .step({ id: "search", target: "#search", title: "Search", content: "Find anything here." })
    .build();

  start(): void {
    void this.tour.start(this.workflow);
  }
}
```

`GlowTourDefault` renders its inert markup on the server, and the client reuses that DOM instead of re-rendering it.

**Real-world verified**: Angular 18 production builds (`ng build` served through `CommonEngine`, tested with Playwright) render the tour markup on the server and hydrate with no NG05xx hydration errors.

## Vanilla SSR

Custom elements don't render on the server; they only upgrade once connected to a live DOM.

**Hydration status**: Not applicable in the string-render sense. The package is DOM-free to import; element registration and mounting happen only in the browser. If you're pre-rendering static HTML and appending the custom elements on the client, it works as expected.

## Summary table

| Framework | SSR            | Hydration      | Real-world verified    |
| --------- | -------------- | -------------- | ---------------------- |
| React     | Yes            | Yes            | Next.js production     |
| Vue       | Yes            | Yes            | Nuxt production        |
| Solid     | Yes            | Yes            | SolidStart production  |
| Svelte    | Yes            | Yes            | SvelteKit production   |
| Angular   | Yes            | Yes            | Angular SSR production |
| Vanilla   | Not applicable | Not applicable | N/A                    |

## Verifying your setup

When you deploy an SSR app with GlowTour.js:

1. Build and start your production server
2. Fetch the HTML and verify the tour markup is present (no errors in the build)
3. Load the page in a browser and verify no console errors appear
4. Interact with the tour and confirm it works correctly

If you find an issue, file it with your framework version and a minimal reproduction.
