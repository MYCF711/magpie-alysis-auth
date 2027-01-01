import { stripHopHeaders } from "./request-rewrite.mjs"

// 只解释上游明确的套餐限制。403 本身不足以判断原因，更不能据此认定登录失效。
const PROGRAMS_ONLY = /^The free plan works in Alysis programs only(?:[.,]|$)/i
const HINT = "Alysis 免费套餐仅限官方程序使用。请在 Alysis Code 中使用该模型，无需重登或删除账号。"
const MAX_BYTES = 16 * 1024

// 只读副本，未匹配时宿主仍能读取原始错误。分块传输或解压后也受大小限制。
async function readSmallError(response) {
  const reader = response.clone().body.getReader()
  const bytes = new Uint8Array(MAX_BYTES)
  let size = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) return new TextDecoder().decode(bytes.subarray(0, size))
    if (size + value.byteLength > MAX_BYTES) {
      // tee 的取消可能等另一端读完；不能等它，否则宿主拿不到原响应。
      void reader.cancel().catch(() => {})
      return null
    }
    bytes.set(value, size)
    size += value.byteLength
  }
}

function explainJson(text) {
  const body = JSON.parse(text)
  if (typeof body === "string" && PROGRAMS_ONLY.test(body.trim())) return JSON.stringify(HINT)
  // 不在整个 JSON 中搜关键词，避免误判请求回显等非错误字段。
  const fields = [
    [body?.error, "message"],
    [body, "message"],
    [body, "error"],
    [body, "error_msg"],
    [body, "detail"],
  ]
  for (const [obj, key] of fields) {
    if (typeof obj?.[key] === "string" && PROGRAMS_ONLY.test(obj[key].trim())) {
      obj[key] = HINT
      return JSON.stringify(body)
    }
  }
  return null
}

export async function explainPlanError(response) {
  if (response.status !== 403 || !response.body) return response
  const type = response.headers.get("content-type")?.split(";")[0].trim().toLowerCase()
  if (type && type !== "text/plain" && type !== "application/json" && !type.endsWith("+json")) return response
  if (Number(response.headers.get("content-length")) > MAX_BYTES) return response

  try {
    const text = await readSmallError(response)
    if (!text) return response
    const plain = (!type || type === "text/plain") && PROGRAMS_ONLY.test(text.trim())
    const body = plain ? HINT : explainJson(text)
    if (!body) return response

    const headers = stripHopHeaders(response.headers)
    for (const name of ["transfer-encoding", "etag", "content-md5", "digest", "content-digest", "repr-digest"]) {
      headers.delete(name)
    }
    const mime = type || (plain ? "text/plain" : "application/json")
    headers.set("content-type", `${mime}; charset=utf-8`)
    return new Response(body, { status: response.status, statusText: response.statusText, headers })
  } catch {
    // 解析失败或正文不可复制时，不要用插件自己的错误覆盖上游响应。
    return response
  }
}
