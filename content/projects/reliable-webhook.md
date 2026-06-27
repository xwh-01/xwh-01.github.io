---
title: "reliable-webhook"
slug: "reliable-webhook"
description: "一个用 Go 写的可靠 Webhook 投递系统。"
repo: "https://github.com/xwh-01/reliable-webhook"
status: "持续改进中"
tech: ["Go", "MySQL", "Prometheus"]
date: "2026-06-27"
cover: "/static/images/reliable-webhook-cover.svg"
---

## 为什么做

一开始只是想练 Go 后端，后来发现可靠投递这个方向能练到很多工程问题。

## 当前功能

- 事件幂等接收
- 失败重试
- 指数退避
- 死信状态
- 人工重放
- Prometheus 指标

## 遇到的问题

- 失败之后什么时候重试？
- 什么错误应该直接 dead？
- 重复投递怎么保证幂等？
- worker 挂了怎么恢复 running 状态？

## 下一步

- HMAC 签名
- 多租户
- Grafana 面板
