<script lang="ts">
import { onMount } from "svelte";
import { GlowTourDefault, type Tour, type WorkflowDefinition } from "../src/index.js";

type Props = { onrun: (run: Promise<void>) => void; tour: Tour; workflow: WorkflowDefinition };
let { onrun, tour, workflow }: Props = $props();

onMount(() => onrun(tour.start(workflow)));
</script>

<GlowTourDefault {tour} />
