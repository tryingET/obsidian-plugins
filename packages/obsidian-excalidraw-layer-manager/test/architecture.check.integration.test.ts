import { spawnSync } from "node:child_process"
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

import { afterEach, describe, expect, it } from "vitest"

type ArchitectureViolation = {
  readonly name: string
  readonly severity: string
  readonly from: string
  readonly to: string
  readonly cycle?: readonly string[]
}

type ArchitectureCheckResult = {
  readonly ok: boolean
  readonly sourceFilesFound: number
  readonly sourceModulesCruised: number
  readonly totalModulesCruised: number
  readonly totalDependenciesCruised: number
  readonly internalEdges: readonly { readonly from: string; readonly to: string }[]
  readonly unresolvedRelativeImports: readonly string[]
  readonly violations: readonly ArchitectureViolation[]
  readonly errors: readonly string[]
}

type ArchitectureCheckModule = {
  readonly runArchitectureCheck: (options?: {
    readonly packageRootOverride?: string
    readonly sourceDirRelative?: string
    readonly configRelativePath?: string
  }) => Promise<ArchitectureCheckResult>
}

const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const configSourcePath = join(packageRoot, ".dependency-cruiser.cjs")

const loadArchitectureCheckModule = async (): Promise<ArchitectureCheckModule> => {
  // @ts-expect-error -- build/*.mjs utilities are runtime-tested without a typed TS surface.
  return import("../build/check-architecture.mjs")
}

const tempDirs: string[] = []

const createTempPackage = (files: Readonly<Record<string, string>>): string => {
  const dir = mkdtempSync(join(tmpdir(), "lmx-arch-test-"))
  tempDirs.push(dir)
  copyFileSync(configSourcePath, join(dir, ".dependency-cruiser.cjs"))

  for (const [relativePath, content] of Object.entries(files)) {
    const targetPath = join(dir, relativePath)
    mkdirSync(dirname(targetPath), { recursive: true })
    writeFileSync(targetPath, content, "utf8")
  }

  return dir
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    if (dir) {
      rmSync(dir, { recursive: true, force: true })
    }
  }
})

describe("Layer Manager architecture check (AK9806)", () => {
  it("cruises all live TypeScript source modules with representative imports and zero violations", async () => {
    const { runArchitectureCheck } = await loadArchitectureCheckModule()
    const result = await runArchitectureCheck({ packageRootOverride: packageRoot })

    expect(result.ok).toBe(true)
    expect(result.sourceFilesFound).toBeGreaterThanOrEqual(70)
    expect(result.sourceModulesCruised).toBe(result.sourceFilesFound)
    expect(result.totalDependenciesCruised).toBeGreaterThanOrEqual(150)
    expect(result.unresolvedRelativeImports).toEqual([])
    expect(result.violations).toEqual([])
    expect(result.errors).toEqual([])

    expect(result.internalEdges).toContainEqual({
      from: "src/main.ts",
      to: "src/domain/treeBuilder.ts",
    })
    expect(result.internalEdges).toContainEqual({
      from: "src/ui/controller.ts",
      to: "src/state/store.ts",
    })
    expect(result.internalEdges).toContainEqual({
      from: "src/domain/treeBuilder.ts",
      to: "src/model/tree.ts",
    })
  }, 15_000)

  it("fails closed when the source tree is empty instead of reporting a silent pass", async () => {
    const { runArchitectureCheck } = await loadArchitectureCheckModule()
    const tempPackage = createTempPackage({})
    mkdirSync(join(tempPackage, "src"), { recursive: true })

    const result = await runArchitectureCheck({ packageRootOverride: tempPackage })

    expect(result.ok).toBe(false)
    expect(result.sourceFilesFound).toBe(0)
    expect(result.sourceModulesCruised).toBe(0)
    expect(result.errors[0]).toMatch(/0 TypeScript source files found/i)
  })

  it("rejects a planted forbidden ui -> adapter runtime edge", async () => {
    const { runArchitectureCheck } = await loadArchitectureCheckModule()
    const tempPackage = createTempPackage({
      "src/adapter/excalidrawAdapter.ts": "export const readSnapshot = () => ({})\n",
      "src/ui/panel.ts":
        'import { readSnapshot } from "../adapter/excalidrawAdapter.js"\nexport const panel = () => readSnapshot()\n',
    })

    const result = await runArchitectureCheck({ packageRootOverride: tempPackage })

    expect(result.ok).toBe(false)
    expect(result.sourceModulesCruised).toBe(2)
    expect(result.violations).toContainEqual({
      name: "ui-does-not-touch-adapter",
      severity: "error",
      from: "src/ui/panel.ts",
      to: "src/adapter/excalidrawAdapter.ts",
    })
  })

  it("preserves unused runtime imports via verbatimModuleSyntax and rejects planted domain -> ui and circular edges", async () => {
    const { runArchitectureCheck } = await loadArchitectureCheckModule()
    const tempPackage = createTempPackage({
      "src/model/types.ts": "export interface Node { readonly id: string }\n",
      "src/domain/builder.ts":
        'import { renderView } from "../ui/view.js"\nexport const build = () => 1\n',
      "src/ui/view.ts":
        'import { build } from "../domain/builder.js"\nexport const renderView = () => build()\n',
    })

    const result = await runArchitectureCheck({ packageRootOverride: tempPackage })

    expect(result.ok).toBe(false)
    const ruleNames = result.violations.map((violation) => violation.name)
    expect(ruleNames).toContain("domain-only-on-model")
    expect(ruleNames).toContain("no-circular")
  })

  it("fails closed on unresolved relative imports instead of letting edges disappear", async () => {
    const { runArchitectureCheck } = await loadArchitectureCheckModule()
    const tempPackage = createTempPackage({
      "src/ui/panel.ts":
        'import { ghost } from "../adapter/doesNotExist.js"\nexport const x = ghost\n',
    })

    const result = await runArchitectureCheck({ packageRootOverride: tempPackage })

    expect(result.ok).toBe(false)
    expect(result.unresolvedRelativeImports).toEqual([
      "src/ui/panel.ts -> ../adapter/doesNotExist.js",
    ])
  })

  it("exits 0 from the package CLI script with explicit nonempty module and edge counts", () => {
    const cli = spawnSync("node", ["build/check-architecture.mjs"], {
      cwd: packageRoot,
      encoding: "utf8",
    })

    expect(cli.status).toBe(0)
    expect(cli.stdout).toMatch(
      /\[arch\] ok: \d+ source modules \(\d+ total\), \d+ dependencies cruised, 0 violations/,
    )
  })
})
