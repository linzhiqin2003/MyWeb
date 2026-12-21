# Changelog

## 2026-12-21

### Changed — Blog 极简改版（OpenAI 极简画廊风）
- **博客列表页重构（`BlogListView.vue`）**：移除旧版暗紫星云 Hero、发光统计卡、文件夹墙、彩虹轮播、知识图谱与冗余明暗切换，定调纯白 OpenAI 极简画廊风；`/blog` 与 `/blog/:slug` 开放免登录公开浏览（`/blog/studio*` 写作台仍保持鉴权）；左栏补齐简介、带计数分类、标签、年份归档与官方 GitHub Octocat 图标，主区顶栏右侧显眼搜索入口（`搜索文章… ⌘K`），空态配极简黑白动态线稿插画，单篇文章时采用 12 列杂志头版分栏，多篇文章时展示 3 列精选画廊（含清洗摘要与阅读时长）及 1px 发丝线「最新文章」列表。
- **后端全文搜索升级（`backend/api/blog_search.py` + `GET /api/blog/posts/search/`）**：支持中英文混合多关键词与引号短语、AND 匹配自动降级 OR、标题/分类/标签/摘要/正文加权相关性排序、正文命中上下文片段提取与分页，草稿严格受 `X-Chef-Token` 隔离；前端 `BlogSearchModal.vue` 接入防抖 + `AbortController` 后端检索并安全高亮命中词。
- **文章阅读页重构（`BlogPostView.vue` + `BlogCoverArt.vue`）**：采用 OpenAI/Anthropic 居中大标题、宽幅黑白几何线描动态头图（一次性 architectural line-draw + 60fps 极缓轨道/浮移 GPU 动效，支持 `prefers-reduced-motion`）与桌面端三栏对称编辑版式（左侧吸顶实时 SVG 进度环/字数/元信息/复制链接/回到顶部、中央 680px 沉浸正文与菱形收尾印记、右侧交互式吸顶目录联动），修复吸顶标题与正文主标题重叠问题，补齐代码块一键复制、重复 `# H1` 剥离与摘要 Markdown 清洗（`blogFormat.js` + 单元测试），彻底去除全站「技术博客」单一限定文案与 emoji 残留。
- **新增本地博客 MCP 服务（`mcp-server/blog_mcp.py`）**：基于 FastMCP 实现 10 个扁平参数工具（文章增删改查、分类/标签自动创建与管理、图片/封面上传，自动 `X-Chef-Token` 登录与过期重登），凭据隔离在 `~/.config/myweb-blog-mcp/env`（`600` 权限），同步注册至 Antigravity、Claude Code 与 Codex；修复 `BlogPost.save()` 同名标题 slug 唯一冲突，备份并清空本地与线上旧博客数据。
- **定制全站 SVG Favicon（`frontend/public/favicon.svg`）**：替换原版通用 `L` 蓝点方块，按站点个人形象重绘无框钟形渔夫帽（标志性白缝线）+ 圆框眼镜 + 右镜塔罗古金星芒与微笑矢量图标，内置 `prefers-color-scheme` 深浅浏览器标签栏自动反色并更新缓存版本号至 `?v=3`。
- **登录页复古像素 OS 重构（`AuthView.vue`）**：移除旧版暗紫渐变卡片，改为 Classic Pixel OS（暖灰点阵桌面 + 经典菜单栏 + 像素快捷图标 + 可拖拽/可收起横纹标题栏登录窗 + 文件夹式登录/注册页签）；接入真实像素头像状态机（悬停/邮箱挥手、输密码闭眼回避、打字轻脉动、报错惊讶+像素震动、成功举手庆祝+星点特效、等宽打字机状态栏、开机线框展开动画与全视口自适应 Google 登录框）。

## 2026-12-13

### Added — ARCANA「星象启示」B+C 档 3D 过场演出与「烛下手记」3D 书页渲染
- **AI 等待期「星象启示」B+C 档 3D 过场与流式承接**：新增 `invocationScript.js`、`invocationEffects.js`、`InvocationCinema.vue`；常规牌阵运行 B 档三幕演出（守烛静焰、群牌升空 14–29 cm、三重黄铜星盘、真实牌间关系金丝、双螺旋星尘、LZQ 镜片闪光与落牌金色冲击波），凯尔特十字与 ≥3 张全大阿卡纳自动升级 C 档「星穹大典」（立体天球仪与星冠金弧）；后端 `narrator.py` 仅在初始 `diagnostics` NDJSON 包附带 `invocation.links`（不改规范文档与签名）；补齐 Living Hold 星辰悬停、首句就绪 160 ms「略过 ›」、稳定段落标签、独立 1.2 秒减少动态溶解与四处伴随演出（补牌、是非天平、每日浑天仪合相、烛下续谈）。
- **「烛下手记」直接渲染到 3D 弯曲书页**：移除右侧深色悬浮框，零新增 GLB 字节复用 `station-lectern.glb` 现有 `Codex` 曲面书页与 UV，新增 `journalBook3D.js`、`journalShaders.js`、`journalPainter.js`、`journalFraming.js`、`useJournalReader.js`、`JournalControls.vue`、`JournalFolio.vue`；支持左页目录/右页微缩牌阵正文渲染、0 新增绘制调用的物理 3D 卷页翻书与羊皮纸翻页声、Shader 悬停晕染（0 空闲纹理上传）、离席自动淡去隐私恢复拉丁星图、手机端单页近景镜头（390px 约 352px 宽、320px 约 283px 宽）以及手记直达「重温星象」零 AI 消耗重演。
- **「听问 · 凝神」提问等待过场动画**：填完问题等待模型生成追问期间，新增 LZQ 点头合目沉思 → 镜片微闪、绿绒十二宫星阵唤醒与问句金涟漪、7 支烛火静焰、牌堆呼吸微浮、柔推镜头、三拍递进低语、古金穿梭细线及「改写问题」随时退回，追问卡片交错渐入；危机/医疗安全提示保持即时优先不被遮盖。
- **「烛下手记」神秘手写占卜字体与羊皮纸烛光融合**：将书页字体从工整黑体/宋体升级为 `Ma Shan Zheng`（毛笔标题/印章）+ `Long Cang`（手写行楷问句与寄语）+ `LXGW WenKai TC`（文楷正文）+ `Cormorant Garamond`（复古衬线日期），按需加载当前页字形切片并保留楷体兜底；墨迹改用 `multiply` 渗入纸纹 + 线性空间 PBR 纸纤维透纹、哑光墨层与鎏金星纹烛光反射，微缩牌面叠加羊皮纸暖釉融入书页。
- **独立域名与默念模式修正**：上线 `tarot.lzqqq.org` 独立域名（Let's Encrypt 证书、`www.lzqqq.org/tarot*` 301 跳转与宿主感知路由），修正默念模式空泛结语与残留「来信」措辞。

### Added & Improved — ARCANA 塔罗占卜师 v3 规则重构、抽牌前梳理与 3D 场景精修
- **确定性 RWS 塔罗规则引擎与 78 牌视觉库**：新增 `backend/oracle/engine/` 与 `backend/oracle/knowledge/`（78 张牌逐张核验 RWS 原画锚点、12 牌阵语义图、元素生克、数字/宫廷共鸣、四态情景逆位、是非动作极性计分与问题分诊），根治旧版 51/53 牌位丢失、暴力截断、正位误提逆位、离线/在线每日牌哈希不一致等 13 项缺陷。
- **Schema v3 三层解读与 NDJSON 流式输出**：拆分翻牌视觉锚点、桌边电影字幕（含 2–3 张牌间金丝连线聚光）与独立长文手记；新增 `POST /api/tarot/divine-stream/` 与 `deploy/nginx.conf` 独立无缓冲规则，并迁移 `Reading.reading_document` JSONField + `revision` + 非空 `session_key` 唯一约束；Haiku 5.5 关闭外置推理搭配结构化计划，中位首字幕 1.32 秒。
- **抽牌前 1 轮轻梳理与「只在心里默念」**：新增 `POST /api/tarot/intake/` 与内嵌 `frame` 阶段——清晰问题零延迟直通（0.22 ms），模糊/猜心/敏感边界问题 1 轮轻梳理给 2 个一键采纳问法；支持留空「只在心里默念」，纯凭牌面与结构解牌、不猜隐私。
- **解后追问对话与独立 3D 实体补牌**：新增 `POST /api/tarot/followup/`（1–3 轮防跑题/防反复要保证续谈）与 `POST /api/tarot/clarify/`（余牌去重抽补牌，独立第 11 张 3D 牌体与金色丝线连回原牌，完整保留凯尔特十字 10 牌位，支持手记重演与长图/文本导出）。
- **3D 场景 P0 黑牌/黑场修复与四轮 Blender 5.2 PBR 精修**：深链直达站点前并行预载房间与本站 GLB；牌图下载期改用暖羊皮纸与黄铜角线占位并自动重试；四轮精修观星阁拱窗/石柱/穹顶吊灯、绿绒占卜桌十二星座刻线与熔蜡香炉、四站点黄铜器物与星图书台及 LZQ 服饰镜架细节（8 件 GLB 9.39 MB / 131,185 面，绘制次数降至 133/45，4× CPU 降速稳 60 FPS）。

## 2026-12-12

### Added — ARCANA · 林间观星阁 3D 空间塔罗游戏
- **全 3D 观星阁与 Blender PBR 资产**：建模并导出 8 件 GLB 资产（观星阁大厅、绿绒占卜桌、78 牌典藏柜、今日浑天仪、是非黄铜天平、手记讲台、金边牌体及 6 表情可动 3D 塔罗师 LZQ），通过 Vite `?url` 打包并新增 Nginx `.glb` MIME 与 gzip 压缩（8.37 MB → 4.64 MB）。
- **「先倾听，再立阵」全 3D 叙事选阵**：移除平面侧边栏与硬边框，改为全宽羽化电影帷幕；先由塔罗师倾听发问并按意图自动在绿绒桌面铺开推荐牌阵，支持 `< >` 实时变形切换、3×4 速览浮层与触控看牌位。
- **五幕神圣仪式与类 3A 视听细节**：启烛净场、径向 0 穿模星轨洗牌、契约抽牌连线、凯尔特十字侧滑避让翻牌、高度感知接触软阴影、±6 cm 安全侧移机位、闭幕推镜与「离席 >」退场、典藏抽屉水平抽牌与全套环境音效。
- **Claude Haiku 5.5 剧本神谕引擎**：切换 `/api/tarot/divine/` 默认主模型为 OpenRouter `anthropic/claude-haiku-5.5`（保留 DeepSeek 回退），支持 Schema v2 中文剧情感剧本、抽完即后台预生成与幂等 `/api/tarot/commit/` 落库。
- **部署安全加固**：为服务器 `deploy/deploy.sh` 前端构建增加 `NODE_OPTIONS="--max-old-space-size=768"` 内存上限，保护同机多服务稳定运行。

### Fixed — 移动端主页与 `/tarot` 首跳体验
- **异步拆出 Three.js 引擎**：`useTarotAtelier` 改为挂载后再动态导入 `atelierEngine.js`，`/tarot` 路由阻塞体积从 228.7 KB gz 降至 39.8 KB gz（-82.6%），手机点击「塔罗」后立即进入观星阁过场，不再在主页无反馈卡顿。
- **主页移动端交互与安全区修复**：修复 `PortfolioHomeView` 手机端点击人物时 `focusin` + `click` 双触发及 4 个模块分身飞出视口外的问题；顶栏链接扩大至 44px 触控区、舞台改用 `100dvh` + `safe-area-inset` 避免底栏被 iOS Safari 地址栏遮挡。
- **防旧缓存卡死**：为 `deploy/nginx.conf` 的 SPA 入口 HTML 增加 `Cache-Control: no-cache`，并为 Vue Router 增加动态分片加载失败自动刷新恢复。

### Added & Improved — 移动端全站点深度适配、三拍洗牌剧情、真实深夜 BGM 与典藏左置叙事
- **移动端全站点适配**：重构移动端星图典藏为「浏览 / 牌义」双态底板（单行横滑花色条 + 独立纵滑 3 列牌库，390px 列表高度 274px、320px 154px，彻底杜绝列表被压扁与无法滚动）；统一 `100dvh` 与安全区测量、修正 390px 总览牌扇左右越界、优化选牌/翻牌/解读（紧凑步进选择器 + 2×2 闭幕按钮）/今日/是非/手记（Schema v2 完整展示）全链路触摸体验。
- **5.40 秒三拍洗牌仪式剧情**：新增 `shuffleScript.js` 与羽化字幕带 `ShuffleCinema.vue`，同步 3D 烛火净场、物理双叠分牌再合拢、12 牌阵专属深夜台词与星轨流转，并支持右下角轻触「略过 ›」即时定阵。
- **真实无缝循环深夜 BGM**：母带制作公有领域 Erik Satie《Gnossienne No. 1》99.6 秒无缝交叉淡变版（`atelier-bgm.mp3`，1.39 MB），路由挂载即注册首次手势解锁、按 iOS `audioSession` 能力适配静音键播放与自动压低音量（洗牌/解读降为 0.16，其余恢复 0.42），`deploy/nginx.conf` 补充 `.mp3` 独立 `audio/mpeg` 与无压缩分片规则。
- **桌面端星图典藏左侧叙事布局**：将桌面端牌名、大阿卡纳/元素抬头、馆藏手记导语、光影牌义与无框「上一张 / 翻转细看 / 下一张」迁至左侧羽化栏，3D 卡牌正对典藏柜正中抽屉抽出旋转，右侧专注宽敞的 78 牌搜索目录。
