# 经典 HTA / C# 版维护参考（Legacy）

> 按需查阅：本页记录根目录经典 HTA 单文件版（IE 内核 / ES5 + C# WinForms 透明桌宠 + 单文件 EXE 打包）的架构与约束；日常开发现代 Tauri 2 版（`tauri-app/`）时无需阅读本页。

## 常用命令
- 源码运行（Windows）：`mshta "上班鼓励器.hta"`（需保证 `DesktopPet.cs` 与 `assets/` 同目录）
- 全部测试：`node --test tests/*.test.js`（单文件 `node --test tests/workbank.test.js`）
- 构建单文件 EXE：`node tools/build-exe.js` → `dist/上班鼓励器.exe`（依赖 .NET 4.x `csc.exe`）
- 构建安装包：`node tools/build-installer.js`（调用 Inno Setup 6 `ISCC.exe`）
- EXE 参数：`--help`、`--data`、`--import <path>`、`--data-dir <dir>`；环境变量 `WORKENCOURAGER_DATA_DIR`

## 运行时架构（三进程协作）
1. `上班鼓励器.hta`（IE 内核 / ES5）：`<script id="bank-core">` 为纯业务逻辑（勿引入 DOM/ActiveX，由 `tests/workbank.test.js` 在 Node `vm` 单测）；第二个 `<script>` 为 UI/控制器（`tests/hta-runtime.test.js` 断言恰好有两个 `<script>` 块）。
2. `DesktopPet.cs`（C# WinForms 透明桌宠）与 `InputSampler.cs`（每秒采样 `GetLastInputInfo` 写 `%TEMP%`）：打包 EXE 时预编译为原生 `.exe` 随启动器释放；源码运行缺失时回退隐藏 PowerShell 路径。
3. 进程通信经 `%TEMP%` 临时文件（`*.alive`/`*.state`/`*.control`/`*.notices`/`*.ready`/`*.beat`/`*.events`/`*.pos`），双方带看门狗。

## 数据持久化、打包与素材
- 账本 `workbank.json`（源码同目录 / EXE 在 `%LOCALAPPDATA%\上班鼓励器\`），保存顺序 `.tmp` → `.bak` → 主文件，双损坏时进 `fatalStorage` 停写防覆写。
- 新增运行时素材须同步 `tools/build-exe.js` 的 `embedded`/`compiledEmbedded` 与 `tools/Launcher.cs` 的 `ResourceMap`（`tests/launcher.test.js` 校验同步）。
- 默认帧 `assets/whale-*.png`；内置皮肤 `assets/skins/{warm-assistant,armored-whale}/`（每套 8 个 600×800 RGBA）；`assets/custom-character.png` 已 gitignore。
