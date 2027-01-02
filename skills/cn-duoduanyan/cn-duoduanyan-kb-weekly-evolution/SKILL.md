---
name: cn-duoduanyan-kb-weekly-evolution
title: 规则库与 Skills 周期自进化
version: 2.0.0
layer: L4
product: 多端燕
review_status: 待审核
reviewer: ""
status: pending_review
---

# 规则库与 Skills 周期自进化（`cn-duoduanyan-kb-weekly-evolution`）

- **层级**：`L4`
- **所属产品**：多端燕
- **审核状态**：待审核（未经人工复核不得自动上线替代生产策略）

## 核心规范

- **每周定时任务**：巡检 `cac.gov.cn`、`samr.gov.cn`、七大平台规则中心白名单更新 → 跑 50 条合规红队用例（暗广/极限词/未标AI/违规导流）→ 候选新规全部以 `review_status: "待审核"` 入库待人工确认发布。
