import { spawnSync } from "node:child_process";

function audit(args) {
  const result = spawnSync("npm", ["audit", ...args, "--json"], {
    encoding: "utf8",
    maxBuffer: 10 * 1024 * 1024,
  });
  if (result.error || ![0, 1].includes(result.status)) {
    throw new Error(`npm audit failed: ${result.error?.message ?? result.stderr}`);
  }

  const report = JSON.parse(result.stdout);
  if (!report.metadata?.vulnerabilities || !report.vulnerabilities) {
    throw new Error("npm audit returned no vulnerability report");
  }
  return report;
}

const production = audit(["--omit=dev"]);
if (production.metadata.vulnerabilities.total !== 0) {
  throw new Error("Production dependencies have audit findings");
}

const full = audit([]);
if (full.metadata.vulnerabilities.total !== 0) {
  throw new Error(
    `Dependency audit failed with ${full.metadata.vulnerabilities.total} findings; inspect npm audit`,
  );
}

console.log("Dependency audit passed: 0 production findings; 0 development findings");
