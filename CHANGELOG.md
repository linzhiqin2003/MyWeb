# Changelog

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
