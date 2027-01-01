import test from "node:test"
import assert from "node:assert/strict"

import { AlysisAuthPlugin } from "../index.mjs"

const message = "The free plan works in Alysis programs only, and this request came from another one. " +
  "Use Alysis Code to continue. If you see this in Alysis Code, update it, sign in again, or write to products@alysisai.com."
const auth = { type: "oauth", access: "offline-test" }

async function mockGateway(t) {
  const plugin = await AlysisAuthPlugin({ client: {} })
  const loader = await plugin.auth.loader(async () => auth, { id: "alysis" })
  let reply
  const gateway = t.mock.method(globalThis, "fetch", async () => reply)
  return async (response) => {
    reply = response
    const before = gateway.mock.callCount()
    const result = await loader.fetch(`${loader.baseURL}/responses`, { body: '{"model":"gpt-6-luna"}' })
    assert.equal(gateway.mock.callCount(), before + 1, "插件不应自动重试")
    return result
  }
}

test("loader：免费套餐限制仍为 403，只替换错误消息，保留上游错误码和请求 ID", async (t) => {
  const send = await mockGateway(t)
  const body = { type: "error", error: { type: "permission_error", code: "forbidden", message }, request_id: "req_1" }
  const res = await send(Response.json(body, {
    status: 403,
    statusText: "Forbidden",
    headers: { "x-request-id": "req_1", "content-length": "123", "content-encoding": "gzip", etag: '"old"' },
  }))
  assert.equal(res.status, 403)
  assert.equal(res.statusText, "Forbidden")
  assert.equal(res.headers.get("x-request-id"), "req_1")
  assert.match(res.headers.get("content-type"), /application\/json/)
  for (const name of ["content-length", "content-encoding", "etag"]) assert.equal(res.headers.has(name), false)
  const result = await res.json()
  assert.match(result.error.message, /免费套餐仅限.*Alysis Code/)
  assert.match(result.error.message, /无需.*重登.*删除账号/)
  assert.doesNotMatch(result.error.message, /sign in again/i)
  assert.deepEqual(result, { ...body, error: { ...body.error, message: result.error.message } })
})

test("loader：兼容顶层错误字段和纯文本，保持各自的响应格式", async (t) => {
  const send = await mockGateway(t)
  for (const key of ["message", "error", "error_msg", "detail"]) {
    const res = await send(Response.json({ [key]: message }, { status: 403 }))
    assert.match((await res.json())[key], /免费套餐仅限/)
  }
  const res = await send(new Response(message, { status: 403 }))
  assert.match(res.headers.get("content-type"), /text\/plain/)
  assert.match(await res.text(), /免费套餐仅限/)
  const jsonString = await send(Response.json(message, { status: 403 }))
  assert.match(await jsonString.json(), /免费套餐仅限/)
})

test("loader：分块返回的 problem+json 也能识别，保留多字节字段", async (t) => {
  const send = await mockGateway(t)
  const bytes = new TextEncoder().encode(JSON.stringify({ title: "拒绝", detail: message }))
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(bytes.slice(0, 11))
      controller.enqueue(bytes.slice(11, 50))
      controller.enqueue(bytes.slice(50))
      controller.close()
    },
  })
  const res = await send(new Response(stream, { status: 403, headers: { "content-type": "application/problem+json" } }))
  assert.match(res.headers.get("content-type"), /^application\/problem\+json/)
  const result = await res.json()
  assert.equal(result.title, "拒绝")
  assert.match(result.detail, /免费套餐仅限/)
})

test("loader：无关 403、非消息字段、损坏或过大的正文不误判，响应仍可读", async (t) => {
  const send = await mockGateway(t)
  for (const text of [
    '{"error":{"code":"model_not_allowed","message":"Unknown hosted model"}}',
    '{"error_code":"TM.00000001","error_msg":"网络繁忙，请稍后重试"}',
    JSON.stringify({ error: { message: "forbidden" }, other: message }),
    message, // 声明为 JSON 却未加引号
    `{"message":"${message}`,
    JSON.stringify({ message, padding: "x".repeat(65_536) }),
  ]) {
    const upstream = new Response(text, { status: 403, headers: { "content-type": "application/json" } })
    const res = await send(upstream)
    assert.equal(res, upstream)
    assert.equal(await res.text(), text)
  }
})

test("loader：其他状态及事件流不克隆、不读流，直接返回原 Response", async (t) => {
  const send = await mockGateway(t)
  for (const status of [200, 401, 429, 503, 403]) {
    const type = status === 200 || status === 403 ? "text/event-stream" : "application/json"
    const upstream = new Response(JSON.stringify({ message }), { status, headers: { "content-type": type } })
    const clone = t.mock.method(upstream, "clone")
    assert.equal(await send(upstream), upstream)
    assert.equal(clone.mock.callCount(), 0)
    assert.equal(upstream.bodyUsed, false)
  }
})

test("模型发现：套餐 403 回退静态目录，只有明确的 401 标记登录失效", async (t) => {
  const plugin = await AlysisAuthPlugin({ client: {} })
  const gateway = t.mock.method(globalThis, "fetch", async () => Response.json({ message }, { status: 403 }))
  const models = await plugin.provider.models({}, { auth })
  assert.ok(models["gpt-6-luna"])
  gateway.mock.mockImplementation(async () => new Response(null, { status: 401 }))
  await assert.rejects(plugin.provider.models({}, { auth }), { signIn: "expired" })
})
