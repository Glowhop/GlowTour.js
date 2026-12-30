<script lang="ts">
import AdvanceTrigger from "./AdvanceTrigger.svelte";
import CancelTrigger from "./CancelTrigger.svelte";
import Content from "./Content.svelte";
import Footer from "./Footer.svelte";
import Header from "./Header.svelte";
import Overlay from "./Overlay.svelte";
import Pointer from "./Pointer.svelte";
import Popover from "./Popover.svelte";
import PreviousTrigger from "./PreviousTrigger.svelte";
import Root from "./Root.svelte";
import type { GlowTourDefaultProps } from "./types.js";

let { idPrefix, tour }: GlowTourDefaultProps = $props();
</script>

<Root {idPrefix} {tour}>
  <Overlay />
  <Pointer />
  <Popover>
    <Header />
    <Content />
    <Footer>
      <CancelTrigger />
      <PreviousTrigger />
      <AdvanceTrigger />
    </Footer>
  </Popover>
</Root>
