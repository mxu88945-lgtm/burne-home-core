# 伯恩主屋维护交接

## 2026-12-06｜0.8.4 磨砂信笺：壁纸图本身糊 + 白纱

真正的差别（惟境对照顾祁砚查到）：顾祁砚 `applyChatBg()` 把壁纸图本身 `blur(6px)` 再盖约 35% 白，所以 backdrop-filter 在 iPhone 上没渲染也是雾面；伯恩壁纸是清晰原图。磨砂信笺 + 设了聊天背景图时：`.chat-wallpaper-photo` 取 `blur(max(6px, 用户模糊))` + `scale(1.06)`（Chat.tsx 行内传 `--chat-bg-blur`），再铺 `.chat-wallpaper-veil` .3 白（只在磨砂信笺渲染）。无磨砂兜底和 `prefers-reduced-transparency: reduce` 统一 .92（信纸/Réponse/输入框）。每个 `@supports` 里加了 `/* autoprefixer: off */`。0.8.3 的 PWA 壁纸 absolute 已撤回（键盘开合会带着背景移），回到 index.css 的 fixed；聊天壳去 isolation 保留。浅灰信笺不动（哈希未变）。**未经真机验证。**

## 2026-12-06｜0.8.3 磨砂信笺真磨砂（她 iPhone：照片透得清清楚楚、输入框后字能读）

构建产物核对过：两段 `@supports` 都在、`-webkit-backdrop-filter` 在、层叠赢过 index.css 的 `.bw-chat-messages * { backdrop-filter:none }`；Chromium 渲染是磨砂的 → 问题在 iOS WebKit 合成。磨砂信笺下照顾祁砚的结构改：`.bw-chat-shell` 去掉 isolation（改 z-index:0），主屏 PWA 壁纸层改 absolute + 整屏高度（原来是 fixed）。数值：信纸 .7 白 + blur(24px) saturate(1.25)，她的 Réponse .7，输入框 .84（兜底 .9/.94）。回归 `src/lib/frostnoteBuiltCss.test.ts` 用 Vite 真构建这三张样式表再查。**未经真机验证**；还不行就把信纸/输入框改成 .9 实底，别再加 blur。

## 2026-12-06｜0.8.2 新主题「磨砂信笺」(frostnote)

浅灰信笺的副本 + 磨砂玻璃（移植顾祁砚 v1.0.71）。样式全在 `src/themeFrostnote.css`（Chat.tsx 紧跟 themeArchives.css 引入），变量与主题页预览在 `src/index.css`。**浅灰信笺不动**：`src/themeArchives.css` 的 sha256 钉在 `src/lib/frostnoteTheme.test.ts` 里，改它要同步改哈希。磨砂的 `@supports` 必须拆成 `-webkit-` 和不带前缀两段，别合成一个 `or`（autoprefixer 会删掉 -webkit- 那半，iOS 17 及以下就永远不磨砂）。

## 2026-12-06｜0.8.1 失败回复能重新生成 + Réponse 字靠右

••• 操作条里直接有「重新生成」（他的每条消息，编辑之后、更多之前）；「更多」浮层 portal 到 `#bw-app-shell`、以输入栏上沿为界放不下就朝上开（`moreMenuPlacement.ts`）；失败占位（`failed` 或以「（这条没接上：」开头）一律用 `isErrorPlaceholder()`（`src/lib/chatTransportError.ts`）挡在请求、连续性档案、召回、记忆提取之外——新加读历史的地方也要过它。报错文案走 `describeChatError()` 翻中文，原文存 `errorRaw` 小字显示。

## 2026-12-05｜0.8.0 提示词缓存友好

主聊天的 system 只放轮与轮不变的内容（原卡、自我卡、附加、连续性档案、固定标记规则）；本地时间、状态、记忆召回、日记、天气音乐、工具结果等进「本轮背景」尾巴，只在请求副本里接到她最新一条消息后面（`src/lib/promptTail.ts`）。以后往主聊天加新提示：固定规则进 `staticPrompts`，每轮会变的进 `ChatPromptParts` 的尾巴字段，别再 `system +=`。Claude 自动打 cache_control（`src/lib/promptCache.ts`），缓存读数在设置 → API 页。

## 2026-11-22｜锁屏也不断

主聊天新增可选的云端中继：设置 → 锁屏也不断。配置存于 `burne-local.relay`，不进入备份、云同步或诊断摘要；剧场、群聊和其他功能继续直连。中继失败会自动回退直连，回到前台会通过 `/result/:id` 恢复已完成的回复。

发布时同步 `src/lib/constants.ts` 的版本号与 `public/sw.js` 缓存名；不要提交 `dist/`，不要写入任何真实密钥。
