<script lang="ts">
import { GlowTour, useGlowTour } from "@glowhop/svelte-tour";
import StepCounter from "./StepCounter.svelte";

let saveButton: HTMLButtonElement;
const glow = useGlowTour();

const workflow = glow
  .create("svelte-use-glow-tour")
  .step({
    id: "profile",
    target: '[data-tour="profile"]',
    title: "Your profile",
    content: "This step targets a data-tour attribute.",
  })
  .step({
    id: "save",
    target: () => saveButton,
    title: "Save",
    content: saveContent,
  })
  .step({
    id: "help",
    target: '[data-tour="help"]',
    title: "Help",
    content: "The status bar above updates from useGlowTour, outside the tour root.",
  })
  .build();
</script>

{#snippet saveContent()}
  This step targets a <code>bind:this</code> element through a function.
{/snippet}

<main class="tutorial">
  <h1>Svelte · useGlowTour</h1>
  <p class="tutorial-lead">State fields are reactive getters.</p>
  <section class="tutorial-status" aria-label="Tour state">
    <output data-testid="tour-status">
      {glow.status}{glow.status === "active"
        ? ` · step ${glow.currentStepIndex + 1} / ${glow.totalSteps}`
        : ""}
    </output>
    <div class="tutorial-actions">
      <button type="button" onclick={() => glow.start(workflow)}>Start tutorial</button>
      <button type="button" disabled={!glow.canCancel} onclick={() => glow.cancel()}>Cancel</button>
    </div>
  </section>
  <div class="tutorial-cards">
    <article class="tutorial-card" data-tour="profile">
      <h2>Profile</h2>
      <p>Name, avatar, and preferences.</p>
      <small>target: '[data-tour="profile"]'</small>
    </article>
    <article class="tutorial-card">
      <h2>Settings</h2>
      <button bind:this={saveButton} type="button">Save changes</button>
      <small>target: () =&gt; saveButton</small>
    </article>
    <article class="tutorial-card" data-tour="help">
      <h2>Help</h2>
      <p>Guides and support.</p>
      <small>target: '[data-tour="help"]'</small>
    </article>
  </div>
  <GlowTour.Root tour={glow.tour}>
    <GlowTour.Overlay />
    <GlowTour.Pointer />
    <GlowTour.Popover>
      <StepCounter />
      <GlowTour.Header />
      <GlowTour.Content />
      <GlowTour.Footer>
        <GlowTour.PreviousTrigger />
        <GlowTour.AdvanceTrigger />
        <GlowTour.CancelTrigger />
      </GlowTour.Footer>
    </GlowTour.Popover>
  </GlowTour.Root>
</main>
