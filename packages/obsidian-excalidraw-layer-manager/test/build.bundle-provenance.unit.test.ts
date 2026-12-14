import { execFile } from "node:child_process"
import { readFile } from "node:fs/promises"
import { resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { promisify } from "node:util"

import { describe, expect, it } from "vitest"

const execFileAsync = promisify(execFile)
const packageRoot = resolve(fileURLToPath(new URL("..", import.meta.url)))

describe("LayerManager bundle provenance and MIT attribution", () => {
  it("emits unminified bundle with immutable source commit URL and XState MIT license notice", async () => {
    const { stdout: headOut } = await execFileAsync("git", ["rev-parse", "HEAD"], {
      cwd: packageRoot,
    })
    const expectedCommit = headOut.trim().toLowerCase()
    expect(expectedCommit).toMatch(/^[0-9a-f]{40}$/)

    await execFileAsync(process.execPath, [resolve(packageRoot, "build/build.mjs")], {
      cwd: packageRoot,
    })

    const content = await readFile(resolve(packageRoot, "dist/LayerManager.md"), "utf8")

    expect(content).toContain("SPDX-License-Identifier: MIT")
    expect(content).toContain(`Source commit: ${expectedCommit}`)
    expect(content).toContain(
      `Source repo: https://github.com/tryingET/obsidian-plugins/tree/${expectedCommit}/packages/obsidian-excalidraw-layer-manager`,
    )
    expect(content).toContain("Third-party bundled dependency:")
    expect(content).toContain("- xstate@")
    expect(content).toContain("Copyright (c) 2015 David Khourshid")
    expect(content).toContain("Permission is hereby granted, free of charge")
    expect(content.endsWith("\n")).toBe(true)
    expect(content.endsWith("\n\n")).toBe(false)
    // Unminified readability check for upstream maintainer review.
    expect(content.split("\n").length).toBeGreaterThan(2000)
  })
})
