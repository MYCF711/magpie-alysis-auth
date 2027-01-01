// tests/agent2api-login.test.mjs —— Agent2API（Docker / 网页面板）登录语义锁
//
// 锁三件事：
//   1. 宿主是 Agent2API 时，设备码方式返回用户浏览器可打开的 URL，opened: false；
//   2. 插件不启动本机浏览器，只在 callback 里轮询 device-token；
//   3. magpie 桌面端仍然走隔离 Chromium，opened: true，不碰默认浏览器。

import test from "node:test"
import assert from "node:assert/strict"

import { AlysisAuthPlugin } from "../index.mjs"
import { loginBrowserMode } from "../src/login-mode.mjs"

const AGENT2API_ENV = [
  "AGENT2API_PROXY_HOME",
  "AGENT2API_UI_DIR",
  "AGENT2API_HOST",
  "AGENT2API_BUN_PATH",
  "AGENT2API_PANEL_PORT",
  "AGENT2API_SELF_UPDATE",
  "ALYSIS_LOGIN_BROWSER",
]

function withEnv(values, fn) {
  const saved = Object.fromEntries(AGENT2API_ENV.map((name) => [name, process.env[name]]))
  for (const name of AGENT2API_ENV) delete process.env[name]
  Object.assign(process.env, values)
  return Promise.resolve(fn()).finally(() => {
    for (const name of AGENT2API_ENV) {
      if (saved[name] === undefined) delete process.env[name]
      else process.env[name] = saved[name]
    }
  })
}

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  })
}

test("loginBrowserMode：Agent2API 环境变量判定为 external，可用 ALYSIS_LOGIN_BROWSER 覆盖", () => {
  assert.equal(loginBrowserMode({}), "isolated")
  assert.equal(loginBrowserMode({ AGENT2API_PROXY_HOME: "/data" }), "external")
  assert.equal(loginBrowserMode({ AGENT2API_HOST: "0.0.0.0" }), "external")
  assert.equal(loginBrowserMode({ AGENT2API_PROXY_HOME: "/data", ALYSIS_LOGIN_BROWSER: "isolated" }), "isolated")
  assert.equal(loginBrowserMode({ ALYSIS_LOGIN_BROWSER: "external" }), "external")
})

test("Agent2API 宿主：设备码方式返回用户浏览器 URL，不启动本机浏览器，回调只轮询", async () => {
  const originalFetch = globalThis.fetch
  const calls = []
  globalThis.fetch = async (url, init) => {
    const text = String(url)
    calls.push(text)
    if (/\/device-code$/.test(text)) {
      const body = JSON.parse(String(init.body))
      assert.ok(body.installation_id)
      return jsonResponse({
        device_code: "dc-agent2api",
        user_code: "UC-9",
        verification_url: "https://alysisai.com/activate",
        verification_url_complete: "https://alysisai.com/activate?code=UC-9",
        interval: 0.005,
        expires_in: 900,
      })
    }
    if (/\/device-token$/.test(text)) return jsonResponse({ status: "approved", key: "slk_agent2api_test_key" })
    if (/\/account-status$/.test(text)) return jsonResponse({ display_name: "Tester" })
    throw new Error(`unexpected fetch: ${text}`)
  }
  try {
    await withEnv({ AGENT2API_PROXY_HOME: "/data" }, async () => {
      const plugin = await AlysisAuthPlugin({ client: {} })
      assert.equal(plugin.auth.methods.length, 2)
      const method = plugin.auth.methods[0]
      assert.match(method.label, /在浏览器里登录/)
      assert.equal(method.browserMode, "external")

      const flow = await method.authorize()
      assert.equal(flow.opened, false, "Agent2API 必须让宿主打开 URL")
      assert.equal(flow.url, "https://alysisai.com/activate?code=UC-9")
      assert.equal(flow.method, "auto")

      const result = await flow.callback()
      assert.equal(result.type, "success")
      assert.equal(result.access, "slk_agent2api_test_key")
      assert.equal(result.accountId, "Tester")
      assert.ok(calls.some((u) => /\/device-token$/.test(u)), "必须轮询 device-token")
      assert.ok(!calls.some((u) => /alysis(code|ai)\.com/.test(u)), "不得访问浏览器页面")
    })
  } finally {
    globalThis.fetch = originalFetch
  }
})

test("magpie 桌面端：仍以本机凭证为第一方式，设备码方式保持隔离浏览器 opened: true", async () => {
  await withEnv({}, async () => {
    const plugin = await AlysisAuthPlugin({ client: {} })
    assert.equal(plugin.auth.methods.length, 2)
    assert.match(plugin.auth.methods[0].label, /^Sign in with /)
    const flow = await plugin.auth.methods[1].authorize()
    assert.equal(flow.opened, true)
    assert.equal(flow.url, "https://alysisai.com/login?lang=auto")
  })
})

test("ALYSIS_LOGIN_BROWSER=external 可强制使用用户浏览器（即使不在 Agent2API 里）", async () => {
  await withEnv({ ALYSIS_LOGIN_BROWSER: "external" }, async () => {
    const plugin = await AlysisAuthPlugin({ client: {} })
    assert.match(plugin.auth.methods[0].label, /在浏览器里登录/)
  })
})
