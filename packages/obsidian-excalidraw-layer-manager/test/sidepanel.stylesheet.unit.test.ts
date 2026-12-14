import { describe, expect, it } from "vitest"

import {
  acquireSidepanelStylesheet,
  SIDEPANEL_STYLESHEET_ATTR,
} from "../src/ui/sidepanel/render/sidepanelStylesheet.js"
import { FakeDocument, type FakeDomElement } from "./sidepanelTestHarness.js"

const createDocumentWithHead = () => {
  const doc = new FakeDocument() as FakeDocument & { head: FakeDomElement }
  doc.head = doc.createElement("head")
  return doc
}

describe("sidepanel scoped per-document stylesheet", () => {
  it("ref-counts stylesheet injection per document and cleans up on final release", () => {
    const mainDoc = createDocumentWithHead()
    const popoutDoc = createDocumentWithHead()

    const releaseMain1 = acquireSidepanelStylesheet(mainDoc as unknown as Document)
    const releaseMain2 = acquireSidepanelStylesheet(mainDoc as unknown as Document)
    expect(mainDoc.head.children).toHaveLength(1)
    const styleEl = mainDoc.head.children[0]
    expect(styleEl?.tagName).toBe("STYLE")
    expect(styleEl?.getAttribute(SIDEPANEL_STYLESHEET_ATTR)).toBe("true")
    expect(styleEl?.textContent).toContain("#lmx-sidepanel-content-root .lmx-row")
    expect(styleEl?.textContent).toContain(".lmx-preview-card")

    // Popout window receives its own scoped stylesheet independently.
    const releasePopout = acquireSidepanelStylesheet(popoutDoc as unknown as Document)
    expect(popoutDoc.head.children).toHaveLength(1)

    // Releasing first ref keeps main stylesheet mounted while second ref is live.
    releaseMain1()
    releaseMain1() // idempotent
    expect(mainDoc.head.children).toHaveLength(1)

    // Releasing final ref removes the stylesheet cleanly.
    releaseMain2()
    expect(mainDoc.head.children).toHaveLength(0)
    expect(popoutDoc.head.children).toHaveLength(1)

    releasePopout()
    expect(popoutDoc.head.children).toHaveLength(0)
  })

  it("no-ops safely when ownerDocument has no head", () => {
    const minimalDoc = new FakeDocument()
    const release = acquireSidepanelStylesheet(minimalDoc as unknown as Document)
    expect(() => release()).not.toThrow()
  })
})
