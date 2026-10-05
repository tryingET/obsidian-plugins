import { createHash } from "node:crypto"
import { EventEmitter } from "node:events"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const io = vi.hoisted(() => ({
  readFile: vi.fn(),
  writeFile: vi.fn(),
  realpath: vi.fn(),
  mkdir: vi.fn(),
  cp: vi.fn(),
  open: vi.fn(),
  readlink: vi.fn(),
  symlink: vi.fn(),
  unlink: vi.fn(),
  close: vi.fn(),
  spawn: vi.fn(),
  stop: vi.fn(),
  build: vi.fn(),
}))
vi.mock("node:fs/promises", () => ({ ...io }))
vi.mock("node:child_process", () => ({ spawn: io.spawn, execFileSync: vi.fn(), execFile: vi.fn() }))
vi.mock("esbuild", () => ({ build: io.build }))
vi.mock("../../scripts/performance/native-process.js", () => ({ stopOwnedProcess: io.stop }))

// @ts-expect-error -- Runtime-tested pure JS has no declaration surface.
import { deadlineGuard } from "../../scripts/performance/comparison-dispatch.js"
import { launchHost } from "../../scripts/performance/native-host.js"

const root = "/owned-heavy-scratch/case",
  profile = `${root}/profile`
const originalTmp = process.env["TMPDIR"]
let abort: AbortController,
  mode: string,
  saved: Record<string, unknown>,
  startupSocket: { close(): void } | undefined
beforeEach(() => {
  vi.resetAllMocks()
  abort = new AbortController()
  mode = ""
  saved = {}
  startupSocket = undefined
  process.env["TMPDIR"] = "/owned-heavy-scratch"
  io.realpath.mockImplementation(async (p: string) => p)
  io.open.mockResolvedValue({ fd: 99, close: io.close })
  io.close.mockResolvedValue(undefined)
  io.readlink.mockResolvedValue(root)
  io.stop.mockResolvedValue({ status: "stopped", remaining: [] })
  io.build.mockImplementation(async () => {
    if (mode === "during-build") abort.abort("cancelled during build")
    return { outputFiles: [{ text: "subject-bundle" }] }
  })
  io.readFile.mockImplementation(async (p: string) => {
    if (p.endsWith("host-deps.json"))
      return JSON.stringify({ baseUrl: "https://invalid/", files: {} })
    if (p.endsWith("data.json")) return "{}"
    if (p.endsWith("/stat"))
      return `123 (obsidian) ${Array.from({ length: 20 }, (_, i) => (i === 19 ? "777" : "0")).join(" ")}`
    if (p.endsWith("/cmdline")) return `obsidian\0--user-data-dir=${profile}\0`
    if (p.endsWith("DevToolsActivePort")) return "8899\n"
    throw Error(`unexpected read ${p}`)
  })
  io.writeFile.mockImplementation(async (p: string, data: string) => {
    saved[p] = data.startsWith("{") ? JSON.parse(data) : data
    if (p.endsWith("owned-process.json") && mode === "owned")
      abort.abort("cancelled after identity")
  })
  io.spawn.mockImplementation(() => {
    const child = Object.assign(new EventEmitter(), {
      pid: 123,
      exitCode: mode === "pending" ? null : 1,
      signalCode: null,
    })
    queueMicrotask(() => child.emit("spawn"))
    return child
  })
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({
      json: async () => [
        {
          id: "fresh-page",
          type: "page",
          url: "app://obsidian.md/index.html",
          webSocketDebuggerUrl: "ws://synthetic-only",
        },
      ],
    })),
  )
  class Socket extends EventTarget {
    closed = false
    constructor() {
      super()
      startupSocket = this
      queueMicrotask(() => this.dispatchEvent(new Event("open")))
    }
    send(bytes: string) {
      const message = JSON.parse(bytes)
      if (message.params?.expression?.includes("pinned native plugin readiness timeout")) return // Pending startup command, never a real browser.
      const observed = {
        vault: `${root}/vault`,
        profile,
        nonce: saved[`${root}/vault/AK5583-NONCE`],
        scriptHash: createHash("sha256").update("subject-bundle").digest("hex"),
        native: true,
        url: "app://obsidian.md/index.html",
      }
      const result = message.method === "Runtime.evaluate" ? { result: { value: observed } } : {}
      queueMicrotask(() =>
        this.dispatchEvent(
          new MessageEvent("message", { data: JSON.stringify({ id: message.id, result }) }),
        ),
      )
    }
    close() {
      if (!this.closed) {
        this.closed = true
        this.dispatchEvent(new Event("close"))
      }
    }
  }
  vi.stubGlobal("WebSocket", Socket)
})
afterEach(() => {
  if (originalTmp === undefined) delete process.env["TMPDIR"]
  else process.env["TMPDIR"] = originalTmp
  vi.unstubAllGlobals()
})
describe("Given only injected startup I/O/process/CDP, not native execution", () => {
  it("aborted admission prevents even an initial spawn", async () => {
    abort.abort("cancelled before launch")
    await expect(launchHost(root, "/never-executed", null, () => {}, abort.signal)).rejects.toThrow(
      /abort|cancel/,
    )
    expect(io.spawn).not.toHaveBeenCalled()
  })
  it("cancellation during awaited build cannot launch afterward", async () => {
    mode = "during-build"
    await expect(launchHost(root, "/never-executed", null, () => {}, abort.signal)).rejects.toThrow(
      /abort|cancel/,
    )
    expect(io.spawn).not.toHaveBeenCalled()
  })
  it("cancellation before host return reconciles the internally captured PID exactly once", async () => {
    mode = "owned"
    await expect(
      launchHost(root, "/never-executed", "subject-bundle", () => {}, abort.signal),
    ).rejects.toThrow(/abort|cancel/)
    expect(io.spawn).toHaveBeenCalledOnce()
    expect(io.stop).toHaveBeenCalledOnce()
    expect(io.stop).toHaveBeenCalledWith(
      expect.objectContaining({ pid: 123, start: "777", profile }),
    )
    expect(saved[`${root}/host-cleanup.json`]).toMatchObject({ status: "stopped", remaining: [] })
  })
  it("deadline during a pending startup CDP command closes it and retains owned teardown", async () => {
    mode = "pending"
    let fallbackClosed = false
    const guard = deadlineGuard(Date.now() + 300, () => abort.abort("deadline expired"))
    // A bounded TEST-ONLY fuse prevents the known-red ignored abort from leaving a CDP timer.
    const fuse = setTimeout(() => {
      fallbackClosed = true
      startupSocket?.close()
    }, 600)
    try {
      await expect(
        launchHost(root, "/never-executed", "subject-bundle", guard.assert, abort.signal),
      ).rejects.toThrow(/abort|deadline|CDP closed/)
      expect(guard.expired).toBe(true)
      expect(fallbackClosed).toBe(false)
      expect(io.stop).toHaveBeenCalledOnce()
      expect(saved[`${root}/host-cleanup.json`]).toMatchObject({ status: "stopped", remaining: [] })
    } finally {
      clearTimeout(fuse)
      guard.dispose()
    }
  })
})
