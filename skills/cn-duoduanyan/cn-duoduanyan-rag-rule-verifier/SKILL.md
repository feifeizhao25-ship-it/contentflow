---
name: cn-duoduanyan-rag-rule-verifier
title: 法规与平台规则句级溯源
version: 2.0.0
layer: L1
product: 多端燕
review_status: 待审核
reviewer: ""
status: pending_review
---

# 法规与平台规则句级溯源（`cn-duoduanyan-rag-rule-verifier`）

- **层级**：`L1`
- **所属产品**：多端燕
- **审核状态**：待审核（未经人工复核不得自动上线替代生产策略）

## 核心规范

- **检索集合**：`cn_regulations`（网信办/市监局法规）、`platform_rules`（微信/视频号/小红书/抖音/B站/知乎/快手/百家号）、`growth_playbooks`（改写/SEO/复盘方法论）。
- **硬约束**：每条合规拦截提示必须附带准确法规/平台规则条款名称、文号与官方链接，拒绝模糊“可能违规”恐吓。
