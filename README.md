# 友人帐 · 私人手记

一个本地优先、同时适合公开分享的个人知识站。首页保留可探索的二维日漫田园地图，猫咪老师与斑、三篠、丙、小狐狸分别通往：

- 笔记与文章
- 正在做的项目
- 问题解决记录
- Skills、Git 仓库与工具

点击角色或地点会播放归还名字式的纸页转场，再进入对应内容空间。首页会直接说明站点主题与内容范围，访客不需要先理解角色隐喻。

## 公开内容与私人写作

公开阅读和本地写作已经分开：

- 公开书架只读取标记为 `published` 的笔记。
- 新笔记和现有草稿默认不公开。
- 在“本地写作台”点击地球按钮，才会将文章加入公开书架；再次点击即可撤下。
- 公开文章使用独立的只读 API，未公开或已归档的笔记不会通过该入口返回。
- 项目、问题解决记录和资源书架由 `data/site-content.json` 维护，适合放经过挑选、愿意对外展示的内容。

站点名称、首页介绍、项目、解法和资源都可以在 `data/site-content.json` 中直接修改。第一篇示例文章位于 `notebook/notes/`，可以在写作台中继续编辑或撤下。

## Codex MCP

项目包含一个仅在本机运行的 `personal-notebook` MCP。它通过标准输入输出与 Codex 通信，不开放网络端口，也不会把笔记上传到第三方。

它为 Codex 提供：

- 查看概况、搜索笔记和读取 Markdown 正文
- 为多篇笔记准备有长度限制的总结材料
- 新建私人笔记、更新笔记并保存 Codex 总结
- 明确设置公开或撤下状态
- 重新生成只读公开快照

MCP 没有永久删除工具；Codex 创建的新笔记和总结默认都是私人草稿。运行 `npm run mcp` 可以单独启动它，正常情况下由 Codex 自动拉起。

在 Codex 中可以这样使用：

```text
使用 personal-notebook，整理最近一周的笔记，
总结核心观点、行动项和仍未解决的问题。
先把结果展示给我，不要直接保存或公开。
```

## GitHub Pages 只读发布

公开站点与本地工作台不是同一套权限：

1. 在本地写作台中完成文章。
2. 只有主动点亮“公开”的文章才会进入 `npm run build` 生成的 `dist/client/site-data.json`。
3. 把本项目推送到你的 GitHub 仓库。
4. 在仓库 `Settings → Pages → Build and deployment` 中选择 `GitHub Actions`。
5. `.github/workflows/pages.yml` 会把 `dist/client/` 转换成兼容用户站点或项目站点的只读版本并发布。

GitHub Pages 产物不包含 `server.js`、本机 Notebook、MCP、写作按钮或写入 API。访客只能阅读；更新内容仍然必须回到你的本机工作台完成。

本地重新生成公开快照：

```powershell
npm run build
npm run build:github-pages
```

首页采用六层结构：

1. 连续乡间背景层
2. 同源地点前景层
3. 四组透明角色层
4. 日光、风、云与萤火氛围层
5. 同时覆盖角色和地点的透明热点层
6. 仅在悬停或键盘聚焦时出现的名称木牌层

桌面视口完整呈现场景；手机视口保持页面本身无横向溢出，并允许在地图容器内部横向探索。系统开启“减少动态效果”时，呼吸、漂移和归名转场会停用或立即完成。

## 启动

```powershell
cd D:\codexdownloads\personal-notebook
npm start
```

打开 [http://127.0.0.1:4178/](http://127.0.0.1:4178/)。服务默认使用 `4178`；需要覆盖时仍可通过 `PORT` 环境变量指定。

## 本地数据

- `notebook/index.json`：笔记元数据索引
- `notebook/journal/`：日常手记 Markdown
- `notebook/notes/`：知识札记 Markdown
- `notebook/ideas/`：灵感与创作 Markdown
- `notebook/projects/`：项目行旅 Markdown
- `notebook/memories/`：生活档案 Markdown
- `notebook/ai/`：AI 协作 Markdown
- `notebook/inbox/`：快速记录
- `notebook/archive/`：可恢复归档
- `notebook/attachments/`：本地图片附件
- `notebook/exports/`：导出的 Markdown
- `data/site-content.json`：公开主页资料、项目、问题解决记录和资源

## 分享预览

`public/og.png` 是站点专用社交分享封面。服务会按当前访问地址生成绝对的 `og:image` 与 `twitter:image` 地址，便于链接在聊天工具和社交平台中正确显示预览。

首版没有批准任何外部项目、知识库、Skill、会话或书签目录，因此不会扫描这些内容。

## 验证

```powershell
node scripts\validate-workbench.mjs
npm test
node --check public\app.js
node --check server.js
```

Notebook 的永久删除要求先归档，再输入完整标题确认。Skill 的归档与永久删除仍沿用原工作台的保护规则，只允许用户在界面中选中具体项后手动确认。

## 素材

最终首页素材位于 `public/assets/ayakashi/generated/`：

- `natsume-map-background-v4.png`
- `natsume-landmarks-v4.png`
- `nyanko-madara-v4.png`
- `misuzu-v4.png`
- `hinoe-v4.png`
- `little-fox-v4.png`

生成原图和地点层归档在 `archive/imagegen/production/`，最终提示词保存在 `docs/imagegen-prompts/`，浏览器验收证据保存在 `docs/acceptance/`。旧角色图与早期地图集中保存在 `archive/legacy-public-assets/`，不会被本地服务公开或加载。来源和制作说明见 [ASSET_CREDITS.md](ASSET_CREDITS.md)。

## 项目结构

- `public/`：浏览器实际加载的前端、社交封面与最小运行时素材
- `server.js`、`lib/`：本地 API 和数据逻辑
- `notebook/`、`data/`：个人手记与工作台数据
- `scripts/`：扫描、验证及最终地点层构建脚本
- `docs/`：最终提示词和浏览器验收证据
- `archive/`：未引用的旧素材、生成中间稿与历史配置；可恢复但不参与运行
