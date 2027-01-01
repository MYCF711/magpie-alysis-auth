# Alysis Code 免费额度 for magpie

在 magpie 或 Agent2API 中登录 Alysis Code 账号，查看模型目录和额度。模型请求能否通过取决于上游授权。

> **免费套餐仅限 Alysis 官方程序使用。** 即使设备码登录成功、列表中能看到 GPT-6 Luna，也不代表第三方网关有权调用它。遇到下方的套餐限制 403，请在 Alysis Code 中使用模型，不必删除账号。

```text
免费额度      $0.5 / 月（自动 refill）
滚动上限      5 小时 $0.1 · 7 天 $0.2
目录示例      DeepSeek V4.1 Flash · GLM 5.3 Flash · GPT-6 Luna · Claude Haiku 5.5
上下文        1M
```

## 功能

- **一键登录**：读取本机 Alysis Code 的 `slk_` 凭证，不用在 magpie 里粘贴任何东西。
- **模型自动发现**：目录来自上游 `/models`（用该账号自己的 `slk_` key 查），上游新增模型不用等插件发版。
- **按协议分流**：DeepSeek / GLM 走 Chat Completions，GPT-6 Luna 走 Responses，Claude 走 Anthropic Messages —— 每种模型都用它原生的 API 形状。
- **额度卡片**：5 小时 / 7 天公平使用窗口 + 免费余额，读的是上游真实的 account-status。
- **429 原样交给 magpie**：上游容量忙时按 magpie 的账号路由换号或降级，插件不排队、不改写流式响应。
- **不需要本地中间层**：插件直接连 Alysis 上游网关，没有要另外启动的进程。

## 模型

**DeepSeek**（`deepseek-flash`）、**智谱 GLM**（`glm-5.3-flash`）、**OpenAI**（`gpt-6-luna`，Responses API）、**Anthropic**（`claude-haiku-5-5`，Messages API）。同一个模型只有一个名字，不做别名去重。

模型目录随账号与上游上下架变化，装好后以 magpie 里显示的为准；插件只保证四个发行商都有兜底条目。

## 签到

没有每日签到：Alysis 免费额度按月自动补充（`free_next_refill_at`），`checkin` 返回 `inactive`。

## 安装

magpie 桌面端的前置只有一件事：**在 Alysis Code 桌面端登录**（免费账号即可）。如果你是在 **Agent2API（Docker / 网页面板）** 里加载本插件，不需要容器里有 Alysis 客户端或浏览器，直接看下面的[「在 Agent2API（含 Docker）里登录」](#在-agent2api含-docker里登录)。

插件自己直连 Alysis 上游网关（每个账号用自己的 `slk_` key），**不需要 alysis2api、也不需要任何本地反代或中间进程**。

然后安装插件：

```bash
# npm（发布后）
magpie plugin add magpie-alysis-code

# 或从仓库源码（拿最新代码）
magpie plugin add github:MYCF711/magpie-alysis-auth
```

装好后在 magpie 的供应商列表点 **Alysis Code 免费额度** → 登录。桌面端两种方式，都不碰默认浏览器：

| 方式 | 做什么 | 打开浏览器？ |
| --- | --- | --- |
| **使用本机 Alysis Code 登录态**（默认） | 读 `%LOCALAPPDATA%\alysis\alysis\credentials.json` 里的 `slk_` key | 不打开 |
| **在隔离浏览器里登录**（备选） | 设备码 + 一次性 Chromium `user-data-dir` 打开 `/activate`，批准后拿 key，窗口关闭即删 profile | 只开隔离窗口，不复用日常浏览器的登录态 |

### 在 Agent2API（含 Docker）里登录

本插件是 magpie / OpenCode 风格的供应商脚本，Agent2API 通过 Bun 脚本宿主加载它。检测到 Agent2API 宿主环境后，登录方式会切换为：

| 方式 | 做什么 | 需要容器里有浏览器？ |
| --- | --- | --- |
| **在浏览器里登录**（默认） | 向 `/device-code` 申请设备码，把上游返回的批准链接（`verification_url_complete`）交给 Agent2API，由宿主在**你自己的浏览器**打开；插件只轮询 `/device-token` | 不需要 |
| **使用本机 Alysis Code 登录态** | 读挂载进来的 `credentials.json`（`ALYSIS_CONFIG_DIR` 或 `~/.alysis`） | 不需要 |

Agent2API 下不会出现「在隔离浏览器里登录」：网关容器里没有浏览器，也不需要为了登录去装一个。批准页地址以服务端返回的 `verification_url_complete` 为准（当前是 `https://alysisai.com/activate?code=...`）。

宿主环境检测靠 Agent2API 自己的环境变量（Docker 镜像与 Linux 服务安装都会设置）。如果检测不到，或想强制指定打开方式，可设置：

- `ALYSIS_LOGIN_BROWSER=external`：把批准链接交给宿主/用户浏览器（Docker、远程面板用这个）；
- `ALYSIS_LOGIN_BROWSER=isolated`：在网关机器上启动隔离 Chromium（magpie 桌面端默认）。

### 浏览器隔离（magpie 桌面端）

在 magpie 桌面端，插件绝不调用默认浏览器去打开登录页。备选方式用的是 `src/device-login.mjs` + `src/browser-login.mjs`：

- 启动参数带独立的 `--user-data-dir=%TEMP%\magpie-alysis-login-*`，没有用户日常浏览器的 Cookie / 扩展 / 同步；
- 用完立刻 `kill` 并删除整个临时 profile；
- 找不到 Chromium 内核浏览器时明确报错，不会退回默认浏览器；
- 设备码流程只在 https 上走，`device_code` 与 `slk_` key 不经过明文连接。

在 Agent2API 宿主下，批准页是由宿主交给用户自己的浏览器打开的（不是插件启动的浏览器）；这条路径不会在网关机器上创建 profile，也不依赖 Chromium。

### 命令行

```bash
magpie plugin list
# magpie-alysis-code  on
#   alysis (Alysis Code 免费额度, 6 models)  signed in as Alysis Code
```

## 常见问题

**装上了但模型列表是空的？**
先确认这个账号登录成功（供应商那一行显示 signed in；没登录时插件退回内置的静态模型）。登录靠读本机 Alysis Code 的登录态，桌面端没登录就会是空的。

**登录点了没反应 / 提示找不到本机凭证？**
magpie 桌面端的默认方式不弹浏览器，它读的是本机 Alysis Code 的登录态。确认 Alysis Code 已经登录（`alysis whoami` 能显示账号），再点一次；本机客户端没登录时，改用「在隔离浏览器里登录」。在 Agent2API / Docker 里请用「在浏览器里登录」：面板会给出批准链接并在你的浏览器打开，若浏览器拦截弹窗，复制面板上的链接手动打开即可。

**某个模型报 `model_not_allowed` / `Unknown hosted model`？**
这个模型不在你账号的可用目录里（免费层没有 DeepSeek V4 Pro）。换 `deepseek-flash` 或 `glm-5.3-flash`。

**报 403 `The free plan works in Alysis programs only, and this request came from another one`？**
这是套餐对调用程序的限制，不是登录过期的证据。请在 Alysis Code 中使用免费套餐。即使面板还附带“重新登录或删除账号”的通用建议，也无需为这条错误重登或删号。更新插件或更改 `User-Agent` 不能授予调用权限。

插件保留 HTTP 403，只把这条错误换成中文提示。其他 403 需按各自的错误内容排查。如果在官方 Alysis Code 中也收到同样的拒绝，请更新官方程序、重新登录，或联系 `products@alysisai.com`。

**一直 429 / 排队很久？**
免费层的 DeepSeek 与 GLM 容量池在高峰会满员。429 由 magpie 的账号路由处理（换号或降级），插件自己不排队重试；错峰（凌晨/清晨）成功率更高。额度不会因为 429 被扣（上游明确 `No generation was started or credits charged`）。

**卡片显示「额度未知」？**
上游 account-status 暂时不可用时会这样显示，不代表账号被封；先确认 Alysis Code 仍登录、网络（或代理）能连到 `vzigujbcjjmpntxhmyvr.supabase.co`。

## 参考源

| 来源 | 用了什么 |
| --- | --- |
| [magpie-plugin-scaffold](https://github.com/MYCF711/magpie-plugin-scaffold)（MIT） | 九钩子骨架、`src/quota.mjs`、`src/refresh-lock.mjs`、`src/usage-cache.mjs`、检查脚本与文档 |
| [magpie-ima-local-auth](https://github.com/MYCF711/magpie-ima-local-auth)（MIT） | 「读本机已登录客户端」的导入式登录形态 |
| [usemagpie.ai 插件文档](https://usemagpie.ai/docs/zh/plugins) | 钩子契约、`used` 作为路由输入、403/404 与 401 的语义区分 |

## 许可

MIT。版权与衍生说明见 [NOTICE.md](./NOTICE.md)。

> 更新记录：[CHANGELOG.md](./CHANGELOG.md)
