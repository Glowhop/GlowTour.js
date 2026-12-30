import { createGlowTour, type SvelteTourContent } from "@glowhop/svelte-tour";
import "@glowhop/styles-tour/default.css";
import { createRawSnippet, mount, unmount } from "svelte";
import { type LabContentFactory, mountLab } from "../lab";
import PlaygroundTour from "./PlaygroundTour.svelte";
import "../lab/lab.css";
import "../src/styles.css";
import "../src/theme";

const root = document.querySelector<HTMLElement>("#svelte-root");
if (!root) throw new Error("Missing #svelte-root");

/** Snippet content built outside a component, where the `{#snippet}` syntax is not available. */
const element = (tag: string, ...children: (Node | string)[]) =>
  createRawSnippet(() => ({
    render: () => {
      const node = document.createElement(tag);
      node.append(...children);
      return node.outerHTML;
    },
  }));

const tour = createGlowTour();
const content: LabContentFactory<SvelteTourContent> = {
  paragraph: (text) => element("p", text),
  title: (method) => {
    const code = document.createElement("code");
    code.textContent = method;
    return element("span", "API Builder ", code);
  },
};
const lab = mountLab({ content, framework: "Svelte", root, tour });

const app = mount(PlaygroundTour, { props: { tour }, target: lab.rendererRoot });
lab.addCleanup(() => void unmount(app));
