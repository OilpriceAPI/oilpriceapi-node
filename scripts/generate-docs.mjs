#!/usr/bin/env node
/**
 * Generate API documentation with TypeDoc.
 *
 * TypeDoc 0.28.x invokes `Minimatch.prototype.matchOne` (removed in minimatch
 * 11.x, which fixes GHSA-g3hv-75wg-m249 and GHSA-c859-jr93-m5j4). When running
 * against patched minimatch 11+, shim `matchOne` onto `Minimatch.prototype`
 * before bootstrapping TypeDoc so `npm run docs` and GitHub Pages stay green
 * with zero audit findings.
 */
import { Minimatch } from "minimatch";

if (typeof Minimatch.prototype.matchOne !== "function") {
  Minimatch.prototype.matchOne = function matchOne(fileParts, _pattern, partial) {
    const candidate = Array.isArray(fileParts) ? fileParts.join("/") : String(fileParts);
    return this.match(candidate, Boolean(partial));
  };
}

const td = await import("typedoc");

const app = await td.Application.bootstrapWithPlugins({}, [
  new td.ArgumentsReader(0),
  new td.TypeDocReader(),
  new td.PackageJsonReader(),
  new td.TSConfigReader(),
  new td.ArgumentsReader(300).ignoreErrors(),
]);

if (app.logger.hasErrors()) {
  process.exit(1);
}

const project = await app.convert();
if (!project) {
  process.exit(3);
}

app.validate(project);
if (app.logger.hasErrors()) {
  process.exit(4);
}

if (app.options.getValue("emit") !== "none") {
  await app.generateOutputs(project);
  if (app.logger.hasErrors()) {
    process.exit(5);
  }
}
