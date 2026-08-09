# New的笔记

一个本地写作、公开发布分离的个人知识站。公开首页使用可探索的乡间地图，四个入口分别通往笔记、项目、问题解决记录和资源中心；手机端另有明确的分区菜单，不需要依赖地图位置猜入口。

线上地址：[https://xwh-01.github.io/](https://xwh-01.github.io/)

## 数据边界

- `notebook/` 是本地私人数据，已被 Git 忽略。
- `content/public/notes.json` 是唯一受版本控制的公开文章源；文章图片保存在同目录的 `media/`。
- `data/site-content.json` 保存公开主页、项目、解法和资源。
- `dist/` 与 `github-pages-dist/` 都是可重建产物，不提交到 Git。
- GitHub Pages 只接收静态文件，不包含 `server.js`、MCP、本地笔记或写入 API。

构建不会再从私人目录临时决定线上内容。即使一台新机器没有本地 Notebook，也可以根据 Git 中的公开内容稳定复现网站。

## 本地运行

需要 Node.js 22.12 或更高版本。

```powershell
npm ci
npm start
```

打开 [http://127.0.0.1:4178/](http://127.0.0.1:4178/)。可以用 `PORT` 环境变量修改端口。

本地服务只监听回环地址。所有写入 API 还要求同源请求、JSON 内容类型和工作台请求标记；Markdown 在浏览器和静态构建阶段都会清理危险 HTML。

## 发布文章

1. 在本地写作台完成文章并标记为公开。
2. 运行 `npm run snapshot:public`，把已公开且未归档的文章及其引用图片写入 `content/public/`。
3. 为新文章确认一个稳定、可读的英文 `slug`。
4. 运行 `npm run ci`。
5. 提交并推送到 `main`。

快照命令不会用空列表覆盖已有公开文章。只有确定要撤下全部文章时，才显式运行：

```powershell
npm run snapshot:public -- --allow-empty
```

## 构建与部署

```powershell
npm run build
npm run build:pages
npm run validate
```

`npm run build` 会重建锁定版本的浏览器依赖，并以原子替换方式生成 `dist/`。`npm run build:pages` 会生成：

- 只读首页和前端资源
- 每篇文章独立的 `/notes/<slug>/` 静态页面
- `sitemap.xml`、`robots.txt`、manifest、favicon 和社交分享信息
- GitHub Pages 的 `404.html`

`.github/workflows/pages.yml` 会在每次相关内容推送后执行测试、构建、产物校验和 Pages 部署。仓库的 Pages Source 应设置为 GitHub Actions。

## 导航与阅读

- 分区地址使用 `#/notes`、`#/projects`、`#/solutions` 和 `#/resources`。
- 本地 SPA 文章地址使用稳定 slug，支持刷新、前进和后退。
- 线上文章卡直接进入可索引的静态文章页，复制地址即可得到文章级分享预览。
- 完整入场动画在同一会话的每个分区只播放一次，之后使用短转场。
- 系统开启“减少动态效果”时，角色和氛围动画会停止，转场会立即完成。

## 常用检查

```powershell
npm test
npm run build
npm run build:pages
npm run validate
npm audit
node --check public\app.js
node --check server.js
```

`npm run validate` 会检查公开内容结构、URL、运行时资产、浏览器依赖版本、构建文章数量、唯一 H1、canonical、sitemap 和 robots。

## 项目结构

- `content/`：受版本控制的公开文章
- `data/site-content.json`：公开站点资料
- `public/`：浏览器源码与压缩后的运行素材
- `server.js`、`lib/`：本地工作台 API 与核心逻辑
- `notebook/`：被忽略的本地私人笔记
- `mcp/`：仅通过标准输入输出运行的本地 Notebook MCP
- `scripts/`：快照、构建、浏览器依赖生成和验证
- `test/`：Node 单元与集成测试

素材来源与制作说明见 [ASSET_CREDITS.md](ASSET_CREDITS.md)。
