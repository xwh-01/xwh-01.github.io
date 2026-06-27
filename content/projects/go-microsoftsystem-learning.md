---
title: "go-microsoftsystem-learning"
slug: "go-microsoftsystem-learning"
description: "用 Go 拆一个小型微服务系统，边写边补后端基础。"
repo: "https://github.com/xwh-01/go-microsoftsystem-learning"
status: "慢慢补"
tech: ["Go", "gRPC", "Docker", "PostgreSQL"]
date: "2026-06-26"
cover: "/static/images/go-microservice-cover.svg"
---

## 项目想练什么

这个项目主要不是为了做一个多完整的业务，而是想把后端常见的东西串起来：

- 服务拆分
- gRPC 调用
- 配置管理
- Docker 本地启动
- 基础测试

## 最近卡住的地方

服务一多，问题就不只是“代码能不能跑”。端口、环境变量、依赖启动顺序都会冒出来。

现在先把能跑通的链路保住，再一点点整理模块边界。

## 之后想加

- 更清楚的 README
- 服务健康检查
- 统一错误格式
- 一些集成测试
