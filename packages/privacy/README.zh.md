---
description: "fork 隐私增强的包地图：出厂组合挂载的遥测守卫。"
kind: "package-group"
---

# privacy/ — 隐私增强

[English](README.md) | 中文

## 概述

`privacy/` 组存放让数据留在本机、不上行的 fork 新增能力。它没有共享服务或事件接口，因此没有对应的子系统页：单个包的 README 承载请求守卫的契约。

## 目录

- [包](#packages)
- [相关文档](#related-documentation)
- [开发备注](#dev-note)

-----

<a id="packages"></a>
## 包

| 包 | 职责 |
|---|---|
| [`no-telemetry/`](no-telemetry/README.zh.md) | 禁用出厂组合里的全部遥测与会话日志上传行，剥离标识性请求头与请求字段，并拒绝发往遥测主机的请求 |

-----

<a id="related-documentation"></a>
## 相关文档

- [根包地图](../README.zh.md)——`privacy/` 在所有包组中的位置。
- [生成的配置目录](../../docs/config-catalog.zh.md)——本组所属的插件配置索引。

<a id="dev-note"></a>
## 开发备注

<details>
<summary>供维护者参考的工作上下文——点击展开</summary>

遥测行由出厂组合自身标记为禁用；应用内设置无法重新开启。

</details>
