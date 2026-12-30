import { createGlowTour, GlowTourDefault } from "@glowhop/svelte-tour";
import { mount as mountComponent } from "svelte";
import { buildWorkflow, type MountFixture } from "../fixture";

export const mount: MountFixture = async (host) => {
  const tour = createGlowTour();
  const workflow = buildWorkflow(tour, (value) => value);
  mountComponent(GlowTourDefault, { props: { tour }, target: host });
  return () => tour.start(workflow);
};
