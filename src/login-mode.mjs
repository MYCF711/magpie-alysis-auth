// src/login-mode.mjs —— 设备码批准页由谁打开
//
// 同一个插件会被两种宿主加载：
//   · magpie 桌面端：没有「宿主帮我开浏览器」的钩子，插件自己在隔离 Chromium 里打开
//     批准页（不碰默认浏览器，见 README「浏览器隔离」）。
//   · Agent2API 脚本宿主（Docker / 网页面板）：插件进程在网关机器上，通常没有浏览器；
//     宿主会读取 authorize() 返回的 url，交给用户自己的浏览器打开。
//
// 判定靠 Agent2API 自己的环境变量（Dockerfile / 服务端安装都会设置）；
// 也可以用 ALYSIS_LOGIN_BROWSER=external|isolated 显式覆盖。

const AGENT2API_ENV = [
  "AGENT2API_PROXY_HOME",
  "AGENT2API_UI_DIR",
  "AGENT2API_HOST",
  "AGENT2API_BUN_PATH",
  "AGENT2API_PANEL_PORT",
  "AGENT2API_SELF_UPDATE",
]

/** @returns {"external" | "isolated"} */
export function loginBrowserMode(env = process.env) {
  const forced = String(env.ALYSIS_LOGIN_BROWSER || "").trim().toLowerCase()
  if (forced === "external" || forced === "isolated") return forced
  return AGENT2API_ENV.some((name) => String(env[name] ?? "").trim()) ? "external" : "isolated"
}
