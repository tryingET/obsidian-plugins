// From the package: npm run build && node test/shortcutHints.browser.mjs
// Linux, bubblewrap and local Chromium. No host profile, network, Obsidian or plugin test hooks.
import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import { readFileSync } from "node:fs"
import { setTimeout as wait } from "node:timers/promises"

const script = readFileSync(new URL("../dist/LayerManager.md", import.meta.url), "utf8")
const chrome = spawn(
  "bwrap",
  [
    "--unshare-net",
    "--unshare-pid",
    "--die-with-parent",
    "--ro-bind",
    "/",
    "/",
    "--tmpfs",
    "/tmp",
    "--dev",
    "/dev",
    "--proc",
    "/proc",
    "--clearenv",
    "--setenv",
    "HOME",
    "/tmp",
    "--setenv",
    "TMPDIR",
    "/tmp",
    "/usr/lib/chromium/chromium",
    "--headless",
    "--remote-debugging-pipe",
    "--no-sandbox",
    "--disable-dev-shm-usage",
    "--disable-gpu",
    "--disable-background-networking",
    "--no-first-run",
    "--disable-extensions",
    "--disable-sync",
    "--user-data-dir=/tmp/test",
    "--no-startup-window",
  ],
  { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] },
)

// One page and one DevTools request at a time; ignore unsolicited events.
let seq = 0,
  sessionId,
  reply,
  buffer = ""
function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    reply = { resolve, reject }
    chrome.stdio[3].write(`${JSON.stringify({ id: ++seq, method, params, sessionId })}\0`)
  })
}
chrome.stdio[4].setEncoding("utf8").on("data", (data) => {
  const messages = (buffer + data).split("\0")
  buffer = messages.pop()
  for (const message of messages) {
    const { id, error, result } = JSON.parse(message)
    if (id !== seq) continue
    if (error) reply.reject(Error(error.message))
    else reply.resolve(result)
  }
})
chrome.on("exit", (code) => reply?.reject(Error(`Browser exited: ${code}`)))
async function ev(expression) {
  const r = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true })
  if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description || "page exception")
  return r.result.value
}

// A fresh App per page with synchronous, cloned local data and an injected UTC day.
function setup({ seed, day }) {
  Date.now = () => 86400000 * day
  document.body.style.margin = 0
  window.shell = document.body
    .appendChild(document.createElement("div"))
    .appendChild(document.createElement("div"))
  shell.style.cssText = "width:100%;height:100vh"
  const file = { path: "A.excalidraw.md" },
    leaf = { id: "a" },
    noop = () => {}
  const key = "layer-manager:shortcut-discovery:v1"
  window.disk = seed
  window.saves = 0
  const app = {
    workspace: { activeLeaf: leaf, getMostRecentLeaf: () => leaf, getActiveFile: () => file },
    metadataCache: { getFileCache: () => ({ frontmatter: { "excalidraw-plugin": "parsed" } }) },
    loadLocalStorage: (k) => (k === key ? structuredClone(disk) : undefined),
    saveLocalStorage(k, v) {
      if (k !== key) throw Error(k)
      saves++
      disk = structuredClone(v)
    },
  }
  const api = {
    updateScene: noop,
    scrollToContent: noop,
    zoomToFit: noop,
    getAppState: () => ({
      selectedElementIds: {},
      zoom: { value: 1 },
      scrollX: 0,
      scrollY: 0,
      width: 400,
      height: 400,
    }),
  }
  const view = {
    app,
    excalidrawAPI: api,
    id: "v",
    getViewType: () => "excalidraw",
    _loaded: true,
    file,
    leaf,
  }
  leaf.view = view
  const els = [0, 1, 2].map((i) => ({
    id: `el${i}`,
    type: "rectangle",
    groupIds: [],
    frameId: null,
    opacity: 100,
    locked: false,
    isDeleted: false,
    x: i * 50,
    y: 0,
    width: 30,
    height: 30,
    customData: { lmx: { label: `Rect ${i}` } },
  }))
  const tab = {
    contentEl: shell,
    open: noop,
    close: noop,
    setTitle: noop,
    onOpen: noop,
    onClose: noop,
    onFocus: noop,
    onExcalidrawViewClosed: noop,
    onWindowMigrated: noop,
    getHostEA: () => ea,
  }
  window.ea = {
    app,
    obsidian: { getLanguage: () => "en-US", Platform: { isLinux: true } },
    targetView: view,
    setView(v) {
      this.targetView = !v || v === "active" ? view : v
      return this.targetView
    },
    getViewElements: () => els,
    getViewSelectedElements: () => [],
    getScriptSettings: () => ({}),
    getExcalidrawAPI: () => api,
    sidepanelTab: null,
    createSidepanelTab() {
      this.sidepanelTab = tab
      return tab
    },
    selectElementsInView: noop,
    zoomToFit: noop,
    createSVG: noop,
    createPNG: noop,
  }
}

async function page(seed, day, run) {
  const { targetId } = await send("Target.createTarget", { url: "about:blank" })
  ;({ sessionId } = await send("Target.attachToTarget", { targetId, flatten: true }))
  await send("Emulation.setDeviceMetricsOverride", {
    width: 460,
    height: 700,
    deviceScaleFactor: 1,
    mobile: false,
  })
  await send("Page.bringToFront")
  await ev(`(${setup})(${JSON.stringify({ seed, day })})`)
  await ev(script)
  await ev(`window.note=()=>shell.querySelector('[role=note]')`)
  const result = await run()
  sessionId = undefined
  await send("Target.closeTarget", { targetId })
  return result
}

async function clickHelp() {
  const { x, y, hit } = await ev(`(()=>{
    const button=shell.querySelector('.lmx-help-btn')
    const r=button.getBoundingClientRect(), x=r.x+r.width/2, y=r.y+r.height/2
    return {x,y,hit:button.contains(button.ownerDocument.elementFromPoint(x,y))}
  })()`)
  assert(hit, "Help itself must remain reachable")
  for (const type of ["mousePressed", "mouseReleased"])
    await send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 })
}
const state = () =>
  ev(`({saves,disk,text:note().textContent,hidden:note().hidden,
  expanded:shell.querySelector('.lmx-help-btn').ariaExpanded})`)
async function open(css) {
  await ev(`shell.style.cssText=${JSON.stringify(`box-sizing:content-box;${css}`)}`)
  await clickHelp()
  const result = await state()
  assert.equal(result.expanded, "true")
  return result
}

// Decode actual screenshots, not the DOM's visibility or hit-test answers.
async function compare(pngs) {
  const pixels = []
  for (const png of pngs) {
    const bitmap = await createImageBitmap(
      new Blob([Uint8Array.fromBase64(png)], { type: "image/png" }),
    )
    const { width, height } = bitmap
    const ctx = new OffscreenCanvas(width, height).getContext("2d")
    ctx.drawImage(bitmap, 0, 0)
    pixels.push(new Uint32Array(ctx.getImageData(0, 0, width, height).data.buffer))
    bitmap.close()
  }
  return pixels
    .slice(1)
    .map((shot) => shot.reduce((count, p, i) => count + Number(p !== pixels[0][i]), 0))
}
async function paint(text) {
  // Only after reading the result. For a declined opening put back exactly
  // the matched control's note in the same slot, then undo the reconstruction.
  const { hidden } = await state()
  if (hidden) await ev(`note().textContent=${JSON.stringify(text)}; note().hidden=false`)
  await wait(100)
  const clip = await ev(`(()=>{
    const r=note().getBoundingClientRect(), x=Math.floor(r.left), y=Math.floor(r.top)
    return {x,y,width:Math.ceil(r.right)-x,height:Math.ceil(r.bottom)-y,scale:1}
  })()`)
  assert(clip.width > 0 && clip.height > 0)
  const pngs = []
  for (const visibility of ["", "hidden", ""]) {
    await ev(`note().style.visibility='${visibility}'`)
    await wait(80)
    pngs.push((await send("Page.captureScreenshot", { format: "png", clip })).data)
  }
  if (hidden) await ev(`note().hidden=true; note().textContent=''`)
  const [changed, restored] = await ev(`(${compare})(${JSON.stringify(pngs)})`)
  assert.equal(restored, 0, "original vs restored")
  return changed
}

const follow = "canvas.follow"
const mastered = {
  off: false,
  releaseIntroductions: true,
  muted: [],
  lastDay: 10,
  shownToday: 0,
  features: {
    [follow]: {
      state: "mastered",
      introductions: 0,
      practices: 3,
      last_success_day: 10,
      reminders: 0,
      due_day: 24,
    },
  },
}
function charged(result, day, due, reminders) {
  assert.match(result.text, /Shift\+Z/)
  assert.equal(result.hidden, false)
  assert.equal(result.saves, 1)
  assert.equal(result.disk.shownToday, 1)
  assert.equal(result.disk.lastDay, day)
  const record = result.disk.features[follow]
  assert.equal(record.due_day, due)
  assert.equal(record.introductions, due === null ? 1 : 0)
  assert.equal(record.reminders, reminders)
}
const clips = [
  [
    "content",
    "height:65px;overflow:clip;padding-bottom:90px;overflow-clip-margin:content-box",
    "height:65px;overflow:clip;padding-bottom:90px",
  ],
  ["path", "height:700px;clip-path:inset(0 0 635px 0)", "height:700px;clip-path:inset(0)"],
  [
    "legacy",
    "height:700px;position:absolute;inset:0;clip:rect(0,460px,65px,0)",
    "height:700px;position:absolute;inset:0;clip:rect(0,460px,700px,0)",
  ],
]
async function pair(seed, [day, due, reminders], [name, clip, visible]) {
  const good = await page(seed, day, async () => {
    const result = await open(visible)
    charged(result, day, due, reminders)
    const delta = await paint(result.text)
    assert(delta > 0, `${name} control paints no text`)
    assert.deepEqual(await state(), result)
    return { ...result, delta }
  })
  const later = day + 6,
    next = due === null ? null : due + 6
  const { saved, retry } = await page(seed, day, async () => {
    const miss = await open(clip)
    assert.deepEqual(miss, { saves: 0, disk: seed, text: "", hidden: true, expanded: "true" })
    assert.equal(await paint(good.text), 0, `${name} should hide every pixel`)
    await ev(`Date.now=()=>86400000*${later}; shell.style.cssText=${JSON.stringify(visible)};
      excalidrawLayerManagerRuntime.refresh(); void 0`)
    assert.deepEqual(await state(), miss, "unclipping and refreshing must not spend")
    await clickHelp()
    const retry = await open(visible)
    charged(retry, later, next, reminders)
    await ev("excalidrawLayerManagerRuntime.refresh();void 0")
    assert.deepEqual(await state(), retry, "no duplicate charge")
    return { saved: miss.disk, retry }
  })
  // Reopen from the data read before the same-page retry, not a rebuilt fixture.
  assert.deepEqual(await page(saved, later, () => open(visible)), retry)
  console.log(name, day, due, "pixels:", good.delta, "vs 0; retries:", next)
  return good.disk
}

// Cover just the middle of the last text line, leaving the slot edges and
// center clear. Calibrate from an independent visible opening with the same seed.
async function partiallyCovered() {
  const css = "height:700px"
  const { text, box, bottom, delta } = await page(null, 24, async () => {
    const result = await open(css)
    charged(result, 24, null, 0)
    const box = await ev(`(()=>{
      const range=document.createRange()
      range.selectNodeContents(note())
      const lines=[...range.getClientRects()], last=lines.at(-1)
      if(lines.length<2)throw Error('expected wrapping intro')
      return {x:last.left+last.width/4, y:last.top+1, width:last.width/2, height:last.height-2}
    })()`)
    const bottom = await ev("note().getBoundingClientRect().bottom")
    return { text: result.text, box, bottom, delta: await paint(result.text) }
  })
  await page(null, 24, async () => {
    await ev(`window.cover=document.body.appendChild(document.createElement('div'));
      cover.style.cssText='position:fixed;z-index:2147483647;background:white;left:${box.x}px;top:${box.y}px;width:${box.width}px;height:${box.height}px'`)
    const miss = await open(css)
    assert.deepEqual(miss, { saves: 0, disk: null, text: "", hidden: true, expanded: "true" })
    const partial = await paint(text)
    assert(partial > 0 && partial < delta)
    await clickHelp()
    await ev("cover.remove();note().style.opacity='0'")
    assert.deepEqual(await open(css), miss)
    assert.equal(await paint(text), 0)
    await clickHelp()
    await ev("note().style.opacity=''")
    // A subpixel cut to the slot is not a full presentation, even if the
    // line samples remain exposed. The exact-fit control must still charge.
    assert.deepEqual(await open(`contain:paint;height:${bottom - 1 / 32}px`), miss)
    await clickHelp()
    charged(await open(`contain:paint;height:${bottom}px`), 24, null, 0)
    console.log("Pixels: visible", delta, "partial", partial, "opacity:0", 0)
  })
}

async function migrated() {
  await page(mastered, 24, async () => {
    await ev(`(()=>{
      // Studio is lazy: create it without a trusted opening before adoption.
      const button=shell.querySelector('.lmx-help-btn')
      button.click()
      window.original=note()
      button.click()
      const frame=document.body.appendChild(document.createElement('iframe'))

      frame.style.cssText='position:fixed;inset:0;width:100%;height:100%;border:none'
      const win=frame.contentWindow
      win.document.body.style.margin=0
      win.document.body.append(shell)
      ea.sidepanelTab.onWindowMigrated(win)
      window.cover=win.document.body.appendChild(win.document.createElement('div'))
      cover.style.cssText='position:fixed;inset:65px 0 0;z-index:2147483647;background:white'
    })()`)
    const miss = await open("height:700px")
    assert(await ev("note()===original && original.ownerDocument!==document"))

    assert.deepEqual(miss, { saves: 0, disk: mastered, text: "", hidden: true, expanded: "true" })
    await clickHelp()
    await ev("cover.remove()")
    charged(await open("height:700px"), 24, 69, 1)
  })
}

try {
  let seed = null
  for (const stage of [
    [24, null, 0],
    [24, 69, 1],
    [69, 159, 2],
    [159, 249, 2],
  ]) {
    let earned
    for (const style of clips) earned = await pair(seed, stage, style)
    seed = stage[1] === null ? mastered : earned
  }
  for (const [name, style] of [
    [
      "scaled border",
      "overflow:hidden;border-bottom:80px solid;transform-origin:0 0;transform:scale(.5)",
    ],
    ["fractional", "overflow:clip;transform-origin:0 0;transform:translate(.3px,.3px) scale(.71)"],
    ["auto", "content-visibility:auto"],
  ])
    await pair(null, [24, null, 0], [name, `height:65px;${style}`, `height:700px;${style}`])
  await partiallyCovered()
  await migrated()
  console.log("Migration: covered then exposed OK")
} finally {
  sessionId = undefined
  if (chrome.exitCode === null) await send("Browser.close")
}
