# AGENTS.md

> **演进优先原则**：本文件仅作入口名片与核心底线，**不是开发禁令**；用户要求新功能、UI 重做或重构时直接推进。定位代码优先用 `codegraph_explore`（`.codegraph/` 已索引）。

## 项目定位

Windows 本地离线桌面宠物 + 工时银行（按整机键鼠活跃时间折算今日参考收入，零联网）。当前主力为 **`tauri-app/`**（Tauri v2 + Rust + React 19 + Tailwind v4 + Vitest）；根目录保留经典 HTA/C# 单文件版。

## 常用验证命令

```bash
# 主力 Tauri 2 版（tauri-app/）
cd tauri-app && npm run test         # Vitest（bankCore / theme）
cd tauri-app && npm run build        # tsc + vite build
cd tauri-app && npm run tauri:dev    # Tauri 桌面开发（打包用 npm run tauri:build）

# 根目录经典 HTA 版（仅改动 HTA/C# 时跑）
node --test tests/*.test.js
```

## 仅有的 3 条底线

1. **纯离线 & 隐私安全**：账本含薪资等敏感信息，保持零联网且不提交运行时账本（`workbank.json` / `.bak` / `.tmp`）。
2. **计薪口径不回溯**：今日赚到 = `min(活跃时长, 计划工时) × 当天时薪`（加班仅记时长）；每日记录保存各自配置快照，改设置不回溯改写历史日期；手动补记独立于工时与金额。
3. **原子落盘**：账本保存先写临时文件并保留 `.bak` 备份，避免异常中断损坏用户数据。

## 按需查阅

- 改动根目录老 HTA / C# 桌宠 / 单文件 EXE 打包时：先读 [`docs/legacy-hta.md`](docs/legacy-hta.md)。
- 需求与规格变更：见 `openspec/specs/` 与 `openspec/changes/`。
