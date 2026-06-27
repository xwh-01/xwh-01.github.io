---
title: "MQ 閲?consumer 鍒板簳鏄皝"
slug: "mq-consumer"
date: "2026-06-27"
type: "瀛︿範"
tags: ["MQ", "RabbitMQ", "鍚庣"]
summary: "今天终于搞清楚 consumer 不是 MQ 里凭空冒出来的，而是我的下游服务订阅 queue。"
image: "/static/images/mq-consumer-note.svg"
---

浠婂ぉ缁堜簬鎼炴竻妤氫簡锛?
consumer 涓嶆槸 MQ 鍐呴儴鍑┖鍐掑嚭鏉ョ殑涓滆タ锛岃€屾槸鎴戠殑涓嬫父鏈嶅姟鍘昏闃?queue銆?
瀹屾暣閾捐矾锛?
鐢熶骇鑰呮湇鍔?-> exchange
-> 鏍规嵁 binding 鍜?routing key 璺敱
-> queue
-> 涓嬫父鏈嶅姟浣滀负 consumer 璁㈤槄 queue
-> 澶勭悊鎴愬姛鍚?ack

涔嬪墠涓€鐩存妸 consumer 鎯虫垚 MQ 鑷繁鐨勪竴閮ㄥ垎锛屾墍浠ヨ秺鐪嬭秺涔便€傛崲鎴愨€滄垜鐨勭▼搴忓湪娑堣垂闃熷垪鈥濅箣鍚庡氨椤轰簡銆?
