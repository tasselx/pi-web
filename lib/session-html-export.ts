import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

type PiCodingAgentModule = {
  getPackageDir: () => string;
};

type ExportHtmlModule = {
  exportFromFile: (inputPath: string, outputPath: string) => Promise<string>;
};

async function getPiPackageDir(): Promise<string | null> {
  try {
    const { getPackageDir } = (await import("@earendil-works/pi-coding-agent")) as PiCodingAgentModule;
    return getPackageDir();
  } catch {
    return null;
  }
}

// What `pi --export` runs, called in this process: spawning the CLI loads all of pi first,
// which takes seconds on some machines; the export itself is about 10 ms per MB (#2311).
async function runPiHtmlExport(filePath: string, outputPath: string): Promise<void> {
  const packageDir = await getPiPackageDir();
  if (!packageDir) throw new Error("pi-coding-agent package directory not found");

  const exporterUrl = pathToFileURL(join(packageDir, "dist", "core", "export-html", "index.js")).href;
  // A runtime file URL: keep the import native for Node instead of bundling.
  const { exportFromFile } = (await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ exporterUrl)) as ExportHtmlModule;
  await exportFromFile(filePath, outputPath);
}

/**
 * Export a session `.jsonl` file to `outputPath` as standalone HTML. Returns
 * the HTML pi wrote, unchanged.
 */
export async function exportSessionHtmlToFile(filePath: string, outputPath: string): Promise<string> {
  await runPiHtmlExport(filePath, outputPath);
  // pi 1.5.0+ 的导出模板已改为迭代遍历，旧的字符串补丁匹配不到会让导出必抛错，故直接返回原文
  return readFileSync(outputPath, "utf8");
}
