import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { basename, join, resolve } from "node:path";

type BundleResult = {
  gzipBytes: number;
  inputs: readonly string[];
  output: string;
};

export type BundleScenario = {
  readonly entry: string;
  readonly externalPackages: readonly string[];
  readonly gzipBudget: number;
  readonly name: string;
  readonly outputExtension: "css" | "js";
  readonly requiresAutoRegistration?: boolean;
  readonly requiresPrunedPresentation?: boolean;
  readonly requiresPureVanillaMain?: boolean;
};

const KIB = 1024;
const packageNames = [
  "@glowhop/core-tour",
  "@glowhop/styles-tour",
  "@glowhop/react-tour",
  "@glowhop/vue-tour",
  "@glowhop/angular-tour",
  "@glowhop/solid-tour",
  "@glowhop/svelte-tour",
  "@glowhop/vanilla-tour",
] as const;
const frameworkInput = /node_modules\/(?:@angular\/|react\/|solid-js\/|svelte\/|vue\/)/;

export const bundleScenarios: readonly BundleScenario[] = [
  {
    entry: 'import { createGlowTour } from "@glowhop/core-tour"; createGlowTour();',
    externalPackages: [],
    // Raised from 20 KiB for the cutout tween that carries the overlay
    // animation on WebKit, where `d` cannot be animated by the engine, then
    // from 20.75 KiB for freezing a step on its last position while a lost
    // target comes back instead of tearing the presentation down, then from
    // 21 KiB for presenting a step while its scroll is still travelling, then
    // from 21.5 KiB for applying a `behavior.allowInteraction` changed through
    // the step props live (modality, focus, pointer fade) on the step, then
    // from 21.75 KiB for the `"detached"` missing-target strategy (a centered
    // popover over a backdrop without a cutout), then from 22 KiB for keeping
    // the focus to restore when a new tour replaces one still fading out, then
    // from 22.25 KiB for reporting a target that has not resolved yet on the
    // popover still on screen (11 B over after dropping the element tracking
    // the attribute was written through and folding the wait flag into the
    // popover's own mutation lease), then from 22.5 KiB for `hidePopover()` and
    // `showPopover()`: a hidden popover lifts the page's modality, releases the
    // focus guard and hands focus to the target, the shortcuts stop, and showing
    // it replays the entrance before the step turns modal again (427 B after
    // reusing the last placed rect, dropping redundant resets and folding the
    // mid-entrance reveal into the step's engagement). 23 KiB rather than
    // 22.75: the mobile layout-viewport fix had already brought the core to
    // 23039 B, 1 B under the previous 22.5 KiB, leaving no headroom to absorb.
    // Then from 23 KiB for stepping the popover and pointer aside while the
    // user scrolls and scrolling the target back after `scroll.returnDelay`
    // (about 510 B after folding the scroll-back flag into `awaitingStepUi`,
    // sharing one timer between the idle wait and the return delay, and letting
    // `syncInteraction` run during the scroll back instead of resyncing after;
    // 23965 B once merged with `hidePopover()`).
    // From 23.5 KiB for document anchoring during smooth scroll, including
    // the containing-block checks and restoration on abort. Sharing the two
    // overlay fades and folding the scroll offset into the path leaves 24247 B.
    gzipBudget: 23.5 * KIB + 192,
    name: "Core index",
    outputExtension: "js",
  },
  {
    entry: 'export { connectGlowTourRoot } from "@glowhop/core-tour/adapter";',
    externalPackages: [],
    gzipBudget: 0.75 * KIB,
    name: "Core adapter",
    outputExtension: "js",
  },
  {
    entry: 'export { createWorkflowFromConfig } from "@glowhop/core-tour/config";',
    externalPackages: [],
    // Raised from 5.25 KiB for validating and passing on the `classNames`
    // option, after sharing its class arrays instead of copying them and
    // reusing the string-array validator.
    gzipBudget: 5.5 * KIB,
    name: "Core config",
    outputExtension: "js",
  },
  {
    entry: 'import { createGlowTour } from "@glowhop/react-tour"; createGlowTour();',
    externalPackages: ["@glowhop/core-tour", "react", "react/*"],
    gzipBudget: 2.5 * KIB,
    name: "React",
    outputExtension: "js",
    requiresPrunedPresentation: true,
  },
  {
    entry: 'export { createWorkflowFromConfig } from "@glowhop/react-tour/config";',
    externalPackages: ["@glowhop/core-tour", "@glowhop/core-tour/*"],
    gzipBudget: 0.5 * KIB,
    name: "React config",
    outputExtension: "js",
  },
  {
    entry: 'import { createGlowTour } from "@glowhop/vue-tour"; createGlowTour();',
    externalPackages: ["@glowhop/core-tour", "vue", "vue/*"],
    gzipBudget: 2.75 * KIB,
    name: "Vue",
    outputExtension: "js",
    requiresPrunedPresentation: true,
  },
  {
    entry: 'export { createWorkflowFromConfig } from "@glowhop/vue-tour/config";',
    externalPackages: ["@glowhop/core-tour", "@glowhop/core-tour/*"],
    gzipBudget: 0.5 * KIB,
    name: "Vue config",
    outputExtension: "js",
  },
  {
    entry: 'import { createGlowTour } from "@glowhop/angular-tour"; createGlowTour();',
    externalPackages: [
      "@angular/common",
      "@angular/common/*",
      "@angular/core",
      "@angular/core/*",
      "@glowhop/core-tour",
      "@glowhop/core-tour/*",
      "tslib",
    ],
    gzipBudget: 4.5 * KIB,
    name: "Angular",
    outputExtension: "js",
    // Angular's partial-compiled FESM is linked by the consumer's Angular toolchain.
    // Raw esbuild runs before that linker, so the immutable FESM budget is the stable proxy here.
  },
  {
    entry: 'export { createWorkflowFromConfig } from "@glowhop/angular-tour/config";',
    externalPackages: [
      "@angular/common",
      "@angular/common/*",
      "@angular/core",
      "@angular/core/*",
      "@glowhop/core-tour",
      "@glowhop/core-tour/*",
      "tslib",
    ],
    gzipBudget: 0.5 * KIB,
    name: "Angular config",
    outputExtension: "js",
  },
  {
    entry: 'import { createGlowTour } from "@glowhop/solid-tour"; createGlowTour();',
    externalPackages: ["@glowhop/core-tour", "solid-js", "solid-js/*"],
    gzipBudget: 2.5 * KIB,
    name: "Solid",
    outputExtension: "js",
    requiresPrunedPresentation: true,
  },
  {
    entry: 'export { createWorkflowFromConfig } from "@glowhop/solid-tour/config";',
    externalPackages: ["@glowhop/core-tour", "@glowhop/core-tour/*"],
    gzipBudget: 0.5 * KIB,
    name: "Solid config",
    outputExtension: "js",
  },
  {
    // esbuild cannot compile `.svelte` files. The components stay external, and a pruned bundle
    // must not import any of them.
    entry: 'import { createGlowTour } from "@glowhop/svelte-tour"; createGlowTour();',
    externalPackages: ["@glowhop/core-tour", "svelte", "svelte/*", "*.svelte"],
    gzipBudget: 0.5 * KIB,
    name: "Svelte",
    outputExtension: "js",
    requiresPrunedPresentation: true,
  },
  {
    entry: 'export { createWorkflowFromConfig } from "@glowhop/svelte-tour/config";',
    externalPackages: ["@glowhop/core-tour", "@glowhop/core-tour/*"],
    gzipBudget: 0.5 * KIB,
    name: "Svelte config",
    outputExtension: "js",
  },
  {
    entry: 'import { createGlowTour } from "@glowhop/vanilla-tour"; createGlowTour();',
    externalPackages: ["@glowhop/core-tour"],
    gzipBudget: 4.5 * KIB,
    name: "Vanilla main",
    outputExtension: "js",
    requiresPureVanillaMain: true,
  },
  {
    entry: 'import "@glowhop/vanilla-tour/auto";',
    externalPackages: ["@glowhop/core-tour"],
    gzipBudget: 4.75 * KIB,
    name: "Vanilla /auto",
    outputExtension: "js",
    requiresAutoRegistration: true,
  },
  {
    entry: 'export { createWorkflowFromConfig } from "@glowhop/vanilla-tour/config";',
    externalPackages: ["@glowhop/core-tour"],
    gzipBudget: 0.5 * KIB,
    name: "Vanilla config",
    outputExtension: "js",
  },
  {
    entry: 'import "@glowhop/styles-tour/default.css";',
    externalPackages: [],
    gzipBudget: 1.75 * KIB,
    name: "Styles CSS",
    outputExtension: "css",
  },
];

export function assertBundleScenario(scenario: BundleScenario, result: BundleResult) {
  const delta = result.gzipBytes - scenario.gzipBudget;
  assert.ok(
    delta <= 0,
    `${scenario.name}: gzip ${result.gzipBytes} B exceeds ${scenario.gzipBudget} B by ${delta} B`,
  );
  assert.equal(
    result.inputs.some((input) => frameworkInput.test(input)),
    false,
    `${scenario.name} must not bundle another framework`,
  );
  if (scenario.requiresPrunedPresentation) {
    assert.equal(
      /data-glow-tour|\.svelte["']/.test(result.output),
      false,
      `${scenario.name} targeted createGlowTour import must prune presentation components`,
    );
  }
  if (scenario.requiresPureVanillaMain) {
    assert.equal(
      result.output.includes("customElements"),
      false,
      "Vanilla main must not register custom elements",
    );
  }
  if (scenario.requiresAutoRegistration) {
    assert.ok(
      result.output.includes("glow-tour-root") && /\.define\(/.test(result.output),
      "Vanilla /auto must retain custom-element registration",
    );
  }
}

export function esbuildArguments(
  scenario: BundleScenario,
  entry: string,
  output: string,
  metafile: string,
): string[] {
  return [
    entry,
    "--bundle",
    "--format=esm",
    "--minify",
    "--platform=browser",
    "--target=es2022",
    `--outfile=${output}`,
    `--metafile=${metafile}`,
    ...scenario.externalPackages.map((packageName) => `--external:${packageName}`),
  ];
}

export function formatBundleMeasurement(scenario: BundleScenario, gzipBytes: number): string {
  const delta = gzipBytes - scenario.gzipBudget;
  return `${scenario.name}: ${gzipBytes} B / ${scenario.gzipBudget} B (${delta >= 0 ? "+" : ""}${delta} B)`;
}

function run(command: string, args: readonly string[], cwd: string) {
  const result = Bun.spawnSync([command, ...args], { cwd, stderr: "pipe", stdout: "pipe" });
  const output = `${result.stdout.toString()}${result.stderr.toString()}`;
  assert.equal(result.exitCode, 0, `${command} ${args.join(" ")} failed:\n${output}`);
}

function verifyInstalledTarballs(consumerDirectory: string) {
  assert.match(
    basename(consumerDirectory),
    /^glow-tour-tarball-consumer-/,
    "bundle verifier must run in the temporary tarball consumer",
  );
  for (const packageName of packageNames) {
    const manifestPath = join(consumerDirectory, "node_modules", packageName, "package.json");
    assert.ok(existsSync(manifestPath), `missing installed tarball for ${packageName}`);
    const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as { name?: unknown };
    assert.equal(manifest.name, packageName, `wrong package installed for ${packageName}`);
  }
}

function verifyBundles(consumerDirectory: string, measurementsPath?: string) {
  verifyInstalledTarballs(consumerDirectory);
  const measurements: Record<string, number> = {};
  const esbuild = join(consumerDirectory, "node_modules", ".bin", "esbuild");
  assert.ok(existsSync(esbuild), "temporary consumer must provide esbuild through Vite");
  const outputDirectory = mkdtempSync(join(consumerDirectory, ".glow-tour-bundles-"));
  try {
    for (const [index, scenario] of bundleScenarios.entries()) {
      const entry = join(outputDirectory, `${index}.ts`);
      const output = join(outputDirectory, `${index}.js`);
      const metafile = join(outputDirectory, `${index}.meta.json`);
      writeFileSync(entry, `${scenario.entry}\n`);
      run(
        esbuild,
        esbuildArguments(scenario, entry, output, metafile),
        consumerDirectory,
      );
      const outputPath = output.replace(/\.js$/, `.${scenario.outputExtension}`);
      const bundle = readFileSync(outputPath);
      const metadata = JSON.parse(readFileSync(metafile, "utf8")) as {
        inputs: Record<string, unknown>;
      };
      const gzipBytes = gzipSync(bundle).byteLength;
      measurements[scenario.name] = gzipBytes;
      console.log(formatBundleMeasurement(scenario, gzipBytes));
      assertBundleScenario(scenario, {
        gzipBytes,
        inputs: Object.keys(metadata.inputs),
        output: bundle.toString("utf8"),
      });
    }
  } finally {
    rmSync(outputDirectory, { force: true, recursive: true });
  }
  // These numbers are measured against the packed tarballs, so they describe what a consumer
  // actually downloads. The website renders them, which is why they are worth writing down rather
  // than only printing: see apps/website/src/components/BundleSizes.astro.
  if (measurementsPath) {
    writeFileSync(measurementsPath, `${JSON.stringify(measurements, null, 2)}\n`);
    console.log(`Wrote gzipped sizes to ${measurementsPath}`);
  }
}

const consumerDirectory = process.argv[2];
const measurementsOutput = process.argv[3];
if (consumerDirectory) {
  verifyBundles(resolve(consumerDirectory), measurementsOutput && resolve(measurementsOutput));
}
