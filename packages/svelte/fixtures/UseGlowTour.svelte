<script lang="ts">
import type { GlowTourOptions } from "@glowhop/core-tour";
import { GlowTourDefault, type Tour, type UseGlowTourResult, useGlowTour } from "../src/index.js";

type Props = { onglow: (glow: UseGlowTourResult) => void; source?: GlowTourOptions | Tour };
let { onglow, source }: Props = $props();
// svelte-ignore state_referenced_locally
const glow = useGlowTour(source);
// svelte-ignore state_referenced_locally
onglow(glow);
</script>

<output>{glow.status}:{glow.currentStepIndex}</output>
<GlowTourDefault tour={glow.tour} />
