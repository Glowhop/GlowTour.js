<script lang="ts">
import { useGlowTourContext } from "../src/index.js";

const context = useGlowTourContext();
</script>

<output>{context.status}:{context.currentStepIndex}</output>
