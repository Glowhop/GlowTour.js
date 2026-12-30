<script lang="ts" generics="Props extends Record<string, any>">
import type { Component } from "svelte";

// Renders a component with props that a test can change afterwards.
let { component: Rendered, props: initial }: { component: Component<Props>; props: Props } =
  $props();
// svelte-ignore state_referenced_locally
let current = $state.raw(initial);

export function update(patch: Partial<Props>) {
  current = { ...current, ...patch };
}
</script>

<Rendered {...current} />
