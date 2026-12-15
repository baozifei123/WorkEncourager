# AGENTS.md

> **演进优先原则**：本文件记录当前双代形态架构与防踩坑指引，**不是冻结开发的禁令**。当用户明确要求新功能、UI 重做或架构演进时，以用户当前需求为准直接推进并按需同步本文件；仅离线数据安全与计薪账本不回溯改写历史等核心业务底线不可擅自破坏。

## 项目概览

Windows 专用的离线桌面宠物 + 工时银行。通过 `GetLastInputInfo` 采样整机键鼠活跃时间，按薪资设置折算「今日赚到」的参考金额；不联网、无服务端。界面与注释以中文为主。

仓库同时包含两代形态：
1. **Tauri 2 现代桌面版 (`tauri-app/`, v2.0.1)**：Tauri v2 + Rust (`tauri-app/src-tauri/src/lib.rs`) + React 19 + TypeScript + Tailwind v4，提供透明桌宠窗口 (`PetWindow.tsx`)、主面板 (`MainPanel.tsx`)、成长/历史/设置页签、下班小票弹窗 (`ReceiptModal.tsx`)、多显示器 HiDPI 定位、快捷键与原生主题菜单。
2. **经典 HTA 单文件版（根目录）**：IE 内核 / ES5 + C# WinForms 透明桌宠 + 轻量输入采样器，运行时不依赖 Node.js（Node.js 仅用于测试和打包）。

## 常用命令

### Tauri 2 桌面版 (`tauri-app/`)
```bash
cd tauri-app && npm run dev          # Vite 前端开发服
cd tauri-app && npm run build        # tsc + vite build
cd tauri-app && npm run test         # vitest run（bankCore / theme 等单测）
cd tauri-app && npm run tauri:dev    # 启动 Tauri 桌面开发版
cd tauri-app && npm run tauri:build  # 打包 Tauri 桌面发布产物
```

### 经典 HTA 版（根目录）
- 源码运行（Windows）：`mshta "上班鼓励器.hta"`，或直接双击。需保证 `DesktopPet.cs` 与 `assets/` 和 HTA 同目录。
- 全部测试（Node.js 18+）：`node --test tests/*.test.js`
- 单个测试文件：`node --test tests/workbank.test.js`
- 按名称运行单个用例：`node --test --test-name-pattern "monthly totals" tests/workbank.test.js`
- 构建单文件 EXE：`node tools/build-exe.js`，输出 `dist/上班鼓励器.exe` 与 `.sha256`。依赖 Windows 自带 .NET Framework 4.x `csc.exe`；`dist/` 不入库。
- 构建 Windows 安装包：`node tools/build-installer.js`（可选 `--version X.Y.Z` / `--skip-exe`），自动先构建 EXE 再调用 Inno Setup 6（`ISCC.exe`）输出 `dist/上班鼓励器-Setup.exe` 与 `.sha256`。
- 构建后的 EXE 参数：`--help`、`--data`、`--import <path>`、`--data-dir <dir>`；数据目录也可用环境变量 `WORKENCOURAGER_DATA_DIR` 指定。

## 运行时架构

### Tauri 2 版 (`tauri-app/`)
- `tauri-app/src-tauri/src/lib.rs`：Rust 宿主后端，负责系统输入采样、托盘/原生菜单、多屏 HiDPI 桌宠窗口定位与持久化桥接。
- `tauri-app/src/lib/bankCore.ts`（含 `bankCore.test.ts`）：纯 TypeScript 业务核，与下方业务规则保持一致。
- `tauri-app/src/views/MainPanel.tsx` / `PetWindow.tsx`：主面板与透明桌宠双窗口；`src/components/` 包含 `GrowthTab.tsx`、`HistoryTab.tsx`、`SettingsTab.tsx`、`ReceiptModal.tsx` 及 `theme.ts`（含 `theme.test.ts`）。

### 经典 HTA 版（三进程协作，无原生编译步骤）
1. `上班鼓励器.hta` — 主界面与控制器，IE 内核 / ES5。
   - `<script id="bank-core">` 是纯业务逻辑：日金额、加班、月度汇总、周期范围、输入校验、休息提醒。不要在这里引入 DOM 或 ActiveX；`tests/workbank.test.js` 会把它单独放进 Node `vm` 执行。
   - 第二个 `<script>` 是 UI/控制器：渲染、设置、历史、导出、持久化和 PowerShell 桥接。`window.onload` 依次加载账本、启动桌宠，然后用 `setInterval(tick, 250)` 驱动采样与界面刷新。
   - HTA 通过 ActiveX（`Scripting.FileSystemObject`、`WScript.Shell`）读写文件和启动进程。
2. `DesktopPet.cs` — C# WinForms 透明桌宠。构建单文件 EXE 时由 `tools/build-exe.js` 预编译为原生 `DesktopPet.exe` 并随启动器释放；HTA 优先直启同目录 `DesktopPet.exe`，仅在源码运行且缺失预编译 EXE 时回退隐藏的 STA PowerShell + `Add-Type -Path` 路径。主要类：`WorkBankPet`（分层透明窗口、托盘、WTS 锁屏事件、点击路由、右键外观子菜单）、`PetNoticeBubble`（不抢焦点气泡）、`MiniInfoForm`（简要信息卡）。
3. `InputSampler.cs` — 轻量输入采样器，用 `GetLastInputInfo` 每秒把时间戳样本写入 `%TEMP%`；构建期预编译为原生 `InputSampler.exe` 随启动器释放，源码运行缺失时回退 PowerShell 采样进程。程序关闭、休眠或采样中断期间不补算。

HTA 与桌宠通过 `%TEMP%` 下的临时文件通信：HTA 写 `*.alive`、`*.state`、`*.control`、`*.notices`；桌宠写 `*.ready`、`*.beat`、`*.events`、`*.pos`。双方都有看门狗，避免主窗口定时器短暂停摆时互相误判。

## 数据持久化

- 账本为 `workbank.json`：源码运行时与 HTA 同目录；EXE 版在 `%LOCALAPPDATA%\上班鼓励器\`。
- 保存顺序：写 `.tmp` → 把现有主文件复制为 `.bak` → 把 `.tmp` 复制为主文件。主文件损坏时回退读取 `.bak`；两者都不可读时停止保存（`fatalStorage`），避免覆盖原数据。
- 账本包含薪资等敏感信息。运行时数据文件、`.bak`、`.tmp` 和 `assets/custom-character.png` 均已 gitignore。

## 单文件 EXE 打包（HTA 版）

- `tools/build-exe.js` 把 HTA、`DesktopPet.cs`、README、角色说明和所有皮肤帧作为 csc 资源嵌入，同时在构建期预编译原生 `DesktopPet.exe` 与 `InputSampler.exe`（`compiledEmbedded`）一并嵌入，计算 `BuildId`，再用 .NET Framework 编译器编译 `tools/Launcher.cs`。
- `tools/Launcher.cs` 把资源释放到 `%LOCALAPPDATA%\上班鼓励器`（或 `--data-dir` / `WORKENCOURAGER_DATA_DIR`），用命名互斥量保证单实例，可选导入旧账本，最后调用 `mshta.exe`。
- 新增任何运行时素材时，必须同时加入 `tools/build-exe.js` 的 `embedded`（或 `compiledEmbedded`）数组和 `tools/Launcher.cs` 的 `ResourceMap`；`tests/launcher.test.js` 会检查两份清单同步，并检查 HTA/桌宠引用的素材都已嵌入。

## 素材与皮肤

- 默认桌宠帧：`assets/whale-*.png`；内置皮肤：`assets/skins/warm-assistant/`、`assets/skins/armored-whale/`，每套 8 个 600×800 RGBA 姿态。
- `tools/generate-pet-skins.cs` 只做裁切、透明边界处理、等比缩放和底部对齐；素材来源与授权记录在 `assets/character-design.md`。
- 自定义图片：`assets/custom-character.png`（gitignore，静态姿态）。

## 必须保持的业务规则

- 今日赚到 = `min(活跃时长, 当天计划工时) × 当天时薪`；加班只记时间，不增加金额。
- 工时模式（`hours`）：`时薪 = 月薪 ÷ 月计划工时`；计薪日模式（`days`）：`时薪 = 月薪 ÷ 本月计薪天数 ÷ 当天计划工时`。
- 每日记录保存自己的 `hourlyRate`、`dayHours`、`paidDays`、`calculationMode` 快照；修改设置不得回溯改写历史日期。
- 月度金额是各日已保存金额之和；未配置的月份不得臆造时薪（测试断言返回 `null`）。
- 手动补记是独立备注，不计入活跃工时、金额或加班。

## 测试结构

- `tauri-app`：`cd tauri-app && npm run test`（Vitest，覆盖 `bankCore.test.ts` 与 `theme.test.ts`）。
- 根目录 HTA 版：`node --test tests/*.test.js`（当前 100 个用例；原生 C# 用例在非 Windows 或找不到 `csc.exe` 时跳过）。
  - `tests/workbank.test.js` 直接执行 `#bank-core`；`tests/hta-runtime.test.js` 把 HTA 的两个脚本放进带假 DOM/ActiveX 的 `vm` 上下文，并断言恰好有两个 `<script>` 块——新增第三个脚本块会让它失败。
  - `tests/pet-native.test.js` 和 `tests/launcher.test.js` 的原生用例会在 Windows 上调用 .NET Framework 编译器编译并运行 C#。
  - `tests/pet-assets.test.js` 检查 PNG 尺寸/透明通道，以及所有运行时素材是否都已嵌入。

## OpenSpec

仓库使用 OpenSpec（`openspec/config.yaml`，schema 为 `spec-driven`）。变更提案在 `openspec/changes/<change>/`，主规格在 `openspec/specs/`；可配合 `/opsx:*` 命令或 `openspec` CLI 使用。
