---
title: 产品命名：文枢（Wenshu）（2026-12-11）
type: decision
tags: [品牌, 产品名, 文枢, Wenshu, 论文工作台]
created: 2026-12-11
updated: 2026-12-11
sources: []
status: active
---

# 产品命名：文枢（Wenshu）（2026-12-11）

## 背景（现状与约束）

- 根 `README.md` / `README.zh.md` 以 `# DeepSeek Harness` 作项目名，违反 [品牌素材使用规范](../../../BRAND_GUIDELINES.zh.md)：不得把完整商标用作项目名，可用「DSH」缩写或自有名描述生态关联。
- 仓库已有的命名家族是星域（`dsh-xingchen`）与其席位启明、天权、瑶光、天梁，语汇取自北斗与中国星官。
- 产品定位是论文工作台：阅读论文 → 跑实验 → 写作成稿。
- 仓库远程名为 `ReachForStar/dsh-studio`，账号展示名为「摘星」。

## 备选方案（各方案优劣）

| 方案 | 优点 | 缺点 |
| --- | --- | --- |
| **文枢（Wenshu）** | 「枢」是北斗第一星天枢，与星域家族同源；「文」直指论文与写作；两字合成「论文流程的枢纽」 | 与既有星名不重名，但需自查商标与域名占用 |
| 星槎（Xingcha） | 古典意象：乘槎上天河，喻研究之旅 | 「槎」字生僻、难输入；英文音译对外部用户不友好 |
| 文曲（Wenqu） | 中国星官中的文运之星，语义最直接 | 与早年「文曲星电子词典」品牌记忆冲突 |
| DSH Studio | 与仓库名一致；规范推荐的 DSH 缩写；零商标风险 | 不体现论文工作台定位，辨识度低 |

## 决策（选定方案）

- 产品名：**文枢（Wenshu）**。
- 定位副标题：**论文工作台（Paper Workbench）**。
- 品牌句：**文枢 —— 构建于 DSH 之上的论文工作台。**
- 落地范围：根 README 标题与首段、用户文档首页与指南首段、站点标题、客户端构建产品标题（`DSH_CLIENT_TITLE`）、侧边栏本地构建品牌回退。
- 不动：包名 `@deepseek-ai/dsh-*`、CLI `dsh`、槽键、会话格式与持久化路径。

## 理由（决策依据）

- 与既有星域语汇一致，不需要再造一套命名体系；「文枢」既是星名也是功能描述。
- 两字、易读、易输入，英文用拼音，避免 `Starraft` 与 StarCraft 一类既有英文词的读音冲突。
- 产品名不含「DeepSeek Harness」，合规；描述文字可用「构建于 DSH 之上」说明生态关系。
- 只改产品表面，不改包名与协议，避免升级指南与生态兼容负担。

## 后果（影响与后续）

- `scripts/client-build-environment.ts` 新增 `PRODUCT_TITLE = '文枢'`：本 fork 的默认构建与 `local` profile 嵌入该标题；`official` profile 仍为 `DeepSeek Harness`，不冒充官方产物。
- `SidebarRoot` 的本地构建品牌回退改为 `process.env.DSH_CLIENT_TITLE ?? t('brand.localBuild')`，与 `AppFrame` 的产品标题取值一致；`ui-brand-official` 在非 official 构建不占用品牌槽。
- 站点标题与文档首页标题改为文枢；`docs/user/index*.md`、`website/docs.ts` 与对应测试同步。
- 左上角仍使用 DSH 提供的鲸鱼标记作为本地构建回退图形；自定义品牌图形待单独设计与评审。
- **待核验**：商标（第 9/42 类）、`wenshu.app` / `wenshu.dev`、GitHub 组织与 npm scope 的占用情况尚未检索。联网搜索后端在本次会话未返回结果，不能据此判断可用性。
