// Copies each plugin app's build into public/, so the directory site serves it
// at /<plugin-name>. Turbo builds the plugins first because they are dependencies.
// It also fails the build if a plugin has no Home link (see packages/home-link).
// The app at the home address needs none.
import { cpSync, existsSync, readFileSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { PLUGINS } from "../plugins.mjs";

for (const { name, home } of PLUGINS) {
  const from = fileURLToPath(
    new URL(`../node_modules/${name}/dist`, import.meta.url),
  );
  const to = fileURLToPath(new URL(`../public/${name}`, import.meta.url));
  if (!existsSync(from)) {
    throw new Error(
      `${name} has no build. Run "pnpm turbo run build" from the repo root.`,
    );
  }
  const page = readFileSync(`${from}/index.html`, "utf8");
  if (!home && !page.includes('class="home-link" href="/"')) {
    throw new Error(
      `${name} has no Home link. Add one as packages/home-link/README.md shows.`,
    );
  }
  rmSync(to, { recursive: true, force: true });
  cpSync(from, to, { recursive: true });
}
