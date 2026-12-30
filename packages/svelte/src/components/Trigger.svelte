<script lang="ts">
import { useTourScope } from "../scope.svelte.js";
import type { ButtonProps } from "./types.js";

type Props = ButtonProps & {
  capabilityDisabled: boolean;
  label: string;
  marker: "cancel" | "advance" | "previous";
};

let {
  "aria-label": ariaLabel,
  capabilityDisabled,
  children,
  class: className,
  disabled: consumerDisabled,
  label,
  marker,
  ...rest
}: Props = $props();
const scope = useTourScope();
const disabled = $derived(capabilityDisabled || consumerDisabled === true);
</script>

<button
  {...rest}
  aria-controls={scope.ids?.popover}
  aria-disabled={disabled}
  aria-label={ariaLabel || label}
  class={[className, scope.step?.classNames?.[marker]]}
  data-glow-tour-advance-trigger={marker === "advance" ? "" : undefined}
  data-glow-tour-cancel-trigger={marker === "cancel" ? "" : undefined}
  data-glow-tour-consumer-disabled={consumerDisabled === true ? "true" : undefined}
  data-glow-tour-previous-trigger={marker === "previous" ? "" : undefined}
  {disabled}
  type="button"
>{#if children}{@render children()}{:else}{label}{/if}</button>
