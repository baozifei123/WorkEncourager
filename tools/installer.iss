; 上班鼓励器 · 工时银行 Windows 安装包脚本（Inno Setup 6）
; 默认免管理员权限安装到当前用户目录，升级与卸载默认保留本地账本。

#ifndef AppVersion
  #define AppVersion "1.0.0"
#endif

#ifndef SourceExe
  #define SourceExe "..\dist\上班鼓励器.exe"
#endif

#ifndef SourceReadme
  #define SourceReadme "..\README.md"
#endif

#ifndef OutputDir
  #define OutputDir "..\dist"
#endif

#ifndef OutputBaseName
  #define OutputBaseName "上班鼓励器-Setup"
#endif

[Setup]
AppId={{B7D2C61A-3E91-4B6A-9D5E-8C2F1E04A9B3}
AppName=上班鼓励器
AppVersion={#AppVersion}
AppVerName=上班鼓励器 {#AppVersion}
AppPublisher=上班鼓励器 · 工时银行
DefaultDirName={autopf}\上班鼓励器
DefaultGroupName=上班鼓励器
AllowNoIcons=yes
DisableProgramGroupPage=yes
DisableWelcomePage=no
PrivilegesRequired=lowest
WizardStyle=modern
SetupIconFile=app.ico
UninstallDisplayIcon={app}\上班鼓励器.exe
UninstallDisplayName=上班鼓励器
Compression=lzma2/max
SolidCompression=yes
CloseApplications=yes
OutputDir={#OutputDir}
OutputBaseFilename={#OutputBaseName}

[Languages]
Name: "chinesesimplified"; MessagesFile: "compiler:Default.isl,ChineseSimplified.isl"

[Tasks]
Name: "desktopicon"; Description: "创建桌面快捷方式"; GroupDescription: "附加快捷方式："

[Files]
Source: "{#SourceExe}"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#SourceReadme}"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{autoprograms}\上班鼓励器\上班鼓励器"; Filename: "{app}\上班鼓励器.exe"
Name: "{autoprograms}\上班鼓励器\打开账本目录"; Filename: "{app}\上班鼓励器.exe"; Parameters: "--data"
Name: "{autoprograms}\上班鼓励器\卸载上班鼓励器"; Filename: "{uninstallexe}"
Name: "{autodesktop}\上班鼓励器"; Filename: "{app}\上班鼓励器.exe"; Tasks: desktopicon

[Run]
Filename: "{app}\上班鼓励器.exe"; Description: "立即启动 上班鼓励器"; Flags: nowait postinstall skipifsilent

[Code]
function IsWorkEncouragerRunning(): Boolean;
begin
  Result := FindWindowByWindowName('上班鼓励器 · 工时银行') <> 0;
end;

function InitializeSetup(): Boolean;
var
  Answer: Integer;
begin
  Result := True;
  while IsWorkEncouragerRunning() do
  begin
    Answer := MsgBox(
      '检测到「上班鼓励器」正在运行。' + #13#10 + #13#10 +
      '请先右键小鲸或系统托盘图标选择「退出工时银行」，然后点击「重试」继续安装。',
      mbConfirmation, MB_RETRYCANCEL);
    if Answer = IDCANCEL then
    begin
      Result := False;
      Exit;
    end;
  end;
end;

function InitializeUninstall(): Boolean;
var
  Answer: Integer;
begin
  Result := True;
  if UninstallSilent then Exit;
  while IsWorkEncouragerRunning() do
  begin
    Answer := MsgBox(
      '检测到「上班鼓励器」正在运行。' + #13#10 + #13#10 +
      '请先右键小鲸或系统托盘图标选择「退出工时银行」，然后点击「重试」继续卸载。',
      mbConfirmation, MB_RETRYCANCEL);
    if Answer = IDCANCEL then
    begin
      Result := False;
      Exit;
    end;
  end;
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
var
  DataDir: String;
  StartupShortcut: String;
begin
  if CurUninstallStep <> usPostUninstall then Exit;
  StartupShortcut := ExpandConstant('{userstartup}\WorkEncourager-WorkBank.lnk');
  if FileExists(StartupShortcut) then DeleteFile(StartupShortcut);
  if UninstallSilent then Exit;
  DataDir := ExpandConstant('{localappdata}\上班鼓励器');
  if DirExists(DataDir) then
  begin
    if MsgBox(
      '是否同时删除本地账本与程序数据目录？' + #13#10 +
      DataDir + #13#10 + #13#10 +
      '该目录包含 workbank.json 历史工时记录、备份和自定义桌宠图片。' + #13#10 +
      '如计划保留记录或日后重装，请选择「否」。',
      mbConfirmation, MB_YESNO or MB_DEFBUTTON2) = IDYES then
    begin
      DelTree(DataDir, True, True, True);
    end;
  end;
end;
