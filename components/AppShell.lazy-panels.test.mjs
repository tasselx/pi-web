import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const SHELL_PANELS = [
  "FileViewer",
  "SettingsPanel",
  "ProjectTrustDialog",
  "DebugPanel",
  "TerminalPanel",
];
// These live in the session info popover, which owns their tabs.
const INFO_PANELS = ["SystemPromptPanel", "ToolDefinitionsPanel"];

function dynamicDecl(name) {
  return new RegExp(
    `const ${name} = dynamic\\(\\(\\) => loadPagePart\\(\\(\\) => import\\("\\./${name}"\\)\\.then\\(\\(mod\\) => mod\\.${name}\\)\\), \\{ ssr: false \\}\\);`,
  );
}

function staticImport(name) {
  return new RegExp(`^import\\s+(?!type\\b)[^;]*?from\\s+["']\\./${name}["'];`, "m");
}

test("AppShell dynamically loads default-closed heavy panels without static value imports", async () => {
  const shellSource = await readFile(new URL("./AppShell.tsx", import.meta.url), "utf8");

  assert.match(shellSource, /import dynamic from "next\/dynamic";/);
  assert.match(shellSource, /import \{ loadPagePart \} from "@\/lib\/page-part";/);

  for (const name of SHELL_PANELS) {
    assert.match(shellSource, dynamicDecl(name), `${name} should be loaded via next/dynamic with loadPagePart and ssr: false`);
    assert.doesNotMatch(shellSource, staticImport(name), `${name} must not have a static value import in AppShell.tsx`);
  }
  for (const name of INFO_PANELS) {
    assert.doesNotMatch(shellSource, staticImport(name), `${name} must not have a static value import in AppShell.tsx`);
  }
});

test("the session info popover dynamically loads its heavy tabs", async () => {
  const infoSource = await readFile(new URL("./SessionInfoPanel.tsx", import.meta.url), "utf8");

  assert.match(infoSource, /import dynamic from "next\/dynamic";/);

  for (const name of INFO_PANELS) {
    assert.match(infoSource, dynamicDecl(name), `${name} should be loaded via next/dynamic with loadPagePart and ssr: false`);
    assert.doesNotMatch(infoSource, staticImport(name), `${name} must not have a static value import in SessionInfoPanel.tsx`);
  }
});
