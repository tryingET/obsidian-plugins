import { runInNewContext } from "node:vm"
import { build } from "esbuild"
import { describe, expect, it } from "vitest"
import * as mastery from "../src/domain/mastery.js"
import fixture from "./fixtures/mastery-clock.json"

// CUI Kit AK10624, 058b41c: history-v1/mastery-clock.json (formatting only).
const replay = (core: typeof mastery, scenario: (typeof fixture.cases)[number]) => {
  let clock = core.createMasteryClock()
  for (const [index, step] of scenario.steps.entries()) {
    const input = { ...fixture.defaults, ...step.input } as mastery.MasteryInput
    const result = core.stepMastery(clock, input)
    clock = result.clock
    const actual = { hint: result.hint, ...core.masteryFor(clock, input.feature) }
    expect(actual, `${scenario.name}, step ${index + 1}`).toStrictEqual(step.expect)
  }
}

describe("ux.mastery.v1 | CUI clock", () => {
  it("includes all 48 steps in their independent cases", () => {
    expect(fixture.contract).toBe("ux-mastery-v1")
    expect(fixture.cases.map(({ steps }) => steps.length)).toEqual([21, 15, 12])
  })

  it.each(fixture.cases)("$name", (scenario) => replay(mastery, scenario))

  it("replays without imports, host, network, DOM, clock or storage", async () => {
    const entry = "src/domain/mastery.ts"
    const bundle = await build({
      entryPoints: [entry],
      platform: "neutral",
      target: "es2022",
      format: "iife",
      globalName: "mastery",
      bundle: true,
      metafile: true,
      write: false,
    })
    expect(Object.keys(bundle.metafile.inputs)).toEqual([entry])
    expect(bundle.metafile.inputs[entry]?.imports).toEqual([])

    // Fresh JS realm: no Node bindings, browser APIs, host globals or timers.
    // Remove the language's own wall-clock APIs as well.
    const isolated = runInNewContext(`${bundle.outputFiles[0]?.text}\nmastery`, {
      Date: undefined,
      Intl: undefined,
      Temporal: undefined,
    }) as typeof mastery
    for (const scenario of fixture.cases) replay(isolated, scenario)
  })
})
