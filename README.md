# xwh-site

一个用 Go 写的小型静态站点生成器。它会读取 `content/` 里的 Markdown，生成可以部署到 GitHub Pages 的 `public/` 目录。

这个站点不是企业官网，也不是正式技术博客，更像一个个人空间：项目成长记录、学习笔记、错题和生活碎碎念都可以放进来。

## 本地使用

安装依赖：

```bash
go mod tidy
```

生成静态文件：

```bash
go run ./cmd/site generate
```

本地预览：

```bash
go run ./cmd/site serve
```

然后打开：

```text
http://localhost:8080
```

## 新增 note

在 `content/notes/` 下新增一个 `.md` 文件，例如：

```md
---
title: "MQ 里 consumer 到底是谁"
slug: "mq-consumer"
date: "2026-06-27"
type: "学习"
tags: ["MQ", "RabbitMQ", "后端"]
summary: "今天终于搞清楚 consumer 不是 MQ 里凭空冒出来的。"
---

正文写在这里。
```

必填字段：`title`、`slug`、`date`、`type`、`tags`、`summary`。

`type` 可以先用：`学习`、`错题`、`生活`。Notes 列表页支持用 `?type=学习` 这种方式筛选。

## 新增 project

在 `content/projects/` 下新增一个 `.md` 文件，例如：

```md
---
title: "reliable-webhook"
slug: "reliable-webhook"
description: "一个用 Go 写的可靠 Webhook 投递系统。"
repo: "https://github.com/xwh-01/reliable-webhook"
status: "持续改进中"
tech: ["Go", "MySQL", "Prometheus"]
date: "2026-06-27"
---

正文写在这里。
```

必填字段：`title`、`slug`、`description`、`repo`、`status`、`tech`、`date`。

## 目录

```text
cmd/site/              命令入口
internal/content/      Markdown 和 front matter 解析
internal/generator/    静态页面生成
internal/server/       本地预览服务器
content/               Markdown 内容
templates/             HTML 模板
static/                CSS 和 JS
public/                生成结果
```

## 部署到 GitHub Pages

仓库已经包含 `.github/workflows/deploy.yml`。

使用方式：

1. 把代码推送到 GitHub 仓库的 `main` 分支。
2. 打开仓库的 `Settings` -> `Pages`。
3. 在 `Build and deployment` 里选择 `GitHub Actions`。
4. 之后每次 push 到 `main`，Action 会执行 `go run ./cmd/site generate`，并把 `public/` 发布到 GitHub Pages。

## 生成的页面

- `/`
- `/projects/`
- `/projects/{slug}/`
- `/notes/`
- `/notes/{slug}/`
- `/about/`
