// tests/ua.test.mjs —— 出站 UA 锁
//
// 上游按 UA 认「是不是 Alysis 官方程序」：
//   · Chrome UA → 403 The free plan works in Alysis programs only
//   · magpie/<version> → 403 TM.00000001
// 官方 LLM 客户端逐字使用 alysis-code/0.1.0（见 AlysisCode/src/alysis_code/llm）。

import test from "node:test"
import assert from "node:assert/strict"

import { AlysisAuthPlugin } from "../index.mjs"
import { USER_AGENT } from "../src/context.mjs"

test("出站 UA 是 Alysis Code 官方程序 UA，不是 Chrome，也不是 magpie/<version>", () => {
  assert.equal(USER_AGENT, "alysis-code/0.1.0")
  assert.ok(!/^magpie\//i.test(USER_AGENT))
  assert.ok(!/Mozilla\/5\.0/.test(USER_AGENT))
})

test("loader 的请求头显式带官方 UA", async () => {
  const plugin = await AlysisAuthPlugin({ client: {} })
  const out = await plugin.auth.loader(async () => ({ access: "slk_test_key" }), { id: "alysis" })
  assert.equal(out.headers["user-agent"], "alysis-code/0.1.0")
})
