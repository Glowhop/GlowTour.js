# apps/ssr-svelte

A minimal SvelteKit app used to verify that `@glowhop/svelte-tour`'s packaged components are safe
to use in a real server-rendered + hydrated Svelte app.

## What it checks that the package tests cannot

`packages/svelte` publishes its `.svelte` files uncompiled. SvelteKit compiles them twice, once for
the server and once for the browser, and resolves the package through its `svelte` export condition.
This app is the end-to-end check that both builds agree on the markup.

It renders a heading, a trigger button and `<GlowTourDefault>`, with a tour created by
`useGlowTour()` in the page component, so each request gets its own instance.

## Running the verification test locally

The app consumes the workspace packages through their `dist/` output, so build them first. From the
monorepo root:

```bash
bun install
bun run build
bun run --cwd apps/ssr-svelte playwright install chromium   # one-time browser download
bun run --cwd apps/ssr-svelte test
```

The Playwright config's `webServer` builds the app in production mode (`vite build`) and serves it
(`vite preview`), so this exercises the production SSR + hydration path, not the dev server.

The test suite (`tests/ssr-hydration.pw.ts`) checks:

1. The raw HTML response contains the target, the trigger, the tour markup and the state read from
   `useGlowTour()`.
2. The page hydrates without any console error, console warning or uncaught page error. Svelte
   reports a hydration mismatch as a warning.
3. The tour works after hydration: the trigger opens the popover, "Advance" moves to a step whose
   content is a snippet, and the state shown outside the tour root follows.
