import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises"
import { createRequire } from "node:module"
import { tmpdir } from "node:os"
import { dirname, join, relative, resolve } from "node:path"
import { fileURLToPath } from "node:url"

import { cruise } from "dependency-cruiser"
import { transform } from "esbuild"

const scriptPath = fileURLToPath(import.meta.url)
const defaultPackageRoot = resolve(dirname(scriptPath), "..")
const defaultConfigRelativePath = ".dependency-cruiser.cjs"
const defaultSourceDirRelative = "src"

/**
 * @typedef {{
 *   readonly name: string,
 *   readonly severity: string,
 *   readonly from: string,
 *   readonly to: string,
 *   readonly cycle?: readonly string[],
 * }} ArchitectureViolation
 */

/**
 * @typedef {{
 *   readonly ok: boolean,
 *   readonly sourceFilesFound: number,
 *   readonly sourceModulesCruised: number,
 *   readonly totalModulesCruised: number,
 *   readonly totalDependenciesCruised: number,
 *   readonly internalEdges: readonly { readonly from: string, readonly to: string }[],
 *   readonly unresolvedRelativeImports: readonly string[],
 *   readonly violations: readonly ArchitectureViolation[],
 *   readonly errors: readonly string[],
 * }} ArchitectureCheckResult
 */

/**
 * @typedef {{
 *   readonly packageRootOverride?: string,
 *   readonly sourceDirRelative?: string,
 *   readonly configRelativePath?: string,
 * }} RunArchitectureCheckOptions
 */

/**
 * @param {string} value
 * @returns {string}
 */
const toPosix = (value) => value.replaceAll("\\", "/")

/**
 * @param {string} value
 * @returns {string}
 */
const toTsDisplayPath = (value) => (value.endsWith(".js") ? `${value.slice(0, -3)}.ts` : value)

/**
 * @param {string} directory
 * @returns {Promise<string[]>}
 */
const collectTypeScriptSources = async (directory) => {
  /** @type {string[]} */
  const files = []

  /** @param {string} currentDir */
  const walk = async (currentDir) => {
    const entries = await readdir(currentDir, { withFileTypes: true })
    entries.sort((left, right) => left.name.localeCompare(right.name))

    for (const entry of entries) {
      const fullPath = join(currentDir, entry.name)
      if (entry.isDirectory()) {
        await walk(fullPath)
        continue
      }

      if (entry.name.endsWith(".ts") && !entry.name.endsWith(".d.ts")) {
        files.push(fullPath)
      }
    }
  }

  try {
    await walk(directory)
  } catch (error) {
    const code =
      error && typeof error === "object" && "code" in error
        ? /** @type {NodeJS.ErrnoException} */ (error).code
        : undefined
    if (code === "ENOENT") {
      return []
    }
    throw error
  }

  return files
}

/**
 * @param {string} configPath
 * @returns {{
 *   readonly forbidden?: import("dependency-cruiser").IForbiddenRuleType[],
 *   readonly options?: { readonly doNotFollow?: import("dependency-cruiser").ICruiseOptions["doNotFollow"] },
 * }}
 */
const loadDepCruiseConfig = (configPath) => {
  const require = createRequire(import.meta.url)
  const resolved = require.resolve(configPath)
  delete require.cache[resolved]
  return require(resolved)
}

/**
 * Runs the package's `.dependency-cruiser.cjs` rules against TypeScript sources by
 * transpiling TypeScript source files under `src/` to ESM `.js` in a temporary directory via `esbuild`
 * (keeping `verbatimModuleSyntax: true` so every runtime import stays visible under TS 7)
 * and failing closed on empty/partial module coverage, unresolved relative edges, or
 * any architecture rule violation.
 *
 * @param {RunArchitectureCheckOptions} [options]
 * @returns {Promise<ArchitectureCheckResult>}
 */
export const runArchitectureCheck = async ({
  packageRootOverride = defaultPackageRoot,
  sourceDirRelative = defaultSourceDirRelative,
  configRelativePath = defaultConfigRelativePath,
} = {}) => {
  const packageRoot = resolve(packageRootOverride)
  const normalizedSourceDir = toPosix(sourceDirRelative).replace(/\/+$/, "")
  const sourceRoot = resolve(packageRoot, normalizedSourceDir)
  const configPath = resolve(packageRoot, configRelativePath)

  const tsFiles = await collectTypeScriptSources(sourceRoot)
  if (tsFiles.length === 0) {
    return {
      ok: false,
      sourceFilesFound: 0,
      sourceModulesCruised: 0,
      totalModulesCruised: 0,
      totalDependenciesCruised: 0,
      internalEdges: [],
      unresolvedRelativeImports: [],
      violations: [],
      errors: [
        `Architecture check failed closed: 0 TypeScript source files found under ${normalizedSourceDir}.`,
      ],
    }
  }

  const config = loadDepCruiseConfig(configPath)
  const stagingRoot = await mkdtemp(join(tmpdir(), "lmx-arch-check-"))

  try {
    for (const tsFile of tsFiles) {
      const relativeTsPath = toPosix(relative(packageRoot, tsFile))
      const stagedJsPath = join(stagingRoot, relativeTsPath.replace(/\.ts$/, ".js"))
      await mkdir(dirname(stagedJsPath), { recursive: true })
      const sourceText = await readFile(tsFile, "utf8")
      const transformed = await transform(sourceText, {
        loader: "ts",
        format: "esm",
        target: "es2022",
        sourcefile: relativeTsPath,
        tsconfigRaw: {
          compilerOptions: {
            verbatimModuleSyntax: true,
          },
        },
      })
      await writeFile(stagedJsPath, transformed.code, "utf8")
    }

    /** @type {import("dependency-cruiser").ICruiseOptions} */
    const cruiseOptions = {
      baseDir: stagingRoot,
      validate: true,
      ruleSet: {
        ...(config.forbidden ? { forbidden: config.forbidden } : {}),
      },
      ...(config.options?.doNotFollow ? { doNotFollow: config.options.doNotFollow } : {}),
    }

    const cruiseOutcome = await cruise([normalizedSourceDir], cruiseOptions)
    if (typeof cruiseOutcome.output === "string") {
      throw new Error("Expected structured dependency-cruiser result object, received string.")
    }

    const { modules, summary } = cruiseOutcome.output
    const sourcePrefix = `${normalizedSourceDir}/`
    const sourceModules = modules.filter((mod) => mod.source.startsWith(sourcePrefix))

    /** @type {{ readonly from: string, readonly to: string }[]} */
    const internalEdges = []
    /** @type {string[]} */
    const unresolvedRelativeImports = []

    for (const mod of sourceModules) {
      const fromTs = toTsDisplayPath(mod.source)
      for (const dep of mod.dependencies) {
        if (dep.couldNotResolve && (dep.module.startsWith("./") || dep.module.startsWith("../"))) {
          unresolvedRelativeImports.push(`${fromTs} -> ${dep.module}`)
          continue
        }
        if (dep.resolved.startsWith(sourcePrefix)) {
          internalEdges.push({
            from: fromTs,
            to: toTsDisplayPath(dep.resolved),
          })
        }
      }
    }

    /** @type {ArchitectureViolation[]} */
    const violations = summary.violations.map((violation) => ({
      name: violation.rule.name,
      severity: violation.rule.severity,
      from: toTsDisplayPath(violation.from),
      to: toTsDisplayPath(violation.to),
      ...(violation.cycle
        ? { cycle: violation.cycle.map((entry) => toTsDisplayPath(entry.name)) }
        : {}),
    }))

    /** @type {string[]} */
    const errors = []

    if (sourceModules.length === 0) {
      errors.push(
        `Architecture check failed closed: dependency-cruiser cruised 0 source modules (found ${tsFiles.length} .ts files under ${normalizedSourceDir}).`,
      )
    } else if (sourceModules.length < tsFiles.length) {
      errors.push(
        `Architecture check failed closed: partial coverage (${sourceModules.length}/${tsFiles.length} source modules cruised under ${normalizedSourceDir}).`,
      )
    }

    const totalDependenciesCruised = summary.totalDependenciesCruised ?? 0
    if (tsFiles.length > 1 && totalDependenciesCruised === 0) {
      errors.push(
        `Architecture check failed closed: 0 dependencies cruised across ${sourceModules.length} source modules.`,
      )
    }

    for (const unresolved of unresolvedRelativeImports) {
      errors.push(`Unresolved relative import: ${unresolved}`)
    }

    for (const violation of violations) {
      if (violation.severity === "error") {
        const cycleSuffix =
          violation.cycle && violation.cycle.length > 0
            ? ` (cycle: ${violation.cycle.join(" -> ")})`
            : ""
        errors.push(`[${violation.name}] ${violation.from} -> ${violation.to}${cycleSuffix}`)
      }
    }

    return {
      ok: errors.length === 0,
      sourceFilesFound: tsFiles.length,
      sourceModulesCruised: sourceModules.length,
      totalModulesCruised: summary.totalCruised,
      totalDependenciesCruised,
      internalEdges,
      unresolvedRelativeImports,
      violations,
      errors,
    }
  } finally {
    await rm(stagingRoot, { recursive: true, force: true })
  }
}

if (process.argv[1] && resolve(process.argv[1]) === scriptPath) {
  const result = await runArchitectureCheck()
  if (!result.ok) {
    for (const message of result.errors) {
      console.error(`[arch] error: ${message}`)
    }
    process.exit(1)
  }

  console.log(
    `[arch] ok: ${result.sourceModulesCruised} source modules (${result.totalModulesCruised} total), ${result.totalDependenciesCruised} dependencies cruised, 0 violations`,
  )
}
