# 伯恩主屋维护交接

## 2026-12-29｜0.8.25 顶栏头像占在名字气泡上 + 胶囊不压字

她真机看 0.8.24 后反馈气泡压着消息正文、叠法和 Muse 参照不一样，补充「你的是头像圆的占在气泡上」。改：头像 46px 沉进胶囊上沿 16px（`margin-top:-16px`+头像 `z-index:1`），胶囊加高圆润（padding 18px 20px 6px、字号 14），名字落在胶囊下半，两者一个整体悬挂件；顶栏磨砂 `::before` 实色段延到 76% 盖到胶囊下沿、渐隐只在胶囊下方（padding-bottom 2.5rem/margin-bottom -2rem），消息列表 pt-3→pt-6 顶部留白，静止顶部正文完整可见、滚动穿过是磨砂影子。其他元素未动。测试 `src/lib/chatHeaderIdentity.test.ts` 新增断言。**未经真机验证。**

## 2026-12-29｜0.8.24 顶栏中间头像名字 + 身体状态线进小天地 + 消息头像全去掉

她发 Muse 顶栏截图：身体状态那条线从聊天顶栏移到「他的小天地」（/settings/body-state，本来就有精力/困意条+状态话，这次补了暂停状态显示），顶栏上面留空；所有主题消息旁头像去掉（气泡/平铺/档案 archive/壳 shell/顾祁砚平铺 gq-flat/输入中，抬头只留名字，布丁/秋日/唱片抬头给头像留的 padding 在 index.css 收回）；顶栏中间挂圆形头像+名字胶囊（`.bw-chat-identity`，磨砂半透明 backdrop blur，点开进小天地），左右 ☰ / ⋯ 不变。消息气泡没动（消息区 backdrop-filter 有 iOS 糊字前车之鉴）。语音通话大头像、长图导出头像保留。测试 `src/lib/chatHeaderIdentity.test.ts`。**未经真机验证。**

## 2026-12-12｜0.8.12 历史窗口分段滑动（缓存命中）

0.8.0 已把 system 做稳、每轮变的内容放尾巴，但 `buildApiHistoryWindow` 是逐条滑窗：聊过 8200 token 后每轮最早几条被挤掉，历史开头每轮都变，前缀缓存只命中 system。现改为起点吸附到台阶：累计 token 每跨过预算 35%（≈2870）或条数每跨过 24 条才挪一次起点，其余轮次请求开头逐字不变。窗口在预算-35% 到预算之间浮动。测试在 contextCompression.test.ts。命中情况看设置 → API 的缓存读数。

## 2026-12-12｜0.8.11 右上角改顾祁砚式

她觉得顾祁砚的整齐：去掉铅笔胶囊，只留单个圆形 ⋯（`.bw-chat-more`，gpt 主题 42px 白圆与左边 ☰ 对称）。菜单 `.bw-chat-topmenu`（15rem）：顶部模型行（模型名 + 思考强度小字 + ›，点开 ModelConfigSheet）→ 一起听歌 / 他的日记 / 他的小天地 / 新对话 / 重命名对话 / 删除对话（后两项仅有会话时）；图标统一 ink/70，删除红色。

## 2026-12-12｜0.8.10 输入框图标对称

她嫌话筒小、通话键图标大。composer 内：话筒 21px、停止 17px，黑圆键里电话 15px、箭头 17px（圆键仍 36px）。右上角 ⋯ 菜单加：一起听歌（音乐开着且有歌→requestPlay 当前曲，出小浮窗；否则跳 /settings/appearance）、他的日记（/settings/diary）、他的小天地（/settings/body-state）。gpt 主题字体对齐官端：正文/她的气泡 17px 系统字（SF+苹方），行高 1.55/1.5、去字距，气泡子元素强制系统字；输入框占位不再用衬线斜体。

## 2026-12-12｜0.8.9 输入框改 GPT 同款单行胶囊（全部主题），模型挪到右上角 ⋯

她要输入框跟 ChatGPT 一样、全主题通用。Chat.tsx 底部 `.bw-chat-composer.bw-composer-gpt` 改成一行：左 ＋（SVG）、textarea flex-1（16px 防 iOS 放大）、话筒（无底色）、黑圆键（发送/通话/停止）。原模型 pill 删掉；顶栏右侧新增 `.bw-chat-topcaps` 胶囊（新对话铅笔 + ⋯，底色 var(--card-strong)），⋯ 弹 `.bw-chat-topmenu`，里面「模型 · 当前名」点开 ModelConfigSheet（portal，不受位置影响）。通用样式在 index.css 末尾，gpt 主题胶囊纯白。测试 `src/lib/gptComposer.test.ts`。**未经真机验证。**

## 2026-12-12｜0.8.8 新主题「ChatGPT 官端」(gpt)

她发 ChatGPT iOS 截图要简约仿官端。样式全在 `src/themeGpt.css`（main.tsx 紧跟 index.css 全局引入，变量也在里面）。纯白、正文 #0d0d0d 系统字 16px/1.75；助手不论聊天样式气泡/平铺都平铺、去头像名字行；她右侧 #f4f4f4 22px 圆角胶囊；对白只给极淡灰底；输入栏白底细边 28px 圆角，发送键黑；顶栏菜单键白色圆形。主题列表排在 Claude 官端后。测试 `src/lib/gptTheme.test.ts`。**未经真机验证。**

## 2026-12-08｜0.8.7 定时唤醒像真的醒来（移植顾祁砚 1.0.75）

她反馈顾祁砚那边定时唤醒的消息像客服；伯恩同一套。根因：主动消息都在服务器端拼提示词。① role-wake（仓库 mxu88945-lgtm/role-wake，三个 app 共用一台 worker，伯恩 roleId `burne-main`）：worker 只发一条 user 指令「请判断现在是否真的想主动找用户。想发就只写一两句」，没有 system；人设是 `roleWakeService.personaSummary()`（原卡+附加+预设+30 条长期记忆，**前 6000 字**），近况是 8 句、每句 260 字、**没有时间**；不知道她上一条是多久前、上次主动发的什么、回没回。② 推送服务 push.zhouweiweihome.top 的每天 N 条主动消息：提示词在那台 worker，代码不在仓库，改不到；`syncPushContext` 只给它 system 和无时间的 16 句。
改：`src/lib/wakePackage.ts`——`setWakeSnapshot(system, memory)`：Chat.tsx 在 `splitChatPrompt` 之后记下**逐字同一份**的稳定 system + 本轮召回（memory/people/crossRecall）；`buildWakePackage` → `{ v:2, system, history:[{role,text,ts,proactive?}] ≤40 句/≤24000 字, memory ≤8000, facts.userName }`（没快照就用原卡+附加指令）。`syncRoleWakeAfterChat` 多带 `wake` + `lastUserAt`（旧字段照旧）。**隐私变化**：现在最近 ≤40 句原文和完整稳定 system 会存进她自己的 role-wake worker KV。`isWakeSkipText`：role-wake / 推送收件箱里 [不发] 不进聊天。主聊天请求里他主动发的消息（`proactiveSource`）开头加 `〔12月8日 周二 09:30·你主动发的〕`（`tlProactiveMarker`，绝对时间不破坏缓存，`DAY_MARKER` 认这个后缀会剥掉照抄）。推送服务：`recentText` 改 `wakeTimedRecent`（每句带〔时间〕）、system 末尾加 `WAKE_PUSH_RULE`（看时间判断、禁客服腔、不复述；不给 [不发]）。worker 侧（醒来时的本轮背景：现在几点/她上一条多久前说了什么/上次主动找她回没回/可 [不发]/客服腔拦下）见 role-wake 仓库 `src/wake-prompt.mjs`，**要她自己 `cd role-wake && npx wrangler deploy`**；没部署前新字段被忽略、行为同以前。测试 `src/lib/wakePackage.test.ts`（同工作区有 role-wake 时和 worker 的 buildWakeMessages 对上）。**未经真机验证，worker 未部署。**

## 2026-12-07｜0.8.6 记忆时间标记（移植顾祁砚 1.0.72）

起因：顾祁砚那边她 12/6 早上闪到腰，12/7 傍晚他说成「早上闪到的地方」。伯恩同样：发给模型的历史没有时间、召回记忆只有「· [长期] 标题：内容」、连续性档案的原文没有日期、记忆管家的对话没时间。`src/lib/timeLabels.ts`（和惟境 v370 同一份纯函数，本机时区）。`MemoryItem.happenedAt?`（ISO）：`[记忆:]` 先把今天早上/昨晚/前天换成绝对日期（`tlAbsolutizeRelative`），happenedAt = 现在；记忆管家的对话每句前标 `[12月6日 周日 08:05]`，提示词要绝对日期 + 每条 `date`，在这 14 句日期范围（±1 天）内才收。`memoryDate(m)`（lib/memory.ts）：happenedAt → createdAt → Notion 同步来的没 happenedAt 标「日期未知」。召回行 `· [长期] [12月6日 周日·昨天] 标题：…`（prompt.memory 在本轮背景尾巴）；近况行改 `tlRecallTime`（绝对+星期+相对）；健康词补了 腰疼/腰痛/闪到/扭到/崴到/摔了/受伤。主聊天请求里她每天第一条消息开头加 `〔12月6日 周日 08:05〕`（只在请求副本、绝对时间、同一条每轮一样，缓存不受影响；stripTurnContext 会剥掉模型照抄的）。连续性档案原文每换一天标〔日期〕，SUMMARY_SYSTEM 加绝对日期要求；记忆时间线（rollingSummary）按发生日分组。固定的 `TIME_JUDGEMENT_RULE` 进 staticPrompts（稳定 system）。记忆库卡片右下角「📅 12月6日 · 改于 …」。没做：小手机 / 斗地主 / 剧场的记忆路径没加日期。测试 `src/lib/timeLabels.test.ts`。**未经真机验证。**

## 2026-12-06｜0.8.5 磨砂信笺：壁纸清楚、只有卡片后面磨砂（预糊壁纸兜底）+ 聊天背景实时预览

撤回 0.8.4 的壁纸强制 `blur(max(6px,…))`、`scale(1.06)` 和白纱：壁纸的模糊只跟「模糊」滑块走（`src/lib/chatWallpaper.ts` 的 `chatWallpaperStyle`，聊天页和预览共用；0 = 清晰）。滑块 11px 却看着清楚的原因（推断）：iOS WebKit 会丢掉没合成层的 position:fixed 元素上的 CSS filter（0.8.4 加了 transform 才糊出来，正好对上），所以壁纸层固定给 `translateZ(0)` + `-webkit-filter`。卡片磨砂不再依赖 backdrop-filter：`src/lib/frostFallback.ts` 把壁纸在 canvas 上糊一次（按显示宽 1/4 烘焙、盒式模糊 3 遍 ≈ 24px，按图缓存 blob URL），磨砂信笺 + 有背景图时在聊天壳上挂 `data-frost-fallback="on"` 和 `--fx-*`，信纸/Réponse/输入框把糊图按壁纸的屏幕绘制矩形贴成自己的背景（每卡 `--fx-x/--fx-y`，IntersectionObserver 只追可见卡，rAF 合并滚动/尺寸），白 .68（她的冷白 .68、输入框 .70），并关掉这些卡的 backdrop-filter；压暗/显影用渐变层复现。系统「降低透明度」时不启用。外观 → 聊天背景加了「当前主题 · 实时预览」（`src/components/settings/ChatBgPreview.tsx`，用聊天页同一套 class）。主题分组搬到 `src/lib/chatThemeSets.ts`。backdrop-filter 在她手机上失效的根因没坐实（CSS 里卡片和输入框的祖先没有 opacity/filter/mask/clip-path/will-change；最可能是 iOS 合成：卡片在加速滚动区里、壁纸是另一个 fixed 合成层）。**未经真机验证。**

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
