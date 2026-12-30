import { plugin } from "bun";

/**
 * Compiles the Svelte sources that `bun test` imports, for the server or the browser depending on
 * the build of Svelte that the process resolves (`--conditions=browser`). `bunfig.toml` preloads
 * it, so the compiler itself is only loaded when a test imports a Svelte file.
 */
plugin({
  name: "svelte",
  setup(build) {
    const generate = Bun.resolveSync("svelte", import.meta.dir).includes("index-server")
      ? "server"
      : "client";

    build.onLoad({ filter: /\.svelte$/ }, async ({ path }) => {
      const { compile } = await import("svelte/compiler");
      const source = await Bun.file(path).text();
      return { contents: compile(source, { filename: path, generate }).js.code, loader: "js" };
    });

    build.onLoad({ filter: /\.svelte\.[jt]s$/ }, async ({ path }) => {
      const { compileModule } = await import("svelte/compiler");
      const source = new Bun.Transpiler({ loader: "ts" }).transformSync(
        await Bun.file(path).text(),
      );
      return {
        contents: compileModule(source, { filename: path, generate }).js.code,
        loader: "js",
      };
    });
  },
});
