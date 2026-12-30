import "@glowhop/styles-tour/default.css";
import { mount } from "svelte";
import UseGlowTourTutorial from "./UseGlowTourTutorial.svelte";
import "../src/styles.css";
import "../src/theme";
import "../src/tutorial.css";

const target = document.getElementById("app");
if (!target) throw new Error("Missing #app");
mount(UseGlowTourTutorial, { target });
