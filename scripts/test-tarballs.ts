import assert from "node:assert/strict";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

type PackageName =
  | "@glowhop/angular-tour"
  | "@glowhop/core-tour"
  | "@glowhop/react-tour"
  | "@glowhop/solid-tour"
  | "@glowhop/styles-tour"
  | "@glowhop/svelte-tour"
  | "@glowhop/vanilla-tour"
  | "@glowhop/vue-tour";

const root = resolve(import.meta.dir, "..");
const tarballDirectory = join(root, ".artifacts", "tarballs");
const bundleVerifier = resolve(root, "scripts/verify-bundles.ts");
/*
 * The website renders these numbers. Measuring here rather than from the website's own build is
 * what makes them describe the *published* packages: this is the only place the tarballs are
 * installed as a consumer would install them. CI runs this step before it builds the website, so
 * the committed file is refreshed before every build and a stale number shows up as an uncommitted
 * change.
 */
const bundleMeasurements = resolve(root, "apps/website/src/data/bundle-sizes.json");
const packageNames: readonly PackageName[] = [
  "@glowhop/core-tour",
  "@glowhop/styles-tour",
  "@glowhop/react-tour",
  "@glowhop/vue-tour",
  "@glowhop/angular-tour",
  "@glowhop/solid-tour",
  "@glowhop/svelte-tour",
  "@glowhop/vanilla-tour",
];
const consumerPeerDependencies: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  "@glowhop/react-tour": { react: "^18.0.0 || ^19.0.0" },
  "@glowhop/vue-tour": { vue: "^3.3.0" },
  "@glowhop/angular-tour": {
    "@angular/common": "^18.0.0",
    "@angular/core": "^18.0.0",
  },
  "@glowhop/solid-tour": { "solid-js": "^1.8.0" },
  "@glowhop/svelte-tour": { svelte: "^5.16.0" },
};

function run(command: string, args: readonly string[], cwd = root): string {
  const result = Bun.spawnSync([command, ...args], {
    cwd,
    env: { ...process.env, npm_config_cache: join(cwd, ".npm-cache") },
    stderr: "pipe",
    stdout: "pipe",
  });
  const output = `${result.stdout.toString()}${result.stderr.toString()}`;
  assert.equal(result.exitCode, 0, `${command} ${args.join(" ")} failed:\n${output}`);
  return output;
}

function tarballFor(packageName: PackageName): string {
  const packageStem = packageName.replace("@glowhop/", "glowhop-");
  const tarball = readdirSync(tarballDirectory).find(
    (fileName) => fileName.startsWith(`${packageStem}-`) && fileName.endsWith(".tgz"),
  );
  assert.ok(tarball, `missing tarball for ${packageName}`);
  return join(tarballDirectory, tarball);
}

function localTarballDependencies(dependencies: Record<string, string>) {
  for (const packageName of packageNames) {
    assert.equal(
      dependencies[packageName],
      `file:${tarballFor(packageName)}`,
      `${packageName} must be installed from its local tarball`,
    );
  }
}

function readPackedManifest(tarball: string): Record<string, unknown> {
  return JSON.parse(run("tar", ["-xOzf", tarball, "package/package.json"])) as Record<string, unknown>;
}

const snippetPattern = /<!--\s*glow-tour:snippet\s+([\w-]+)\s*-->\s*```[\w-]*\s*\n([\s\S]*?)\n```/g;

function readCanonicalSnippets(baseDirectory = root, installed = false): Record<string, string> {
  const snippets: Record<string, string> = {};
  const files: string[] = [];
  if (installed) {
    for (const name of packageNames) files.push("node_modules/" + name + "/README.md");
  } else {
    files.push("README.md");
    for (const name of packageNames) files.push("packages/" + name.replace("@glowhop/", "").replace("-tour", "") + "/README.md");
  }
  for (const file of files) {
    const readme = readFileSync(join(baseDirectory, file), "utf8");
    if (installed) {
      const packageName = file.split("/").slice(-3, -1).join("/");
      const expectedHeading = "# " + packageName;
      assert.equal(readme.slice(0, expectedHeading.length), expectedHeading, "tarball README must name " + packageName);
    }
    for (const match of readme.matchAll(snippetPattern)) {
      const id = match[1];
      const source = match[2];
      assert.ok(id && source, "canonical README marker must include an id and source");
      assert.equal(snippets[id], undefined, "duplicate canonical README snippet: " + id);
      snippets[id] = source;
    }
  }
  for (const id of ["core-workflow", "react-quick-start", "react-advanced", "vue-quick-start", "vue-advanced", "angular-quick-start", "angular-advanced", "solid-quick-start", "solid-advanced", "svelte-quick-start", "svelte-advanced", "vanilla-quick-start", "vanilla-advanced"]) assert.ok(snippets[id], "missing canonical README snippet: " + id);
  return snippets;
}

function assertPackedArtifact(packageName: PackageName) {
  const tarball = tarballFor(packageName);
  const contents = run("tar", ["-tzf", tarball]);
  const manifest = readPackedManifest(tarball);
  const packageId = packageName.replace("@glowhop/", "").replace("-tour", "");
  const packageChangelog = join(root, "packages", packageId, "CHANGELOG.md");
  const expectedChangelog = readFileSync(
    existsSync(packageChangelog) ? packageChangelog : join(root, "CHANGELOG.md"),
    "utf8",
  );

  assert.equal(manifest.name, packageName);
  assert.equal(manifest.type, "module");
  assert.deepEqual(manifest.files, ["**/*"]);
  assert.ok(
    typeof manifest.description === "string" && manifest.description.length > 0,
    `${packageName} must keep its description`,
  );
  assert.equal(manifest.license, "MIT");
  assert.equal(
    manifest.homepage,
    packageId === "core" || packageId === "styles"
      ? "https://glowtour.dev/"
      : `https://glowtour.dev/${packageId}/`,
  );
  assert.deepEqual(manifest.bugs, { url: "https://github.com/Glowhop/GlowTour.js/issues" });
  assert.ok(
    Array.isArray(manifest.keywords) &&
      manifest.keywords.length > 0 &&
      manifest.keywords.every((keyword) => typeof keyword === "string"),
    `${packageName} must keep its keywords`,
  );
  assert.deepEqual(manifest.engines, { node: ">=18.19.1" });
  assert.deepEqual(manifest.publishConfig, { access: "public" });
  assert.deepEqual(
    manifest.sideEffects,
    packageName === "@glowhop/styles-tour"
      ? ["*.css"]
      : packageName === "@glowhop/vanilla-tour"
        ? ["./auto.js"]
        : false,
  );
  assert.deepEqual(manifest.repository, {
    directory: `packages/${packageName.replace("@glowhop/", "").replace("-tour", "")}`,
    type: "git",
    url: "git+https://github.com/Glowhop/GlowTour.js.git",
  });
  assert.match(JSON.stringify(manifest), /"exports"/);
  assert.equal("devDependencies" in manifest, false);
  assert.equal("scripts" in manifest, false);
  assert.deepEqual(
    manifest.peerDependencies ?? {},
    consumerPeerDependencies[packageName] ?? {},
    `${packageName} packed peerDependencies must match the consumer contract`,
  );
  assert.doesNotMatch(JSON.stringify(manifest), /workspace:\*/);
  assert.doesNotMatch(JSON.stringify(manifest), /["']\.\/src\//);
  assert.doesNotMatch(contents, /package\/src\//);
  assert.doesNotMatch(contents, /(?<!\.d)\.ts$/m);
  assert.match(contents, /package\/README\.md$/m);
  assert.match(contents, /package\/LICENSE$/m);
  assert.match(contents, /package\/CHANGELOG\.md$/m);
  assert.equal(
    run("tar", ["-xOzf", tarball, "package/CHANGELOG.md"]),
    expectedChangelog,
    `${packageName} must publish its package changelog, falling back to the root bootstrap changelog`,
  );
  if (packageName === "@glowhop/styles-tour") {
    assert.match(contents, /package\/default\.css$/m);
    assert.match(contents, /package\/default\.css\.d\.ts$/m);
  }
  if (packageName === "@glowhop/core-tour") {
    assert.match(contents, /package\/adapter\.js$/m);
    assert.match(contents, /package\/adapter\.d\.ts$/m);
  }
  if (packageName === "@glowhop/svelte-tour") {
    assert.match(contents, /package\/components\/Root\.svelte$/m);
    assert.match(contents, /package\/scope\.svelte\.js$/m);
    assert.deepEqual(manifest.exports, {
      ".": { import: "./index.js", svelte: "./index.js", types: "./index.d.ts" },
      "./config": { import: "./config.js", types: "./config.d.ts" },
    });
  }
  if (packageName === "@glowhop/vanilla-tour") {
    assert.match(contents, /package\/auto\.js$/m);
    assert.match(contents, /package\/auto\.d\.ts$/m);
    assert.deepEqual(manifest.exports, {
      ".": { import: "./index.js", types: "./index.d.ts" },
      "./auto": { import: "./auto.js", types: "./auto.d.ts" },
      "./config": { import: "./config.js", types: "./config.d.ts" },
    });
  }
}

function writeConsumerFixture(directory: string) {
  const snippets = readCanonicalSnippets();
  const dependencies = Object.fromEntries(
    packageNames.map((packageName) => [packageName, `file:${tarballFor(packageName)}`]),
  );
  localTarballDependencies(dependencies);

  writeFileSync(
    join(directory, "package.json"),
    `${JSON.stringify(
      {
        name: "glow-tour-tarball-consumer",
        private: true,
        type: "module",
        dependencies: {
          ...dependencies,
          "@angular/common": "18.2.13",
          "@angular/compiler": "18.2.13",
          "@angular/core": "18.2.13",
          "@angular/platform-browser": "18.2.13",
          rxjs: "7.8.1",
          react: "19.2.0",
          "react-dom": "19.2.0",
          "solid-js": "^1.9.14",
          svelte: "5.64.0",
          vue: "3.5.22",
        },
        devDependencies: {
          "@types/node": "22.18.6",
          "@types/react": "19.1.16",
          "@types/react-dom": "19.1.9",
          "@angular/compiler-cli": "18.2.13",
          typescript: "5.5.4",
          "typescript-side-effect-checks": "npm:typescript@5.7.3",
          vite: "6.4.3",
          "@vitejs/plugin-vue": "5.2.4",
          "@sveltejs/vite-plugin-svelte": "5.1.1",
          "svelte-check": "4.8.2",
        },
      },
      null,
      2,
    )}\n`,
  );
  writeFileSync(
    join(directory, "css-entry.ts"),
    'import "@glowhop/styles-tour/default.css";\n',
  );
  writeFileSync(
    join(directory, "vite.config.mts"),
    `import { defineConfig } from "vite";

export default defineConfig({
  build: {
    emptyOutDir: true,
    lib: { entry: "./css-entry.ts", formats: ["es"] },
    outDir: "css-dist",
  },
});
`,
  );
  writeFileSync(join(directory, "core.ts"), snippets["core-workflow"]);
  for (const id of ["react-quick-start", "react-advanced"]) writeFileSync(join(directory, `${id}.tsx`), snippets[id]);
  for (const id of ["solid-quick-start", "solid-advanced"]) writeFileSync(join(directory, `${id}.tsx`), snippets[id]);
  for (const id of ["vanilla-quick-start", "vanilla-advanced"]) writeFileSync(join(directory, `${id}.ts`), snippets[id]);
  for (const id of ["vue-quick-start", "vue-advanced"]) { writeFileSync(join(directory, `${id}.vue`), snippets[id]); writeFileSync(join(directory, `${id}-entry.ts`), `import "./${id}.vue";\n`); }
  for (const id of ["svelte-quick-start", "svelte-advanced"]) writeFileSync(join(directory, `${id}.svelte`), snippets[id]);
  writeFileSync(join(directory, "svelte-vite.config.mts"), `import { svelte } from "@sveltejs/vite-plugin-svelte";\nimport { defineConfig } from "vite";\nexport default defineConfig({ plugins: [svelte()], build: { outDir: "svelte-dist", lib: { entry: ["./svelte-quick-start.svelte", "./svelte-advanced.svelte"], formats: ["es"] } } });\n`);
  writeFileSync(join(directory, "vue-vite.config.mts"), `import vue from "@vitejs/plugin-vue";\nimport { defineConfig } from "vite";\nexport default defineConfig({ plugins: [vue()], build: { outDir: "vue-dist", lib: { entry: "./vue-quick-start-entry.ts", formats: ["es"] } } });\n`);
  writeFileSync(
    join(directory, "runtime-imports.mjs"),
    `import assert from "node:assert/strict";
import "@angular/compiler";
import * as CoreTour from "@glowhop/core-tour";
import * as CoreAdapter from "@glowhop/core-tour/adapter";
import {
  GlowTourDefault as ReactGlowTourDefault,
  GlowTourRoot as ReactGlowTourRoot,
  createGlowTour as createReactGlowTour,
} from "@glowhop/react-tour";
import { GlowTourDefault as VueGlowTourDefault, GlowTourRoot as VueGlowTourRoot } from "@glowhop/vue-tour";
import { GlowTourDefault as AngularGlowTourDefault, GlowTourRoot as AngularGlowTourRoot } from "@glowhop/angular-tour";
import { GlowTourDefault as SolidGlowTourDefault, GlowTourRoot as SolidGlowTourRoot } from "@glowhop/solid-tour";
import { GLOW_TOUR_ELEMENT_NAMES, createGlowTour } from "@glowhop/vanilla-tour";
import { registerGlowTourElements } from "@glowhop/vanilla-tour/auto";

assert.deepEqual(Object.keys(CoreTour), ["createGlowTour"]);
assert.deepEqual(Object.keys(CoreAdapter), [
  "OVERLAY_IDLE_ATTRIBUTES",
  "OVERLAY_IDLE_STYLE",
  "OVERLAY_PATH_IDLE_ATTRIBUTES",
  "POINTER_IDLE_ATTRIBUTES",
  "POINTER_IDLE_STYLE",
  "POPOVER_IDLE_ATTRIBUTES",
  "POPOVER_IDLE_STYLE",
  "connectGlowTourRoot",
  "styleRecordToCamelCase",
  "styleRecordToCssText",
]);
assert.equal(typeof ReactGlowTourRoot, "function");
assert.equal(typeof ReactGlowTourDefault, "function");
assert.equal(typeof VueGlowTourRoot, "object");
assert.equal(typeof VueGlowTourDefault, "object");
assert.equal(typeof AngularGlowTourRoot, "function");
assert.equal(typeof AngularGlowTourDefault, "function");
assert.equal(typeof SolidGlowTourRoot, "function");
assert.equal(typeof SolidGlowTourDefault, "function");
assert.equal(typeof createGlowTour, "function");
assert.equal(GLOW_TOUR_ELEMENT_NAMES.includes("glow-tour-default"), true);
assert.equal(typeof registerGlowTourElements, "function");
`,
  );
  writeFileSync(
    join(directory, "render-react-default-tour.mjs"),
    `import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { GlowTourDefault, createGlowTour } from "@glowhop/react-tour";

const markup = renderToStaticMarkup(createElement(GlowTourDefault, { tour: createGlowTour() }));

assert.match(markup, /data-glow-tour-root/);
assert.match(markup, /data-glow-tour-popover/);
`,
  );
  writeFileSync(
    join(directory, "consumer.ts"),
    `import { createGlowTour as createCoreGlowTour } from "@glowhop/core-tour";
import "@glowhop/styles-tour/default.css";
import type {
  StepPropsStore as ReactStepPropsStore,
  Tour as ReactTour,
  TourState as ReactTourState,
  WorkflowDefinition as ReactWorkflowDefinition,
} from "@glowhop/react-tour";
import { GlowTourRoot as ReactGlowTourRoot, createGlowTour as createReactGlowTour } from "@glowhop/react-tour";
import type {
  StepPropsStore as VueStepPropsStore,
  Tour as VueTour,
  TourState as VueTourState,
  WorkflowDefinition as VueWorkflowDefinition,
} from "@glowhop/vue-tour";
import { GlowTourRoot as VueGlowTourRoot, createGlowTour as createVueGlowTour } from "@glowhop/vue-tour";
import type {
  StepPropsStore as AngularStepPropsStore,
  Tour as AngularTour,
  TourState as AngularTourState,
  WorkflowDefinition as AngularWorkflowDefinition,
} from "@glowhop/angular-tour";
import {
  GlowTourRoot as AngularGlowTourRoot,
  createGlowTour as createAngularGlowTour,
} from "@glowhop/angular-tour";
import type {
  StepPropsStore as SolidStepPropsStore,
  Tour as SolidTour,
  TourState as SolidTourState,
  WorkflowDefinition as SolidWorkflowDefinition,
} from "@glowhop/solid-tour";
import {
  GlowTourRoot as SolidGlowTourRoot,
  createGlowTour as createSolidGlowTour,
} from "@glowhop/solid-tour";
import type {
  StepPropsStore as SvelteStepPropsStore,
  Tour as SvelteTour,
  TourState as SvelteTourState,
  WorkflowDefinition as SvelteWorkflowDefinition,
} from "@glowhop/svelte-tour";
import {
  GlowTourRoot as SvelteGlowTourRoot,
  createGlowTour as createSvelteGlowTour,
} from "@glowhop/svelte-tour";
import type {
  StepPropsStore as VanillaStepPropsStore,
  Tour as VanillaTour,
  TourState as VanillaTourState,
  WorkflowDefinition as VanillaWorkflowDefinition,
} from "@glowhop/vanilla-tour";
import { createGlowTour } from "@glowhop/vanilla-tour";
import { registerGlowTourElements } from "@glowhop/vanilla-tour/auto";

const reactTour: ReactTour = createReactGlowTour();
const reactState: ReactTourState | null = null;
const reactStep: ReactStepPropsStore | null = null;
const reactWorkflow: ReactWorkflowDefinition | null = null;
const vueTour: VueTour = createVueGlowTour();
const vueState: VueTourState | null = null;
const vueStep: VueStepPropsStore | null = null;
const vueWorkflow: VueWorkflowDefinition | null = null;
const angularTour: AngularTour = createAngularGlowTour();
const angularState: AngularTourState | null = null;
const angularStep: AngularStepPropsStore | null = null;
const angularWorkflow: AngularWorkflowDefinition | null = null;
const solidTour: SolidTour = createSolidGlowTour();
const solidState: SolidTourState | null = null;
const solidStep: SolidStepPropsStore | null = null;
const solidWorkflow: SolidWorkflowDefinition | null = null;
const svelteTour: SvelteTour = createSvelteGlowTour();
const svelteState: SvelteTourState | null = null;
const svelteStep: SvelteStepPropsStore | null = null;
const svelteWorkflow: SvelteWorkflowDefinition | null = null;
const vanillaTour: VanillaTour = createGlowTour();
const vanillaState: VanillaTourState | null = null;
const vanillaStep: VanillaStepPropsStore | null = null;
const vanillaWorkflow: VanillaWorkflowDefinition | null = null;

const workflow = createCoreGlowTour<string>()
  .create("tarball-consumer")
  .step({ content: "Content", id: "step-1", target: "#target", title: "Title" })
  .wait(0)
  .do(() => true)
  .beforeLeave(() => {})
  .build();
void workflow;
void reactTour;
void reactState;
void reactStep;
void reactWorkflow;
void vueTour;
void vueState;
void vueStep;
void vueWorkflow;
void angularTour;
void angularState;
void angularStep;
void angularWorkflow;
void solidTour;
void solidState;
void solidStep;
void solidWorkflow;
void svelteTour;
void svelteState;
void svelteStep;
void svelteWorkflow;
void vanillaTour;
void vanillaState;
void vanillaStep;
void vanillaWorkflow;
void ReactGlowTourRoot;
void VueGlowTourRoot;
void AngularGlowTourRoot;
void SolidGlowTourRoot;
void SvelteGlowTourRoot;
void createGlowTour;
void registerGlowTourElements;
`,
  );
  writeFileSync(
    join(directory, "tsconfig.json"),
    `${JSON.stringify(
      {
        compilerOptions: {
          module: "ESNext",
          moduleResolution: "Bundler",
          noEmit: true,
          noUncheckedSideEffectImports: true,
          skipLibCheck: true,
          strict: true,
          target: "ES2022",
        },
        files: ["consumer.ts", "core.ts", "vanilla-quick-start.ts", "vanilla-advanced.ts"],
      },
      null,
      2,
    )}\n`,
  );
  writeFileSync(join(directory, "react-tsconfig.json"), JSON.stringify({ extends: "./tsconfig.json", compilerOptions: { jsx: "react-jsx" }, files: ["react-quick-start.tsx", "react-advanced.tsx"] }, null, 2));
  writeFileSync(join(directory, "solid-tsconfig.json"), JSON.stringify({ extends: "./tsconfig.json", compilerOptions: { jsx: "preserve", jsxImportSource: "solid-js" }, files: ["solid-quick-start.tsx", "solid-advanced.tsx"] }, null, 2));
  writeFileSync(join(directory, "svelte-tsconfig.json"), JSON.stringify({ compilerOptions: { module: "ESNext", moduleResolution: "Bundler", noEmit: true, skipLibCheck: true, strict: true, target: "ES2022", types: ["vite/client"], verbatimModuleSyntax: true }, include: ["svelte-*.svelte"] }, null, 2));
  const angularDirectory = join(directory, "angular-app");
  mkdirSync(angularDirectory);
  writeFileSync(
    join(angularDirectory, "main.ts"),
    `import { Component } from "@angular/core";
import { bootstrapApplication } from "@angular/platform-browser";
import { createGlowTour, GlowTourRoot } from "@glowhop/angular-tour";

@Component({
  imports: [GlowTourRoot],
  selector: "tarball-angular-app",
  standalone: true,
  template: '<glow-tour-root [tour]="tour" />',
})
export class TarballAngularApp {
  readonly tour = createGlowTour();
}

void bootstrapApplication(TarballAngularApp);
`,
  );
  writeFileSync(
    join(angularDirectory, "tsconfig.json"),
    `${JSON.stringify(
      {
        compilerOptions: {
          module: "ES2022",
          moduleResolution: "Bundler",
          noEmit: true,
          skipLibCheck: true,
          strict: true,
          target: "ES2022",
        },
        angularCompilerOptions: {
          strictTemplates: true,
        },
        files: ["main.ts"],
      },
      null,
      2,
    )}\n`,
  );
  writeFileSync(join(angularDirectory, "quick.ts"), snippets["angular-quick-start"]);
  writeFileSync(join(angularDirectory, "advanced.ts"), snippets["angular-advanced"]);
  writeFileSync(join(angularDirectory, "main.ts"), `export { Onboarding } from "./quick"; export { CustomTour } from "./advanced";\n`);
  const angularConfig = JSON.parse(readFileSync(join(angularDirectory, "tsconfig.json"), "utf8")) as { files: string[] };
  angularConfig.files = ["main.ts", "quick.ts", "advanced.ts"];
  writeFileSync(join(angularDirectory, "tsconfig.json"), `${JSON.stringify(angularConfig, null, 2)}\n`);
}

assert.ok(existsSync(tarballDirectory), "run bun run pack before bun run test:tarballs");

for (const packageName of packageNames) {
  assertPackedArtifact(packageName);
}

const consumerDirectory = mkdtempSync(join(tmpdir(), "glow-tour-tarball-consumer-"));
try {
  writeConsumerFixture(consumerDirectory);
  run(
    "npm",
    [
      "install",
      "--ignore-scripts",
      "--no-audit",
      "--no-fund",
      "--package-lock=false",
    ],
    consumerDirectory,
  );
  const installedSnippets = readCanonicalSnippets(consumerDirectory, true);
  writeFileSync(join(consumerDirectory, "core.ts"), installedSnippets["core-workflow"]);
  for (const id of ["react-quick-start", "react-advanced"]) writeFileSync(join(consumerDirectory, `${id}.tsx`), installedSnippets[id]);
  for (const id of ["solid-quick-start", "solid-advanced"]) writeFileSync(join(consumerDirectory, `${id}.tsx`), installedSnippets[id]);
  for (const id of ["svelte-quick-start", "svelte-advanced"]) writeFileSync(join(consumerDirectory, `${id}.svelte`), installedSnippets[id]);
  for (const id of ["vanilla-quick-start", "vanilla-advanced"]) writeFileSync(join(consumerDirectory, `${id}.ts`), installedSnippets[id]);
  for (const id of ["vue-quick-start", "vue-advanced"]) writeFileSync(join(consumerDirectory, `${id}.vue`), installedSnippets[id]);
  writeFileSync(join(consumerDirectory, "angular-app/quick.ts"), installedSnippets["angular-quick-start"]);
  writeFileSync(join(consumerDirectory, "angular-app/advanced.ts"), installedSnippets["angular-advanced"]);
  process.stdout.write(run("bun", [bundleVerifier, consumerDirectory, bundleMeasurements], consumerDirectory));
  run("node", ["runtime-imports.mjs"], consumerDirectory);
  run("node", ["render-react-default-tour.mjs"], consumerDirectory);
  run(
    "node",
    ["node_modules/typescript-side-effect-checks/bin/tsc", "--project", "tsconfig.json"],
    consumerDirectory,
  );
  run("node_modules/typescript-side-effect-checks/bin/tsc", ["--project", "react-tsconfig.json"], consumerDirectory);
  run("node_modules/typescript-side-effect-checks/bin/tsc", ["--project", "solid-tsconfig.json"], consumerDirectory);
  run("npx", ["vite", "build"], consumerDirectory);
  run("npx", ["vite", "build", "--config", "vue-vite.config.mts"], consumerDirectory);
  writeFileSync(join(consumerDirectory, "vue-vite.config.mts"), `import vue from "@vitejs/plugin-vue"; import { defineConfig } from "vite"; export default defineConfig({ plugins: [vue()], build: { outDir: "vue-dist-advanced", lib: { entry: "./vue-advanced-entry.ts", formats: ["es"] } } });`);
  run("npx", ["vite", "build", "--config", "vue-vite.config.mts"], consumerDirectory);
  run("npx", ["vite", "build", "--config", "svelte-vite.config.mts"], consumerDirectory);
  run("npx", ["svelte-check", "--tsconfig", "svelte-tsconfig.json", "--fail-on-warnings"], consumerDirectory);
  const cssOutput = readdirSync(join(consumerDirectory, "css-dist"), { recursive: true }).find((fileName:string) =>
    fileName.endsWith(".css"),
  );
  assert.ok(cssOutput, "Vite did not bundle the packaged stylesheet");
  run("npx", ["ngc", "--project", "angular-app/tsconfig.json"], consumerDirectory);
} finally {
  rmSync(consumerDirectory, { force: true, recursive: true });
}

console.log(`Tarball smoke contract passed for ${packageNames.length} packages.`);
