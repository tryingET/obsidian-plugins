import { describe, expect, it } from "vitest"

import {
  computeVirtualRowWindow,
  computeVirtualScrollTopForIndex,
  DEFAULT_VIRTUAL_ROW_PITCH_PX,
  VIRTUAL_ROW_OVERSCAN,
  VIRTUALIZATION_ROW_THRESHOLD,
} from "../src/ui/sidepanel/render/virtualRowWindow.js"

describe("virtualRowWindow math", () => {
  it("stays inactive below the threshold or when viewport height is zero", () => {
    expect(
      computeVirtualRowWindow({
        totalRows: VIRTUALIZATION_ROW_THRESHOLD - 1,
        scrollTop: 0,
        viewportHeight: 400,
        treeOffsetTop: 0,
        rowPitchPx: DEFAULT_VIRTUAL_ROW_PITCH_PX,
      }),
    ).toEqual({
      active: false,
      startIndex: 0,
      endIndex: VIRTUALIZATION_ROW_THRESHOLD - 1,
      topSpacerPx: 0,
      bottomSpacerPx: 0,
    })

    expect(
      computeVirtualRowWindow({
        totalRows: 1500,
        scrollTop: 0,
        viewportHeight: 0,
        treeOffsetTop: 0,
        rowPitchPx: DEFAULT_VIRTUAL_ROW_PITCH_PX,
      }),
    ).toEqual({
      active: false,
      startIndex: 0,
      endIndex: 1500,
      topSpacerPx: 0,
      bottomSpacerPx: 0,
    })
  })

  it("slices top, middle, and bottom scroll positions with clamped overscan and exact spacers", () => {
    const pitch = 24
    const total = 1500

    const top = computeVirtualRowWindow({
      totalRows: total,
      scrollTop: 0,
      viewportHeight: 240,
      treeOffsetTop: 0,
      rowPitchPx: pitch,
    })
    expect(top.active).toBe(true)
    expect(top.startIndex).toBe(0)
    expect(top.endIndex).toBe(10 + VIRTUAL_ROW_OVERSCAN)
    expect(top.topSpacerPx).toBe(0)
    expect(top.bottomSpacerPx).toBe((total - top.endIndex) * pitch)

    const mid = computeVirtualRowWindow({
      totalRows: total,
      scrollTop: 120 + 750 * pitch,
      viewportHeight: 240,
      treeOffsetTop: 120,
      rowPitchPx: pitch,
    })
    expect(mid.active).toBe(true)
    expect(mid.startIndex).toBe(750 - VIRTUAL_ROW_OVERSCAN)
    expect(mid.endIndex).toBe(750 + 10 + VIRTUAL_ROW_OVERSCAN)
    expect(mid.topSpacerPx).toBe(mid.startIndex * pitch)
    expect(mid.bottomSpacerPx).toBe((total - mid.endIndex) * pitch)

    const bottom = computeVirtualRowWindow({
      totalRows: total,
      scrollTop: total * pitch,
      viewportHeight: 240,
      treeOffsetTop: 0,
      rowPitchPx: pitch,
    })
    expect(bottom.active).toBe(true)
    expect(bottom.endIndex).toBe(total)
    expect(bottom.bottomSpacerPx).toBe(0)
  })

  it("computes comfort-band scroll targets only when the target index is outside the comfort band", () => {
    const pitch = 24
    // Index 4 is inside [comfortTop=48, comfortBottom=192] when scrollTop=0, viewportHeight=240
    expect(
      computeVirtualScrollTopForIndex({
        totalRows: 1500,
        targetIndex: 4,
        currentScrollTop: 0,
        viewportHeight: 240,
        treeOffsetTop: 0,
        rowPitchPx: pitch,
        comfortInsetPx: 48,
      }),
    ).toBeNull()

    // Jumping to last row (1499) scrolls smoothly to the bottom
    const endScroll = computeVirtualScrollTopForIndex({
      totalRows: 1500,
      targetIndex: 1499,
      currentScrollTop: 0,
      viewportHeight: 240,
      treeOffsetTop: 0,
      rowPitchPx: pitch,
      comfortInsetPx: 48,
    })
    expect(endScroll).toBe(1500 * pitch - 240)

    // Jumping back to index 0 from the bottom returns 0
    const homeScroll = computeVirtualScrollTopForIndex({
      totalRows: 1500,
      targetIndex: 0,
      currentScrollTop: endScroll ?? 0,
      viewportHeight: 240,
      treeOffsetTop: 0,
      rowPitchPx: pitch,
      comfortInsetPx: 48,
    })
    expect(homeScroll).toBe(0)
  })
})
