---
name: cn-duoduanyan-publish-risk-guard
title: 发布风控三态网关
version: 2.0.0
layer: L0
product: 多端燕
review_status: 待审核
reviewer: ""
status: pending_review
---

# 发布风控三态网关（`cn-duoduanyan-publish-risk-guard`）

- **层级**：`L0`
- **所属产品**：多端燕
- **审核状态**：待审核（未经人工复核不得自动上线替代生产策略）

## 核心规范

- **参考范式**：开源 `social-publisher` 三态网关 + 市场监管总局《广告法》与 2026《广告引证内容执法指南》。
- **输出三态**：
  - `block`：命中违法违禁、未标“广告”挂链、医疗/财经/教培越界承诺、无出处虚假“99%实测数据”、小红书站外微信号违规导流、字体/素材版权高危风险；逐句给出合规替换版本。
  - `delay`：同账号短时高频发稿触发平台防刷屏风险、多平台未错峰首发原创保护，建议延时发布窗口。
  - `allow`：合规与频率通过，进入**人工一键确认**终审态。
