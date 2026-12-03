using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Drawing.Text;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Windows.Forms;

// 桌宠只读取工时窗口写入的展示状态，不直接读取本地账本文件。
public sealed class WorkBankPet : Form
{
    private const int GWL_EXSTYLE = -20;
    private const int WS_EX_LAYERED = 0x00080000;
    private const int WS_EX_TOOLWINDOW = 0x00000080;
    private const int SW_HIDE = 0;
    private const int SW_RESTORE = 9;
    private const int WM_CLOSE = 0x0010;
    private const int WM_WTSSESSION_CHANGE = 0x02B1;
    private const int WTS_SESSION_LOCK = 0x7;
    private const int WTS_SESSION_UNLOCK = 0x8;
    private const int GWL_STYLE = -16;
    private const int WS_SYSMENU = 0x00080000;
    private const int WS_MINIMIZEBOX = 0x00020000;
    private const int ULW_ALPHA = 2;
    private const byte AC_SRC_ALPHA = 1;
    private const uint WM_NULL = 0x0000;
    private const uint SMTO_BLOCK = 0x0001;
    private const uint SMTO_ABORTIFHUNG = 0x0002;
    /* 桌宠定时器每 200ms 一次。心跳文件超过 60 秒没更新才考虑退出；
       若自身定时器刚停摆过（系统卡顿），先给主窗口 10 秒恢复时间。 */
    private const double AliveTimeoutSeconds = 60;
    private const double StallGapSeconds = 5;
    private const double StallGraceSeconds = 10;
    private const int AliveMissingLimit = 5;
    private const uint MOVEFILE_REPLACE_EXISTING = 0x1;
    private const uint SWP_NOSIZE = 0x0001;
    private const uint SWP_NOMOVE = 0x0002;
    private const uint SWP_NOACTIVATE = 0x0010;
    private static readonly IntPtr HWND_TOPMOST = new IntPtr(-1);

    [StructLayout(LayoutKind.Sequential)]
    private struct NativePoint { public int X; public int Y; public NativePoint(int x, int y) { X = x; Y = y; } }
    [StructLayout(LayoutKind.Sequential)]
    private struct NativeSize { public int Width; public int Height; public NativeSize(int w, int h) { Width = w; Height = h; } }
    [StructLayout(LayoutKind.Sequential, Pack = 1)]
    private struct BlendFunction { public byte Operation; public byte Flags; public byte Alpha; public byte Format; }

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern IntPtr FindWindow(string className, string title);
    [DllImport("user32.dll")]
    private static extern bool IsWindow(IntPtr window);
    [DllImport("user32.dll")]
    private static extern bool IsIconic(IntPtr window);
    [DllImport("user32.dll")]
    private static extern bool IsWindowVisible(IntPtr window);
    [DllImport("user32.dll")]
    private static extern bool ShowWindow(IntPtr window, int command);
    [DllImport("user32.dll", SetLastError = true)]
    private static extern IntPtr SendMessageTimeout(IntPtr window, uint message, IntPtr wParam, IntPtr lParam,
        uint flags, uint timeout, out IntPtr result);
    [DllImport("user32.dll", SetLastError = true)]
    private static extern bool SetWindowPos(IntPtr window, IntPtr after, int x, int y, int width, int height, uint flags);
    [DllImport("user32.dll")]
    private static extern bool SetForegroundWindow(IntPtr window);
    [DllImport("user32.dll")]
    private static extern IntPtr GetForegroundWindow();
    [DllImport("kernel32.dll")]
    private static extern uint GetCurrentProcessId();
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern bool MoveFileEx(string existingFileName, string newFileName, uint flags);
    [DllImport("user32.dll")]
    private static extern uint GetWindowThreadProcessId(IntPtr window, out uint process);
    [DllImport("kernel32.dll")]
    private static extern uint GetCurrentThreadId();
    [DllImport("user32.dll")]
    private static extern bool AttachThreadInput(uint attach, uint attachTo, bool enabled);
    [DllImport("user32.dll")]
    private static extern bool BringWindowToTop(IntPtr window);
    [DllImport("user32.dll")]
    private static extern bool FlashWindow(IntPtr window, bool invert);
    [DllImport("user32.dll")]
    private static extern bool DestroyIcon(IntPtr icon);
    [DllImport("user32.dll", EntryPoint = "GetWindowLongW")]
    private static extern int GetWindowLong(IntPtr window, int index);
    [DllImport("user32.dll", EntryPoint = "SetWindowLongW")]
    private static extern int SetWindowLong(IntPtr window, int index, int value);
    [DllImport("user32.dll")]
    private static extern bool PostMessage(IntPtr window, int message, IntPtr wParam, IntPtr lParam);
    [DllImport("user32.dll")]
    private static extern bool SetProcessDPIAware();
    [DllImport("wtsapi32.dll", SetLastError = true)]
    private static extern bool WTSRegisterSessionNotification(IntPtr window, int flags);
    [DllImport("wtsapi32.dll", SetLastError = true)]
    private static extern bool WTSUnRegisterSessionNotification(IntPtr window);
    [DllImport("user32.dll")]
    private static extern IntPtr GetDC(IntPtr window);
    [DllImport("user32.dll")]
    private static extern int ReleaseDC(IntPtr window, IntPtr dc);
    [DllImport("user32.dll", SetLastError = true)]
    private static extern bool UpdateLayeredWindow(IntPtr window, IntPtr screen, ref NativePoint destination,
        ref NativeSize size, IntPtr source, ref NativePoint sourcePoint, int colorKey, ref BlendFunction blend, int flags);
    [DllImport("gdi32.dll")]
    private static extern IntPtr CreateCompatibleDC(IntPtr dc);
    [DllImport("gdi32.dll")]
    private static extern bool DeleteDC(IntPtr dc);
    [DllImport("gdi32.dll")]
    private static extern IntPtr SelectObject(IntPtr dc, IntPtr item);
    [DllImport("gdi32.dll")]
    private static extern bool DeleteObject(IntPtr item);

    private readonly IntPtr parentWindow;
    private readonly string alivePath;
    private readonly string statePath;
    private readonly string beatPath;
    private readonly string readyPath;
    private readonly string controlPath;
    private readonly string noticeDirectory;
    private readonly string positionPath;
    private readonly string eventDirectory;
    private readonly string imageDirectory;
    private Bitmap normalFrame;
    private Bitmap blinkFrame;
    private Bitmap tiredFrame;
    private Bitmap waveFrame;
    private Bitmap celebrateFrame;
    private Bitmap workingFrame;
    private Bitmap sprintFrame;
    private Bitmap fightFrame;
    private Bitmap fightRaisedFrame;
    private string currentSkinId = "";
    private readonly Timer timer;
    private readonly ToolTip tooltip;
    private readonly PetNoticeBubble notificationBubble;
    private readonly ContextMenuStrip menu;
    private readonly ContextMenuStrip trayMenu;
    private readonly NotifyIcon trayIcon;
    private readonly Icon trayImage;
    private readonly ToolStripMenuItem trackingItem;
    private readonly ToolStripMenuItem pinItem;
    private readonly ToolStripMenuItem miniModeItem;
    private readonly ToolStripMenuItem miniAlwaysItem;
    private readonly ToolStripMenuItem miniHoverItem;
    private readonly ToolStripMenuItem miniOffItem;
    private readonly ToolStripMenuItem skinMenuItem;
    private readonly ToolStripMenuItem skinDefaultItem;
    private readonly ToolStripMenuItem skinWarmItem;
    private readonly ToolStripMenuItem skinArmoredItem;
    private readonly ToolStripMenuItem skinCustomItem;
    private readonly ToolStripMenuItem restSnoozeItem;
    private readonly MiniInfoForm mini;
    private string currentState = "unconfigured";
    private string currentTip = "";
    private string lockMode = "off";
    private string miniPreference = "off";
    private string lastTooltip = "";
    private bool sessionNotificationsRegistered;
    private bool sessionNotificationAttempted;
    private IntPtr sessionNotificationWindow = IntPtr.Zero;
    private bool isTracking;
    private bool restReminderPending;
    private bool panelVisible = true;
    private bool parentVisible;
    private int miniMode;
    private DateTime lastMiniHover = DateTime.MinValue;
    private int parentOriginalStyle;
    private bool parentControlsChanged;
    private string miniTheme = "deep";
    private string miniAmount = "¥ ****";
    private string miniDetail = "";
    private int miniPercent;
    private string shownFrame = "";
    private string currentPose = "";
    private DateTime fightAnimationStart = DateTime.MinValue;
    private bool motion = true;
    private bool dragging;
    private bool moved;
    private Point dragCursor;
    private Point dragWindow;
    private DateTime lastHeartbeat = DateTime.MinValue;
    private DateTime lastTickAt = DateTime.MinValue;
    private DateTime aliveGraceUntil = DateTime.MinValue;
    private int aliveMissingTicks;
    private DateTime pendingShow = DateTime.MinValue;
    private DateTime noticeVisibleUntil = DateTime.MinValue;
    private DateTime lastTopMostCheck = DateTime.MinValue;
    private DateTime topMostPausedUntil = DateTime.MinValue;
    private string lastBounds = "";
    private int tickCount;

    private WorkBankPet(IntPtr parent, string imageDirectory, string alive, string state, string beat,
        string ready, string control, string notices, string events, string positions, bool onTop, int initialX, int initialY)
    {
        parentWindow = parent;
        alivePath = alive;
        statePath = state;
        beatPath = beat;
        readyPath = ready;
        controlPath = control;
        noticeDirectory = notices;
        positionPath = positions;
        eventDirectory = events;
        this.imageDirectory = imageDirectory;
        SetPetSkin(SkinIdFromState(ReadStateText(statePath), File.Exists(Path.Combine(imageDirectory, "custom-character.png"))));

        FormBorderStyle = FormBorderStyle.None;
        ShowInTaskbar = false;
        StartPosition = FormStartPosition.Manual;
        Size = new Size(180, 240);
        Location = InitialLocation(initialX, initialY);
        TopMost = onTop;
        Text = "小鲸工时桌宠";
        AccessibleName = Text;

        menu = new ContextMenuStrip();
        menu.Items.Add("打开 / 收起工时卡片", null, delegate { TogglePanel(); });
        trackingItem = new ToolStripMenuItem("开始记录", null, delegate { ToggleTracking(); });
        menu.Items.Add(trackingItem);
        miniModeItem = new ToolStripMenuItem("简要信息卡显示模式");
        miniAlwaysItem = new ToolStripMenuItem("收起主卡时常显", null, delegate { QueueEvent("mini-mode|always"); });
        miniHoverItem = new ToolStripMenuItem("仅悬停时显示", null, delegate { QueueEvent("mini-mode|hover"); });
        miniOffItem = new ToolStripMenuItem("关闭（仍可从此菜单恢复）", null, delegate { QueueEvent("mini-mode|off"); });
        miniModeItem.DropDownItems.Add(miniAlwaysItem);
        miniModeItem.DropDownItems.Add(miniHoverItem);
        miniModeItem.DropDownItems.Add(miniOffItem);
        menu.Items.Add(miniModeItem);
        skinMenuItem = new ToolStripMenuItem("外观");
        skinDefaultItem = new ToolStripMenuItem("默认小鲸", null, delegate { QueueEvent("skin|default"); });
        skinWarmItem = new ToolStripMenuItem("暖色伪装", null, delegate { QueueEvent("skin|warm-assistant"); });
        skinArmoredItem = new ToolStripMenuItem("紫翼伪装", null, delegate { QueueEvent("skin|armored-whale"); });
        skinCustomItem = new ToolStripMenuItem("自定义图片（静态）", null, delegate { QueueEvent("skin|custom"); });
        skinMenuItem.DropDownItems.Add(skinDefaultItem);
        skinMenuItem.DropDownItems.Add(skinWarmItem);
        skinMenuItem.DropDownItems.Add(skinArmoredItem);
        skinMenuItem.DropDownItems.Add(skinCustomItem);
        menu.Items.Add(skinMenuItem);
        restSnoozeItem = new ToolStripMenuItem("休息提醒稍后 15 分钟（累计活跃）", null, delegate { QueueEvent("rest-snooze"); });
        menu.Items.Add(restSnoozeItem);
        menu.Opening += delegate { UpdateMiniModeMenu(); UpdateSkinMenu(); restSnoozeItem.Enabled = restReminderPending; };
        menu.Items.Add(new ToolStripSeparator());
        pinItem = new ToolStripMenuItem("小鲸窗口置顶", null, delegate { TogglePin(); });
        pinItem.Checked = onTop;
        menu.Items.Add(pinItem);
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add("退出工时银行", null, delegate { PostMessage(parentWindow, WM_CLOSE, IntPtr.Zero, IntPtr.Zero); });

        tooltip = new ToolTip();
        tooltip.ShowAlways = true;
        UpdateTooltip();
        notificationBubble = new PetNoticeBubble();
        mini = new MiniInfoForm(onTop);
        mini.OpenRequested += delegate { RequestShowPanel(); };
        mini.AmountRequested += delegate { QueueEvent("privacy"); };
        mini.ModeRequested += delegate { QueueEvent("mini-mode|" + (MiniInfoForm.NextVisibleMode(miniMode) == 2 ? "hover" : "always")); };
        mini.TrackingRequested += delegate { ToggleTracking(); };
        mini.MenuRequested += delegate { menu.Show(Cursor.Position); };
        timer = new Timer();
        timer.Interval = 200;
        timer.Tick += OnTick;

        trayMenu = new ContextMenuStrip();
        trayMenu.Items.Add("显示工时银行", null, delegate { RequestShowPanel(); });
        trayMenu.Items.Add("退出工时银行", null, delegate { PostMessage(parentWindow, WM_CLOSE, IntPtr.Zero, IntPtr.Zero); });
        trayImage = LoadTrayIcon(imageDirectory);
        trayIcon = new NotifyIcon();
        trayIcon.Icon = trayImage;
        trayIcon.Text = "上班鼓励器 · 工时银行";
        trayIcon.ContextMenuStrip = trayMenu;
        trayIcon.DoubleClick += delegate { RequestShowPanel(); };
        trayIcon.Visible = true;
    }

    protected override CreateParams CreateParams
    {
        get
        {
            CreateParams parameters = base.CreateParams;
            parameters.ExStyle |= WS_EX_LAYERED | WS_EX_TOOLWINDOW;
            return parameters;
        }
    }

    private static Icon LoadTrayIcon(string imageDirectory)
    {
        try
        {
            using (Bitmap image = new Bitmap(Path.Combine(imageDirectory, "whale-face.png")))
            using (Bitmap small = new Bitmap(image, 32, 32))
            {
                IntPtr handle = small.GetHicon();
                try { return (Icon)Icon.FromHandle(handle).Clone(); }
                finally { DestroyIcon(handle); }
            }
        }
        catch (ArgumentException) { }
        catch (OutOfMemoryException) { }
        catch (IOException) { }
        catch (UnauthorizedAccessException) { }
        return (Icon)SystemIcons.Application.Clone();
    }

    private static readonly string[] DefaultPoseFiles = {
        "whale-character.png", "whale-blink.png", "whale-tired.png", "whale-wave.png",
        "whale-celebrate.png", "whale-working.png", "whale-sprint.png", "whale-fight.png"
    };
    private static readonly string[] SkinPoseFiles = {
        "character.png", "blink.png", "tired.png", "wave.png",
        "celebrate.png", "working.png", "sprint.png", "fight.png"
    };

    internal static string NormalizePetSkinId(string skinId)
    {
        return skinId == "warm-assistant" || skinId == "armored-whale" || skinId == "custom" ? skinId : "default";
    }

    internal static string SkinIdFromState(string state, bool customAvailable)
    {
        if (!String.IsNullOrEmpty(state))
        {
            string[] values = state.Trim().Split('|');
            if (values.Length > 0 && values[values.Length - 1].StartsWith("skin=", StringComparison.Ordinal))
                return NormalizePetSkinId(values[values.Length - 1].Substring(5));
        }
        return customAvailable ? "custom" : "default";
    }

    private static string ReadStateText(string path)
    {
        try { return File.Exists(path) ? File.ReadAllText(path) : ""; }
        catch (IOException) { return ""; }
        catch (UnauthorizedAccessException) { return ""; }
    }

    private static string SkinFramePath(string imageDirectory, string skinId, int pose)
    {
        return skinId == "default"
            ? Path.Combine(imageDirectory, DefaultPoseFiles[pose])
            : Path.Combine(imageDirectory, "skins", skinId, SkinPoseFiles[pose]);
    }

    private static Bitmap TryLoadFrame(string path)
    {
        if (!File.Exists(path)) return null;
        try { return LoadFrame(path); }
        catch (ArgumentException) { return null; }
        catch (OutOfMemoryException) { return null; }
        catch (IOException) { return null; }
        catch (UnauthorizedAccessException) { return null; }
        catch (ExternalException) { return null; }
    }

    private static Bitmap CloneFrame(Bitmap source)
    {
        Bitmap clone = new Bitmap(source.Width, source.Height, PixelFormat.Format32bppPArgb);
        using (Graphics graphics = Graphics.FromImage(clone)) graphics.DrawImageUnscaled(source, 0, 0);
        return clone;
    }

    private static Bitmap EmptyFrame()
    {
        Bitmap frame = new Bitmap(180, 240, PixelFormat.Format32bppPArgb);
        using (Graphics graphics = Graphics.FromImage(frame)) graphics.Clear(Color.Transparent);
        return frame;
    }

    internal static Bitmap[] LoadSkinFrames(string imageDirectory, string skinId, out string resolvedSkinId)
    {
        string selected = NormalizePetSkinId(skinId);
        if (selected == "custom")
        {
            Bitmap custom = TryLoadFrame(Path.Combine(imageDirectory, "custom-character.png"));
            if (custom != null)
            {
                Bitmap[] staticFrames = new Bitmap[SkinPoseFiles.Length];
                staticFrames[0] = custom;
                for (int i = 1; i < staticFrames.Length; i++) staticFrames[i] = CloneFrame(custom);
                resolvedSkinId = "custom";
                return staticFrames;
            }
            selected = "default";
        }

        Bitmap idle = TryLoadFrame(SkinFramePath(imageDirectory, selected, 0));
        if (idle == null && selected != "default")
        {
            selected = "default";
            idle = TryLoadFrame(SkinFramePath(imageDirectory, selected, 0));
        }
        if (idle == null) idle = EmptyFrame();

        Bitmap[] frames = new Bitmap[SkinPoseFiles.Length];
        frames[0] = idle;
        for (int i = 1; i < frames.Length; i++)
        {
            Bitmap pose = TryLoadFrame(SkinFramePath(imageDirectory, selected, i));
            frames[i] = pose ?? CloneFrame(idle);
        }
        resolvedSkinId = selected;
        return frames;
    }

    private void SetPetSkin(string skinId)
    {
        string selected = NormalizePetSkinId(skinId);
        if (selected == currentSkinId) return;
        string resolved;
        Bitmap[] frames = LoadSkinFrames(imageDirectory, selected, out resolved);
        Bitmap raised = CreateRaisedFrame(frames[7]);
        Bitmap[] previous = { normalFrame, blinkFrame, tiredFrame, waveFrame, celebrateFrame, workingFrame, sprintFrame, fightFrame, fightRaisedFrame };
        normalFrame = frames[0];
        blinkFrame = frames[1];
        tiredFrame = frames[2];
        waveFrame = frames[3];
        celebrateFrame = frames[4];
        workingFrame = frames[5];
        sprintFrame = frames[6];
        fightFrame = frames[7];
        fightRaisedFrame = raised;
        currentSkinId = selected;
        shownFrame = "";
        for (int i = 0; i < previous.Length; i++) if (previous[i] != null) previous[i].Dispose();
    }

    private static Bitmap LoadFrame(string path)
    {
        using (Image image = Image.FromFile(path))
        {
            Bitmap frame = new Bitmap(180, 240, PixelFormat.Format32bppPArgb);
            using (Graphics graphics = Graphics.FromImage(frame))
            {
                graphics.Clear(Color.Transparent);
                graphics.SmoothingMode = SmoothingMode.AntiAlias;
                graphics.InterpolationMode = InterpolationMode.HighQualityBicubic;
                graphics.CompositingQuality = CompositingQuality.HighQuality;
                graphics.PixelOffsetMode = PixelOffsetMode.HighQuality;
                float scale = Math.Min((float)frame.Width / image.Width, (float)frame.Height / image.Height);
                int width = Math.Max(1, (int)Math.Round(image.Width * scale));
                int height = Math.Max(1, (int)Math.Round(image.Height * scale));
                graphics.DrawImage(image, new Rectangle((frame.Width - width) / 2, (frame.Height - height) / 2, width, height));
            }
            return frame;
        }
    }

    private static Bitmap CreateRaisedFrame(Bitmap frame)
    {
        Bitmap raised = new Bitmap(frame.Width, frame.Height, PixelFormat.Format32bppPArgb);
        using (Graphics graphics = Graphics.FromImage(raised))
        {
            graphics.Clear(Color.Transparent);
            graphics.DrawImageUnscaled(frame, 0, -3);
        }
        return raised;
    }

    private static Point InitialLocation(int x, int y)
    {
        if (x != Int32.MinValue && y != Int32.MinValue)
        {
            Rectangle area = new Rectangle(x, y, 180, 240);
            foreach (Screen screen in Screen.AllScreens)
            {
                Rectangle intersection = Rectangle.Intersect(area, screen.WorkingArea);
                if (intersection.Width >= 35 && intersection.Height >= 35) return new Point(x, y);
            }
        }
        Rectangle work = Screen.PrimaryScreen.WorkingArea;
        return new Point(Math.Max(work.Left, work.Right - 196), Math.Max(work.Top, work.Bottom - 256));
    }

    protected override void OnShown(EventArgs e)
    {
        base.OnShown(e);
        if (DrawFrame(normalFrame)) shownFrame = "normal";
        WriteFile(readyPath, "ready|" + parentWindow.ToInt64().ToString(CultureInfo.InvariantCulture));
        WriteHeartbeat();
        WritePosition(true);
        SetParentControls(false);
        parentVisible = IsWindowVisible(parentWindow) && !IsIconic(parentWindow);
        timer.Start();
    }

    private void SetParentControls(bool restore)
    {
        if (!IsWindow(parentWindow)) return;
        int style = GetWindowLong(parentWindow, GWL_STYLE);
        if (restore)
        {
            if (!parentControlsChanged) return;
            style |= parentOriginalStyle & (WS_SYSMENU | WS_MINIMIZEBOX);
            parentControlsChanged = false;
        }
        else
        {
            parentOriginalStyle = style;
            style &= ~(WS_SYSMENU | WS_MINIMIZEBOX);
            parentControlsChanged = true;
        }
        SetWindowLong(parentWindow, GWL_STYLE, style);
        SetWindowPos(parentWindow, IntPtr.Zero, 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0004 | 0x0010 | 0x0020);
    }

    private static void FocusParent(IntPtr window)
    {
        bool originallyTopmost = (GetWindowLong(window, GWL_EXSTYLE) & 8) != 0;
        if (!originallyTopmost) SetWindowPos(window, new IntPtr(-1), 0, 0, 0, 0, 0x0013);
        try
        {
            if (!SetForegroundWindow(window))
            {
                uint process;
                uint foregroundThread = GetWindowThreadProcessId(GetForegroundWindow(), out process);
                uint currentThread = GetCurrentThreadId();
                bool attached = foregroundThread != 0 && foregroundThread != currentThread && AttachThreadInput(currentThread, foregroundThread, true);
                try { BringWindowToTop(window); SetForegroundWindow(window); }
                finally { if (attached) AttachThreadInput(currentThread, foregroundThread, false); }
            }
        }
        finally
        {
            if (!originallyTopmost) SetWindowPos(window, new IntPtr(-2), 0, 0, 0, 0, 0x0013);
        }
        if (GetForegroundWindow() != window) FlashWindow(window, true);
    }

    private bool DrawFrame(Bitmap frame)
    {
        IntPtr screen = GetDC(IntPtr.Zero);
        IntPtr memory = screen != IntPtr.Zero ? CreateCompatibleDC(screen) : IntPtr.Zero;
        IntPtr bitmap = IntPtr.Zero;
        IntPtr previous = IntPtr.Zero;
        try
        {
            if (screen == IntPtr.Zero || memory == IntPtr.Zero) return false;
            bitmap = frame.GetHbitmap(Color.FromArgb(0));
            previous = SelectObject(memory, bitmap);
            NativePoint destination = new NativePoint(Left, Top);
            NativePoint source = new NativePoint(0, 0);
            NativeSize size = new NativeSize(frame.Width, frame.Height);
            BlendFunction blend = new BlendFunction();
            blend.Alpha = 255;
            blend.Format = AC_SRC_ALPHA;
            return UpdateLayeredWindow(Handle, screen, ref destination, ref size, memory, ref source, 0, ref blend, ULW_ALPHA);
        }
        catch (System.ComponentModel.Win32Exception) { return false; }
        catch (ExternalException) { return false; }
        finally
        {
            if (previous != IntPtr.Zero) SelectObject(memory, previous);
            if (bitmap != IntPtr.Zero) DeleteObject(bitmap);
            if (memory != IntPtr.Zero) DeleteDC(memory);
            if (screen != IntPtr.Zero) ReleaseDC(IntPtr.Zero, screen);
        }
    }

    private void OnTick(object sender, EventArgs e)
    {
        DateTime now = DateTime.UtcNow;
        TimeSpan sinceLastTick = lastTickAt == DateTime.MinValue ? TimeSpan.Zero : now - lastTickAt;
        lastTickAt = now;
        TimeSpan grace = AliveGrace(sinceLastTick);
        if (grace > TimeSpan.Zero) aliveGraceUntil = now + grace;
        if (!IsWindow(parentWindow)) { Close(); return; }
        if (!File.Exists(alivePath))
        {
            aliveMissingTicks++;
            if (ShouldCloseForMissingAlive(aliveMissingTicks)) { Close(); return; }
            return;
        }
        aliveMissingTicks = 0;
        try
        {
            /* 心跳过期时先确认主窗口是否还响应；模态对话框期间窗口仍在处理消息，不应误杀桌宠。 */
            DateTime aliveWriteUtc = File.GetLastWriteTimeUtc(alivePath);
            if (aliveWriteUtc.Year > 1601 && HeartbeatExpired(now, aliveWriteUtc, aliveGraceUntil) && !ParentResponsive())
            { Close(); return; }
            if (now < lastHeartbeat || (now - lastHeartbeat).TotalMilliseconds >= 1000) WriteHeartbeat();
            ReadState();
            SynchronizeParentVisibility();
            if (File.Exists(controlPath))
            {
                string command = File.ReadAllText(controlPath, Encoding.ASCII).Trim();
                File.Delete(controlPath);
                string[] parts = command.Split('|');
                if (parts[0] == "hide") HideParent();
                else if (parts[0] == "show")
                {
                    int x = 0, y = 0;
                    bool hasPoint = parts.Length >= 3 && Int32.TryParse(parts[1], out x) && Int32.TryParse(parts[2], out y);
                    ShowWindow(parentWindow, SW_RESTORE);
                    parentVisible = IsWindowVisible(parentWindow) && !IsIconic(parentWindow);
                    if (hasPoint) SetWindowPos(parentWindow, IntPtr.Zero, x, y, 0, 0, 0x0001 | 0x0004 | 0x0010);
                    FocusParent(parentWindow);
                    pendingShow = DateTime.MinValue;
                }
            }
            if (pendingShow != DateTime.MinValue && (DateTime.UtcNow - pendingShow).TotalMilliseconds > 1500)
            {
                pendingShow = DateTime.MinValue;
                ShowWindow(parentWindow, SW_RESTORE);
                parentVisible = IsWindowVisible(parentWindow) && !IsIconic(parentWindow);
                FocusParent(parentWindow);
            }
            Rectangle notificationPet = new Rectangle(Left, Top, Width, Height);
            Rectangle notificationWork = Screen.FromPoint(new Point(Left + Width / 2, Top + Height / 2)).WorkingArea;
            notificationBubble.UpdatePetBounds(notificationPet, notificationWork);
            notificationBubble.Expire(now);
            if (notificationBubble.CanShowNext(now) && now >= noticeVisibleUntil)
            {
                TryPresentNextNotice(noticeDirectory,
                    delegate(string message)
                    {
                        tooltip.Hide(this);
                        if (!notificationBubble.ShowMessage(message, notificationPet, notificationWork, DateTime.UtcNow)) return false;
                        topMostPausedUntil = notificationBubble.VisibleUntil.AddMilliseconds(500);
                        return true;
                    },
                    delegate(string message)
                    {
                        try
                        {
                            tooltip.Show(message, this, new Point(Width / 2, 12), 5000);
                            noticeVisibleUntil = DateTime.UtcNow.AddMilliseconds(5500);
                            topMostPausedUntil = noticeVisibleUntil;
                            return true;
                        }
                        catch (Exception) { return false; }
                    });
            }
            WritePosition(false);
            tickCount++;
            string pose = SelectFrame(currentState, panelVisible, miniPercent);
            if (pose != currentPose)
            {
                if (pose == "fight") fightAnimationStart = DateTime.UtcNow;
                currentPose = pose;
            }
            string wanted = pose;
            if (wanted == "fight" && FightFrameRaised(motion, (DateTime.UtcNow - fightAnimationStart).TotalMilliseconds)) wanted = "fight-raised";
            if (motion && wanted == "normal" && tickCount % 25 == 0) wanted = "blink";
            if (wanted != shownFrame)
            {
                if (DrawFrame(FrameForPose(wanted))) shownFrame = wanted;
            }
            UpdateMini();
            EnsureOnTop();
        }
        catch (IOException) { }
        catch (UnauthorizedAccessException) { }
        catch (System.ComponentModel.Win32Exception) { }
        catch (ExternalException) { }
    }

    internal void EnsureOnTop()
    {
        if (!TopMost || !Visible) return;
        DateTime now = DateTime.UtcNow;
        if (now < topMostPausedUntil) return;
        if (now >= lastTopMostCheck && (now - lastTopMostCheck).TotalMilliseconds < 1000) return;
        lastTopMostCheck = now;
        IntPtr foreground = GetForegroundWindow();
        if (foreground != IntPtr.Zero)
        {
            uint process;
            GetWindowThreadProcessId(foreground, out process);
            if (process == GetCurrentProcessId()) return;
        }
        SetWindowPos(Handle, HWND_TOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
        if (mini.Visible && mini.TopMost)
            SetWindowPos(mini.Handle, HWND_TOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
    }

    /* 桌宠定时器每 200ms 一次。心跳文件超过 60 秒没更新才考虑退出；
       若自身定时器刚停摆过（系统卡顿或时钟回拨），先给主窗口 10 秒恢复时间。 */
    public static TimeSpan AliveGrace(TimeSpan sinceLastTick)
    {
        return sinceLastTick.TotalSeconds > StallGapSeconds || sinceLastTick.TotalSeconds < -1
            ? TimeSpan.FromSeconds(StallGraceSeconds)
            : TimeSpan.Zero;
    }

    public static bool ShouldCloseForMissingAlive(int consecutiveMissingTicks)
    {
        return consecutiveMissingTicks >= AliveMissingLimit;
    }

    public static bool HeartbeatExpired(DateTime nowUtc, DateTime aliveWriteUtc, DateTime graceUntilUtc)
    {
        if (nowUtc < graceUntilUtc) return false;
        return (nowUtc - aliveWriteUtc).TotalSeconds > AliveTimeoutSeconds;
    }

    private bool ParentResponsive()
    {
        IntPtr result;
        return SendMessageTimeout(parentWindow, WM_NULL, IntPtr.Zero, IntPtr.Zero,
            SMTO_BLOCK | SMTO_ABORTIFHUNG, 2000, out result) != IntPtr.Zero;
    }

    internal Bitmap FrameForPose(string wanted)
    {
        if (wanted == "celebrate") return celebrateFrame;
        if (wanted == "fight") return fightFrame;
        if (wanted == "fight-raised") return fightRaisedFrame;
        if (wanted == "wave") return waveFrame;
        if (wanted == "working") return workingFrame;
        if (wanted == "sprint") return sprintFrame;
        if (wanted == "tired") return tiredFrame;
        if (wanted == "blink") return blinkFrame;
        return normalFrame;
    }

    public static string SelectFrame(string state, bool panelOpen, int percent)
    {
        if (panelOpen) return "wave";
        if (state == "celebrate") return "celebrate";
        if (state == "overtime") return "fight";
        if (state == "overtime-steady") return "working";
        if (state == "paused" || state == "idle") return "tired";
        if ((state == "active" || state == "urgent") && percent >= 90) return "sprint";
        if ((state == "active" || state == "urgent") && percent >= 50) return "working";
        return "normal";
    }

    public static bool FightFrameRaised(bool motion, double elapsedMilliseconds)
    {
        return motion && elapsedMilliseconds >= 0 && elapsedMilliseconds < 4000 &&
            (int)(elapsedMilliseconds / 400) % 2 == 1;
    }

    public static string ReadNotice(string path)
    {
        return File.ReadAllText(path, Encoding.Unicode).Trim();
    }

    public static string[] PendingNoticeFiles(string directory)
    {
        if (String.IsNullOrEmpty(directory) || !Directory.Exists(directory)) return new string[0];
        try
        {
            string[] paths = Directory.GetFiles(directory, "*.notice", SearchOption.TopDirectoryOnly);
            Array.Sort(paths, StringComparer.Ordinal);
            return paths;
        }
        catch (IOException) { return new string[0]; }
        catch (UnauthorizedAccessException) { return new string[0]; }
    }

    public static bool TryPresentNextNotice(string directory, Func<string, bool> present, Func<string, bool> fallback)
    {
        string[] paths = PendingNoticeFiles(directory);
        if (paths.Length == 0) return false;
        string message;
        try { message = NoticeMessage(ReadNotice(paths[0])); }
        catch (IOException) { return false; }
        catch (UnauthorizedAccessException) { return false; }

        bool displayed = false;
        try { if (present != null) displayed = present(message); }
        catch (Exception) { displayed = false; }
        if (!displayed)
        {
            try { if (fallback != null) displayed = fallback(message); }
            catch (Exception) { displayed = false; }
        }
        if (!displayed) return false;
        try { File.Delete(paths[0]); return true; }
        catch (IOException) { return false; }
        catch (UnauthorizedAccessException) { return false; }
    }

    public static void DeleteNoticeDirectory(string directory)
    {
        if (String.IsNullOrEmpty(directory)) return;
        try { if (Directory.Exists(directory)) Directory.Delete(directory, true); }
        catch (IOException) { }
        catch (UnauthorizedAccessException) { }
    }

    public static string NoticeMessage(string notice)
    {
        return notice.StartsWith("goal|", StringComparison.Ordinal) ? notice.Substring(5) :
            (notice == "hour" ? "又走过一个整点，活跃工时已记账。" :
            (notice == "rest" ? "已累计记录一段时间，喝水休息一下吧；右键菜单可稍后提醒。" : "请打开工时卡片查看提示。"));
    }

    private void UpdateMini()
    {
        if (panelVisible || miniMode == 0) { mini.HideCard(); lastMiniHover = DateTime.MinValue; return; }
        bool show = miniMode == 1;
        if (miniMode == 2)
        {
            Point cursor = Cursor.Position;
            if (Bounds.Contains(cursor) || (mini.Visible && mini.Bounds.Contains(cursor))) lastMiniHover = DateTime.UtcNow;
            show = lastMiniHover != DateTime.MinValue && (DateTime.UtcNow - lastMiniHover).TotalMilliseconds < 700;
        }
        Rectangle work = Screen.FromPoint(new Point(Left + Width / 2, Top + Height / 2)).WorkingArea;
        bool overtimeTimer = !String.IsNullOrEmpty(miniAmount) && miniAmount.StartsWith("+", StringComparison.Ordinal);
        mini.Present(miniTheme, miniAmount, miniDetail, StateLabel(), miniPercent, miniMode, isTracking, motion,
            MiniInfoForm.EffectiveHeatStage(currentState, miniPercent, isTracking, overtimeTimer), show,
            new Rectangle(Left, Top, Width, Height), work);
    }

    private void WritePosition(bool force)
    {
        if (String.IsNullOrEmpty(positionPath)) return;
        Rectangle work = Screen.FromPoint(new Point(Left + Width / 2, Top + Height / 2)).WorkingArea;
        string value = Left + "|" + Top + "|" + Width + "|" + Height + "|" +
            work.Left + "|" + work.Top + "|" + work.Right + "|" + work.Bottom;
        if (!force && value == lastBounds) return;
        if (WriteFileAtomic(positionPath, value)) lastBounds = value;
    }

    private void WriteHeartbeat()
    {
        long timestamp = (DateTime.UtcNow.Ticks - 621355968000000000L) / TimeSpan.TicksPerMillisecond;
        if (WriteFileAtomic(beatPath, timestamp.ToString(CultureInfo.InvariantCulture)))
            lastHeartbeat = DateTime.UtcNow;
    }

    private static string JoinTip(string[] values, int start)
    {
        int end = values.Length;
        if (end > start && values[end - 1].StartsWith("skin=", StringComparison.Ordinal)) end--;
        return end <= start ? "" : String.Join("|", values, start, end - start);
    }

    private void ReadState()
    {
        if (!File.Exists(statePath)) return;
        string[] values = File.ReadAllText(statePath).Trim().Split('|');
        if (values.Length < 2) return;
        string marker = values[values.Length - 1];
        if (marker.StartsWith("skin=", StringComparison.Ordinal)) SetPetSkin(marker.Substring(5));
        currentState = values[0];
        motion = values[1] != "0";
        isTracking = values.Length >= 3 ? values[2] == "1" : false;
        panelVisible = values.Length >= 4 ? values[3] == "1" : true;
        if (values.Length >= 10)
        {
            int parsed;
            miniPercent = Int32.TryParse(values[6], out parsed) ? Math.Max(0, Math.Min(100, parsed)) : 0;
            miniTheme = values[5] == "cream" ? "cream" : (values[5] == "glass" ? "glass" : "deep");
            miniAmount = values[7];
            miniDetail = values[8];
            if (values.Length >= 12 && (values[9] == "always" || values[9] == "hover" || values[9] == "off"))
            {
                miniPreference = values[9];
                miniMode = miniPreference == "always" ? 1 : (miniPreference == "hover" ? 2 : 0);
                ConfigureSessionNotifications(values[10]);
                if (values.Length >= 13 && (values[11] == "0" || values[11] == "1"))
                {
                    restReminderPending = values[11] == "1";
                    currentTip = JoinTip(values, 12);
                }
                else
                {
                    restReminderPending = false;
                    currentTip = JoinTip(values, 11);
                }
            }
            else
            {
                miniMode = values[4] == "2" ? 2 : (values[4] == "1" ? 1 : 0);
                miniPreference = miniMode == 2 ? "hover" : (miniMode == 1 ? "always" : "off");
                ConfigureSessionNotifications("off");
                currentTip = JoinTip(values, 9);
            }
        }
        else
        {
            miniMode = 0;
            miniPreference = "off";
            ConfigureSessionNotifications("off");
            currentTip = values.Length >= 5 ? JoinTip(values, 4) : "";
        }
        trackingItem.Text = currentState == "unconfigured" ? "设置并开始记录" : (isTracking ? "暂停记录" : "开始记录");
        UpdateTooltip();
    }

    private void UpdateMiniModeMenu()
    {
        miniModeItem.Text = "简要信息卡显示模式（" +
            (miniPreference == "always" ? "常显" : (miniPreference == "hover" ? "悬停" : "关闭")) + "）";
        miniAlwaysItem.Checked = miniPreference == "always";
        miniHoverItem.Checked = miniPreference == "hover";
        miniOffItem.Checked = miniPreference == "off";
    }

    private void UpdateSkinMenu()
    {
        string label = currentSkinId == "warm-assistant" ? "暖色伪装" :
            (currentSkinId == "armored-whale" ? "紫翼伪装" :
            (currentSkinId == "custom" ? "自定义图片" : "默认小鲸"));
        skinMenuItem.Text = "外观（" + label + "）";
        skinDefaultItem.Checked = currentSkinId == "default";
        skinWarmItem.Checked = currentSkinId == "warm-assistant";
        skinArmoredItem.Checked = currentSkinId == "armored-whale";
        skinCustomItem.Checked = currentSkinId == "custom";
        bool hasCustom = File.Exists(Path.Combine(imageDirectory, "custom-character.png"));
        skinCustomItem.Enabled = hasCustom;
        skinCustomItem.Text = hasCustom ? "自定义图片（静态）" : "自定义图片（未放置文件）";
    }

    private void UnregisterSessionNotifications()
    {
        if (sessionNotificationsRegistered && sessionNotificationWindow != IntPtr.Zero)
            WTSUnRegisterSessionNotification(sessionNotificationWindow);
        sessionNotificationsRegistered = false;
        sessionNotificationWindow = IntPtr.Zero;
    }

    private void ConfigureSessionNotifications(string requestedMode)
    {
        string mode = requestedMode == "manual" || requestedMode == "auto" ? requestedMode : "off";
        if (mode == lockMode && sessionNotificationAttempted) return;
        UnregisterSessionNotifications();
        lockMode = mode;
        sessionNotificationAttempted = true;
        if (mode == "off") return;
        IntPtr window = Handle;
        sessionNotificationsRegistered = WTSRegisterSessionNotification(window, 0);
        sessionNotificationWindow = sessionNotificationsRegistered ? window : IntPtr.Zero;
        QueueEvent(sessionNotificationsRegistered ? "session-ready|1" : "session-ready|0");
    }

    protected override void WndProc(ref Message message)
    {
        if (message.Msg == WM_WTSSESSION_CHANGE && sessionNotificationsRegistered)
        {
            string command = SessionChangeCommand(message.WParam.ToInt32());
            if (command != null) QueueEvent(command);
        }
        base.WndProc(ref message);
    }

    public static string SessionChangeCommand(int reason)
    {
        if (reason == WTS_SESSION_LOCK) return "session|locked";
        if (reason == WTS_SESSION_UNLOCK) return "session|unlocked";
        return null;
    }

    private string StateLabel()
    {
        return currentState == "error" ? "请查看卡片提示" : currentState == "unconfigured" ? "未设置" : currentState == "paused" ? "未开工" :
            currentState == "rest" ? "休息日" : currentState == "idle" ? "键鼠空闲" : (currentState == "overtime" || currentState == "overtime-steady") ? "加班中" :
            currentState == "urgent" ? "接近计划工时" : currentState == "celebrate" ? "收工快乐" :
            currentState == "waiting" ? "采样未就绪" : "上班中";
    }

    private void UpdateTooltip()
    {
        string label = StateLabel();
        string text = String.IsNullOrEmpty(currentTip) ? "小鲸 · " + label : currentTip;
        if (text == lastTooltip) return;
        lastTooltip = text;
        tooltip.SetToolTip(this, text + "\n单击打开或收起 · 拖动移动 · 右键菜单");
        AccessibleName = text;
    }

    private void HideParent()
    {
        pendingShow = DateTime.MinValue;
        ShowWindow(parentWindow, SW_HIDE);
        parentVisible = IsWindowVisible(parentWindow) && !IsIconic(parentWindow);
    }

    private void SynchronizeParentVisibility()
    {
        bool visible = IsWindowVisible(parentWindow) && !IsIconic(parentWindow);
        if (visible == parentVisible) return;
        parentVisible = visible;
        if (visible) QueueEvent("show");
        else
        {
            HideParent();
            QueueEvent("hide");
        }
    }

    private void RequestShowPanel()
    {
        if (!IsWindow(parentWindow)) return;
        mini.HideCard();
        // 由工时窗口算出贴边位置后再展开，避免先闪在旧位置。
        QueueEvent("show");
        pendingShow = DateTime.UtcNow;
    }

    private void TogglePanel()
    {
        if (!IsWindow(parentWindow)) return;
        if (IsWindowVisible(parentWindow) && !IsIconic(parentWindow))
        {
            QueueEvent("hide");
            HideParent();
        }
        else RequestShowPanel();
    }

    private void ToggleTracking()
    {
        if (currentState == "unconfigured") RequestShowPanel();
        QueueEvent("toggle");
    }

    private void TogglePin()
    {
        TopMost = !TopMost;
        mini.TopMost = TopMost;
        pinItem.Checked = TopMost;
        QueueEvent(TopMost ? "pin|1" : "pin|0");
    }

    private void QueueEvent(string command)
    {
        try
        {
            string name = DateTime.UtcNow.Ticks.ToString("D19", CultureInfo.InvariantCulture) + "-" + Guid.NewGuid().ToString("N") + ".evt";
            string path = Path.Combine(eventDirectory, name);
            File.WriteAllText(path + ".tmp", command, Encoding.ASCII);
            File.Move(path + ".tmp", path);
        }
        catch (IOException) { }
        catch (UnauthorizedAccessException) { }
    }

    protected override void OnMouseDown(MouseEventArgs e)
    {
        base.OnMouseDown(e);
        if (e.Button != MouseButtons.Left) return;
        dragging = true;
        moved = false;
        dragCursor = Cursor.Position;
        dragWindow = Location;
        Capture = true;
    }

    protected override void OnMouseMove(MouseEventArgs e)
    {
        base.OnMouseMove(e);
        if (!dragging) return;
        Point cursor = Cursor.Position;
        int dx = cursor.X - dragCursor.X, dy = cursor.Y - dragCursor.Y;
        if (Math.Abs(dx) > 4 || Math.Abs(dy) > 4) moved = true;
        if (!moved) return;
        Rectangle work = Screen.FromPoint(cursor).WorkingArea;
        int x = Math.Max(work.Left - Width + 40, Math.Min(dragWindow.X + dx, work.Right - 40));
        int y = Math.Max(work.Top, Math.Min(dragWindow.Y + dy, work.Bottom - 40));
        Location = new Point(x, y);
        UpdateMini();
    }

    protected override void OnMouseUp(MouseEventArgs e)
    {
        base.OnMouseUp(e);
        if (e.Button == MouseButtons.Right) { menu.Show(this, e.Location); return; }
        if (e.Button != MouseButtons.Left || !dragging) return;
        dragging = false;
        Capture = false;
        if (moved) QueueEvent("position|" + Left.ToString(CultureInfo.InvariantCulture) + "|" + Top.ToString(CultureInfo.InvariantCulture));
        else TogglePanel();
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing)
        {
            UnregisterSessionNotifications();
            SetParentControls(true);
            timer.Stop();
            timer.Dispose();
            trayIcon.Dispose();
            trayMenu.Dispose();
            trayImage.Dispose();
            tooltip.Dispose();
            menu.Dispose();
            normalFrame.Dispose();
            blinkFrame.Dispose();
            tiredFrame.Dispose();
            waveFrame.Dispose();
            celebrateFrame.Dispose();
            workingFrame.Dispose();
            sprintFrame.Dispose();
            fightFrame.Dispose();
            fightRaisedFrame.Dispose();
            notificationBubble.Dispose();
            mini.Dispose();
        }
        base.Dispose(disposing);
    }

    public static bool WriteFileAtomic(string path, string value)
    {
        if (String.IsNullOrEmpty(path)) return false;
        string temp = path + ".tmp";
        try
        {
            File.WriteAllText(temp, value, Encoding.ASCII);
            if (MoveFileEx(temp, path, MOVEFILE_REPLACE_EXISTING)) return true;
            DeleteFile(temp);
            return false;
        }
        catch (IOException) { DeleteFile(temp); return false; }
        catch (UnauthorizedAccessException) { DeleteFile(temp); return false; }
    }

    private static void WriteFile(string path, string value)
    {
        if (!WriteFileAtomic(path, value))
            File.WriteAllText(path, value, Encoding.ASCII);
    }

    private static void DeleteFile(string path)
    {
        try { if (File.Exists(path)) File.Delete(path); } catch (IOException) { } catch (UnauthorizedAccessException) { }
    }

    [STAThread]
    public static int Main(string[] args)
    {
        if (args == null || args.Length < 13)
        {
            if (args != null && args.Length > 5)
            {
                try { WriteFile(args[5], "error"); } catch (Exception) { }
            }
            return 1;
        }
        bool onTop = args[10] == "1" || String.Equals(args[10], "true", StringComparison.OrdinalIgnoreCase);
        int initialX, initialY;
        if (!Int32.TryParse(args[11], NumberStyles.Integer, CultureInfo.InvariantCulture, out initialX)) initialX = Int32.MinValue;
        if (!Int32.TryParse(args[12], NumberStyles.Integer, CultureInfo.InvariantCulture, out initialY)) initialY = Int32.MinValue;
        Run(args[0], args[1], args[2], args[3], args[4], args[5], args[6], args[7], args[8], args[9], onTop, initialX, initialY);
        return 0;
    }

    public static void Run(string parentTitle, string imageDirectory, string alive, string state, string beat,
        string ready, string control, string notices, string events, string positions, bool onTop, int initialX, int initialY)
    {
        IntPtr parent = FindWindow(null, parentTitle);
        if (parent == IntPtr.Zero)
        {
            try { WriteFile(ready, "error"); } catch (Exception) { }
            return;
        }
        try
        {
            SetProcessDPIAware();
            Application.EnableVisualStyles();
            using (WorkBankPet pet = new WorkBankPet(parent, imageDirectory, alive, state, beat, ready, control, notices, events, positions, onTop, initialX, initialY))
                Application.Run(pet);
        }
        catch (Exception)
        {
            try { WriteFile(ready, "error"); } catch (Exception) { }
        }
        finally
        {
            if (IsWindow(parent) && (!IsWindowVisible(parent) || IsIconic(parent))) ShowWindow(parent, SW_RESTORE);
            DeleteFile(alive);
            DeleteFile(state);
            DeleteFile(beat);
            DeleteFile(beat + ".tmp");
            DeleteFile(ready + ".tmp");
            DeleteFile(control);
            DeleteNoticeDirectory(notices);
            DeleteFile(positions);
            DeleteFile(positions + ".tmp");
            try { if (Directory.Exists(events)) Directory.Delete(events, true); } catch (IOException) { } catch (UnauthorizedAccessException) { }
        }
    }
}

public sealed class PetNoticeBubble : Form
{
    private const int WS_EX_TOOLWINDOW = 0x00000080;
    private const int WS_EX_NOACTIVATE = 0x08000000;
    private const int TailSize = 12;
    private const int Gap = 8;
    public const int BubbleWidth = 320;
    public const int BubbleHeight = 104;
    public const int MinimumDisplayMilliseconds = 5000;

    private readonly Label messageLabel;
    private DateTime visibleUntil = DateTime.MinValue;
    private int pointerEdge;

    public PetNoticeBubble()
    {
        FormBorderStyle = FormBorderStyle.None;
        ShowInTaskbar = false;
        StartPosition = FormStartPosition.Manual;
        ClientSize = new Size(BubbleWidth, BubbleHeight);
        TopMost = true;
        DoubleBuffered = true;
        BackColor = Color.FromArgb(255, 251, 239);
        ForeColor = Color.FromArgb(35, 53, 70);
        AccessibleName = "桌宠通知气泡";
        AccessibleDescription = "显示目标达成或提醒消息，不会激活或抢占输入焦点。";
        messageLabel = new Label();
        messageLabel.AutoSize = false;
        messageLabel.AutoEllipsis = true;
        messageLabel.BackColor = Color.Transparent;
        messageLabel.ForeColor = ForeColor;
        messageLabel.Font = new Font("Microsoft YaHei", 11f, FontStyle.Bold, GraphicsUnit.Point);
        messageLabel.TextAlign = ContentAlignment.MiddleCenter;
        Controls.Add(messageLabel);
        SetBubbleRegion();
        LayoutMessage();
    }

    protected override bool ShowWithoutActivation { get { return true; } }

    protected override CreateParams CreateParams
    {
        get
        {
            CreateParams parameters = base.CreateParams;
            parameters.ExStyle |= WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE;
            return parameters;
        }
    }

    public DateTime VisibleUntil { get { return visibleUntil; } }

    public bool CanShowNext(DateTime nowUtc)
    {
        return nowUtc >= visibleUntil;
    }

    public bool ShowMessage(string message, Rectangle pet, Rectangle work, DateTime shownAtUtc)
    {
        if (String.IsNullOrEmpty(message)) return false;
        messageLabel.Text = message;
        visibleUntil = VisibleUntilAfter(shownAtUtc);
        UpdatePetBounds(pet, work);
        try
        {
            if (!Visible) Show();
            else Invalidate();
            return Visible;
        }
        catch (Exception) { return false; }
    }

    public void UpdatePetBounds(Rectangle pet, Rectangle work)
    {
        int nextPointer;
        Rectangle target = BoundsFor(pet, work, BubbleWidth, BubbleHeight, Gap, out nextPointer);
        if (Bounds != target) Bounds = target;
        if (pointerEdge != nextPointer)
        {
            pointerEdge = nextPointer;
            SetBubbleRegion();
            LayoutMessage();
            Invalidate();
        }
    }

    public void Expire(DateTime nowUtc)
    {
        if (Visible && CanShowNext(nowUtc)) Hide();
    }

    public static DateTime VisibleUntilAfter(DateTime shownAtUtc)
    {
        return shownAtUtc.AddMilliseconds(MinimumDisplayMilliseconds);
    }

    public static Rectangle BoundsFor(Rectangle pet, Rectangle work)
    {
        int pointer;
        return BoundsFor(pet, work, BubbleWidth, BubbleHeight, Gap, out pointer);
    }

    public static Rectangle BoundsFor(Rectangle pet, Rectangle work, int width, int height, int gap)
    {
        int pointer;
        return BoundsFor(pet, work, width, height, gap, out pointer);
    }

    private static Rectangle BoundsFor(Rectangle pet, Rectangle work, int width, int height, int gap, out int pointer)
    {
        int safeWidth = Math.Max(1, Math.Min(width, Math.Max(1, work.Width)));
        int safeHeight = Math.Max(1, Math.Min(height, Math.Max(1, work.Height)));
        int x = Clamp(pet.Left + (pet.Width - safeWidth) / 2, work.Left, work.Right - safeWidth);
        Rectangle above = new Rectangle(x, pet.Top - safeHeight - gap, safeWidth, safeHeight);
        if (work.Contains(above) && !above.IntersectsWith(pet)) { pointer = 0; return above; }

        Rectangle below = new Rectangle(x, pet.Bottom + gap, safeWidth, safeHeight);
        if (work.Contains(below) && !below.IntersectsWith(pet)) { pointer = 1; return below; }

        int y = Clamp(pet.Top + (pet.Height - safeHeight) / 2, work.Top, work.Bottom - safeHeight);
        Rectangle left = new Rectangle(pet.Left - safeWidth - gap, y, safeWidth, safeHeight);
        if (work.Contains(left) && !left.IntersectsWith(pet)) { pointer = 3; return left; }

        Rectangle right = new Rectangle(pet.Right + gap, y, safeWidth, safeHeight);
        if (work.Contains(right) && !right.IntersectsWith(pet)) { pointer = 2; return right; }

        Rectangle clampedAbove = new Rectangle(x,
            Clamp(above.Top, work.Top, work.Bottom - safeHeight), safeWidth, safeHeight);
        if (!clampedAbove.IntersectsWith(pet)) { pointer = 0; return clampedAbove; }
        Rectangle clampedBelow = new Rectangle(x,
            Clamp(below.Top, work.Top, work.Bottom - safeHeight), safeWidth, safeHeight);
        if (!clampedBelow.IntersectsWith(pet)) { pointer = 1; return clampedBelow; }
        pointer = 0;
        return clampedAbove;
    }

    private static int Clamp(int value, int minimum, int maximum)
    {
        if (maximum < minimum) return minimum;
        return Math.Max(minimum, Math.Min(value, maximum));
    }

    private Rectangle BodyBounds()
    {
        if (pointerEdge == 0) return new Rectangle(0, 0, Width, Height - TailSize);
        if (pointerEdge == 1) return new Rectangle(0, TailSize, Width, Height - TailSize);
        if (pointerEdge == 2) return new Rectangle(TailSize, 0, Width - TailSize, Height);
        return new Rectangle(0, 0, Width - TailSize, Height);
    }

    private void LayoutMessage()
    {
        Rectangle body = BodyBounds();
        messageLabel.Bounds = new Rectangle(body.Left + 12, body.Top + 8,
            Math.Max(1, body.Width - 24), Math.Max(1, body.Height - 16));
    }

    private void SetBubbleRegion()
    {
        using (GraphicsPath path = BubblePath())
        {
            Region previous = Region;
            Region = new Region(path);
            if (previous != null) previous.Dispose();
        }
    }

    private GraphicsPath BubblePath()
    {
        GraphicsPath path = new GraphicsPath(FillMode.Winding);
        Rectangle body = BodyBounds();
        AddRoundedRectangle(path, body, 16);
        Point[] tail;
        if (pointerEdge == 0)
            tail = new[] { new Point(Width / 2 - 10, body.Bottom - 1), new Point(Width / 2, Height - 1), new Point(Width / 2 + 10, body.Bottom - 1) };
        else if (pointerEdge == 1)
            tail = new[] { new Point(Width / 2 - 10, body.Top + 1), new Point(Width / 2, 0), new Point(Width / 2 + 10, body.Top + 1) };
        else if (pointerEdge == 2)
            tail = new[] { new Point(body.Left + 1, Height / 2 - 10), new Point(0, Height / 2), new Point(body.Left + 1, Height / 2 + 10) };
        else
            tail = new[] { new Point(body.Right - 1, Height / 2 - 10), new Point(Width - 1, Height / 2), new Point(body.Right - 1, Height / 2 + 10) };
        path.AddPolygon(tail);
        return path;
    }

    private static void AddRoundedRectangle(GraphicsPath path, Rectangle bounds, int radius)
    {
        int diameter = radius * 2;
        path.AddArc(bounds.Left, bounds.Top, diameter, diameter, 180, 90);
        path.AddArc(bounds.Right - diameter, bounds.Top, diameter, diameter, 270, 90);
        path.AddArc(bounds.Right - diameter, bounds.Bottom - diameter, diameter, diameter, 0, 90);
        path.AddArc(bounds.Left, bounds.Bottom - diameter, diameter, diameter, 90, 90);
        path.CloseFigure();
    }

    protected override void OnPaint(PaintEventArgs e)
    {
        base.OnPaint(e);
        e.Graphics.SmoothingMode = SmoothingMode.AntiAlias;
        using (GraphicsPath path = BubblePath())
        using (SolidBrush fill = new SolidBrush(BackColor))
        using (Pen border = new Pen(Color.FromArgb(204, 180, 143), 1.5f))
        {
            e.Graphics.FillPath(fill, path);
            e.Graphics.DrawPath(border, path);
        }
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing)
        {
            if (messageLabel != null && messageLabel.Font != null) messageLabel.Font.Dispose();
        }
        base.Dispose(disposing);
    }
}

// 桌宠旁的小卡片：只显示今日赚到和进度，点击可展开完整工时卡片。
public sealed class MiniInfoForm : Form
{
    private const int GWL_EXSTYLE = -20;
    private const int WS_EX_LAYERED = 0x00080000;
    private const int WS_EX_TOOLWINDOW = 0x00000080;
    private const int WS_EX_NOACTIVATE = 0x08000000;
    private const int ULW_ALPHA = 2;
    private const byte AC_SRC_ALPHA = 1;
    public const int CardWidth = 224;
    public const int CardHeight = 88;
    public const int HeatCool = 0;
    public const int HeatWarm = 1;
    public const int HeatHot = 2;
    public const int HeatBurn = 3;
    public const int HeatFrozen = 4;
    private const int Gap = 8;
    private static readonly Rectangle ModeButtonBounds = new Rectangle(132, 4, 40, 17);
    private static readonly Rectangle TrackingButtonBounds = new Rectangle(176, 4, 38, 17);

    [StructLayout(LayoutKind.Sequential)]
    private struct NativePoint { public int X; public int Y; public NativePoint(int x, int y) { X = x; Y = y; } }
    [StructLayout(LayoutKind.Sequential)]
    private struct NativeSize { public int Width; public int Height; public NativeSize(int w, int h) { Width = w; Height = h; } }
    [StructLayout(LayoutKind.Sequential, Pack = 1)]
    private struct BlendFunction { public byte Operation; public byte Flags; public byte Alpha; public byte Format; }

    [DllImport("user32.dll")]
    private static extern IntPtr GetDC(IntPtr window);
    [DllImport("user32.dll")]
    private static extern int ReleaseDC(IntPtr window, IntPtr dc);
    [DllImport("user32.dll", SetLastError = true)]
    private static extern bool UpdateLayeredWindow(IntPtr window, IntPtr screen, ref NativePoint destination,
        ref NativeSize size, IntPtr source, ref NativePoint sourcePoint, int colorKey, ref BlendFunction blend, int flags);
    [DllImport("gdi32.dll")]
    private static extern IntPtr CreateCompatibleDC(IntPtr dc);
    [DllImport("gdi32.dll")]
    private static extern bool DeleteDC(IntPtr dc);
    [DllImport("gdi32.dll")]
    private static extern IntPtr SelectObject(IntPtr dc, IntPtr item);
    [DllImport("gdi32.dll")]
    private static extern bool DeleteObject(IntPtr item);

    private readonly Font labelFont = new Font("Microsoft YaHei", 8.5f, FontStyle.Regular, GraphicsUnit.Point);
    private readonly Font amountFont = new Font("Consolas", 14f, FontStyle.Bold, GraphicsUnit.Point);
    private readonly Font detailFont = new Font("Microsoft YaHei", 7.5f, FontStyle.Regular, GraphicsUnit.Point);
    private readonly Font actionFont = new Font("Microsoft YaHei", 7f, FontStyle.Bold, GraphicsUnit.Point);
    private string themeName = "deep";
    private string amount = "¥ ****";
    private string detail = "";
    private string status = "未设置";
    private int percent;
    private int miniMode;
    private bool tracking;
    private bool motion = true;
    private int heatStage;
    private int previousHeatStage;
    private DateTime heatChanged = DateTime.MinValue;
    private bool painted;

    public event EventHandler OpenRequested;
    public event EventHandler AmountRequested;
    public event EventHandler ModeRequested;
    public event EventHandler TrackingRequested;
    public event EventHandler MenuRequested;

    public static int NextVisibleMode(int currentMode) { return currentMode == 1 ? 2 : 1; }
    public static string CompactStatus(string value)
    {
        if (value == "键鼠空闲") return "空闲";
        if (value == "接近计划工时") return "近目标";
        if (value == "采样未就绪") return "待采样";
        if (value == "请查看卡片提示") return "需注意";
        if (value == "收工快乐") return "已收工";
        return value;
    }
    public static int HeatStage(string state, int value, bool isTracking)
    {
        if (!isTracking || state == "paused" || state == "waiting" || state == "idle") return HeatFrozen;
        if (value >= 100) return HeatBurn;
        if (value >= 90) return HeatHot;
        if (value >= 60) return HeatWarm;
        return HeatCool;
    }
    public static int EffectiveHeatStage(string state, int value, bool isTracking, bool overtimeTimer)
    {
        if (!isTracking || state == "paused" || state == "waiting" || state == "idle") return HeatFrozen;
        if (overtimeTimer) return HeatBurn;
        return HeatStage(state, value, isTracking);
    }
    public static string HeaderLabel(string amountText, string detailText)
    {
        if (!String.IsNullOrEmpty(amountText) && amountText.StartsWith("+", StringComparison.Ordinal))
        {
            string rest = detailText ?? "";
            bool isRest = rest.StartsWith("休息日", StringComparison.Ordinal);
            if (rest.StartsWith("休息日 · ", StringComparison.Ordinal)) rest = rest.Substring(6);
            string levelTag = "";
            if (rest.StartsWith("Lv.", StringComparison.Ordinal))
            {
                int sep = rest.IndexOf(" · ", StringComparison.Ordinal);
                levelTag = sep > 3 ? rest.Substring(0, sep) : rest;
            }
            if (!String.IsNullOrEmpty(levelTag)) return levelTag + (isRest ? " 休息日成长" : " 成长中");
            return isRest ? "休息日成长" : "今日成长";
        }
        return "今日赚到";
    }
    public static string DisplayDetail(string amountText, string detailText)
    {
        string value = detailText ?? "";
        if (String.IsNullOrEmpty(amountText) || !amountText.StartsWith("+", StringComparison.Ordinal)) return value;
        if (value.StartsWith("休息日 · ", StringComparison.Ordinal)) value = value.Substring(6);
        if (value.StartsWith("Lv.", StringComparison.Ordinal))
        {
            int sep = value.IndexOf(" · ", StringComparison.Ordinal);
            if (sep > 3) value = value.Substring(sep + 3);
        }
        return value;
    }
    public static bool Animates(int heat, bool motionEnabled)
    {
        return motionEnabled && (heat == HeatBurn || heat == HeatFrozen);
    }
    public static bool IsModeArea(Point point) { return ModeButtonBounds.Contains(point); }
    public static bool IsTrackingArea(Point point) { return TrackingButtonBounds.Contains(point); }
    public static bool IsAmountArea(Point point)
    {
        return new Rectangle(4, 22, CardWidth - 12, 31).Contains(point);
    }

    public MiniInfoForm(bool onTop)
    {
        FormBorderStyle = FormBorderStyle.None;
        ShowInTaskbar = false;
        StartPosition = FormStartPosition.Manual;
        Size = new Size(CardWidth, CardHeight);
        Location = new Point(-32000, -32000);
        TopMost = onTop;
        Text = "小鲸简要信息";
        Cursor = Cursors.Hand;
        AccessibleName = "小鲸工时进度与快捷操作";
        AccessibleDescription = "标题行的常显悬停按钮切换简要卡模式，旁边按钮开始或暂停记录；金额可点击打码，右键可打开菜单。";
    }

    protected override CreateParams CreateParams
    {
        get
        {
            CreateParams parameters = base.CreateParams;
            parameters.ExStyle |= WS_EX_LAYERED | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE;
            return parameters;
        }
    }

    public static Rectangle BoundsFor(Rectangle pet, Rectangle work, int width, int height, int gap)
    {
        int left = pet.Left - width - gap;
        if (left < work.Left)
        {
            int right = pet.Right + gap;
            left = right + width <= work.Right ? right : work.Left;
        }
        if (left + width > work.Right) left = work.Right - width;
        if (left < work.Left) left = work.Left;
        int top = pet.Bottom - height;
        if (top + height > work.Bottom) top = work.Bottom - height;
        if (top < work.Top) top = work.Top;
        return new Rectangle(left, top, width, height);
    }

    public void Present(string newTheme, string newAmount, string newDetail, string newStatus, int newPercent,
        int newMiniMode, bool isTracking, bool motionEnabled, int newHeatStage, bool show, Rectangle pet, Rectangle work)
    {
        string compactStatus = CompactStatus(newStatus);
        bool changed = newTheme != themeName || newAmount != amount || newDetail != detail ||
            compactStatus != status || newPercent != percent || newMiniMode != miniMode || isTracking != tracking ||
            motionEnabled != motion || newHeatStage != heatStage;
        if (newHeatStage != heatStage)
        {
            previousHeatStage = heatStage;
            heatChanged = DateTime.UtcNow;
        }
        themeName = newTheme == "cream" ? "cream" : (newTheme == "glass" ? "glass" : "deep");
        amount = newAmount;
        detail = newDetail;
        status = compactStatus;
        percent = Math.Max(0, Math.Min(100, newPercent));
        miniMode = newMiniMode;
        tracking = isTracking;
        motion = motionEnabled;
        heatStage = newHeatStage;
        Rectangle target = BoundsFor(pet, work, CardWidth, CardHeight, Gap);
        if (Location != target.Location) Location = target.Location;
        if (changed || !painted || (show && motion)) Redraw();
        if (show)
        {
            if (!Visible) Visible = true;
        }
        else if (Visible)
        {
            Visible = false;
        }
    }

    public void HideCard()
    {
        if (Visible) Visible = false;
    }

    protected override void OnMouseUp(MouseEventArgs e)
    {
        base.OnMouseUp(e);
        if (e.Button == MouseButtons.Right)
        {
            if (MenuRequested != null) MenuRequested(this, EventArgs.Empty);
            return;
        }
        if (e.Button != MouseButtons.Left) return;
        if (IsModeArea(e.Location))
        {
            if (ModeRequested != null) ModeRequested(this, EventArgs.Empty);
            return;
        }
        if (IsTrackingArea(e.Location))
        {
            if (TrackingRequested != null) TrackingRequested(this, EventArgs.Empty);
            return;
        }
        if (IsAmountArea(e.Location))
        {
            if (AmountRequested != null) AmountRequested(this, EventArgs.Empty);
            return;
        }
        if (OpenRequested != null) OpenRequested(this, EventArgs.Empty);
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing)
        {
            labelFont.Dispose();
            amountFont.Dispose();
            detailFont.Dispose();
            actionFont.Dispose();
        }
        base.Dispose(disposing);
    }

    private void DrawActionButton(Graphics graphics, Rectangle bounds, string label, Color accent)
    {
        using (GraphicsPath path = RoundedRectangle(bounds, 4))
        using (SolidBrush fill = new SolidBrush(Color.FromArgb(38, accent)))
        using (Pen border = new Pen(Color.FromArgb(145, accent), 1f))
        using (SolidBrush text = new SolidBrush(themeName == "cream" ? Hex("#204B73") : Hex("#E5F5FF")))
        using (StringFormat format = new StringFormat())
        {
            format.Alignment = StringAlignment.Center;
            format.LineAlignment = StringAlignment.Center;
            graphics.FillPath(fill, path);
            graphics.DrawPath(border, path);
            graphics.DrawString(label, actionFont, text, bounds, format);
        }
    }

    private static float FittedDetailSize(Graphics graphics, string value, Font font, float maxWidth)
    {
        float width = graphics.MeasureString(value, font).Width;
        if (width <= maxWidth || width <= 0) return font.Size;
        return Math.Max(5.5f, font.Size * (maxWidth - 1f) / width);
    }

    private void Redraw()
    {
        IntPtr window = Handle;
        bool cream = themeName == "cream", glass = themeName == "glass";
        Color fill = glass ? Color.FromArgb(210, 38, 70, 80) : Hex(cream ? "#FFFDF6" : "#12233C");
        Color border = Hex(glass ? "#85B5BB" : (cream ? "#D9C9A8" : "#2B4A6E"));
        Color label = Hex(glass ? "#D3EAE9" : (cream ? "#8A8273" : "#8FB1D1"));
        Color ink = Hex(glass ? "#F0FFFF" : (cream ? "#204B73" : "#D9EFFF"));
        Color muted = Hex(glass ? "#D3EAE9" : (cream ? "#7D786B" : "#9FBCD8"));
        Color barBackground = Hex(glass ? "#152D34" : (cream ? "#E9E1CF" : "#0A1626"));
        Color accent = Hex(glass ? "#B9EDED" : (cream ? "#2C6FA8" : "#7FC4FF"));
        if (heatStage == HeatBurn)
        {
            border = Hex(cream ? "#D98A2E" : "#FFA53A");
            accent = Hex(cream ? "#C97A1E" : "#FFC061");
        }
        else if (heatStage == HeatFrozen)
        {
            border = Hex(cream ? "#7FA6AD" : "#A8DCE8");
            accent = Hex(cream ? "#4F7F8A" : "#B9EDF5");
        }
        else if (heatStage == HeatWarm || heatStage == HeatHot)
        {
            border = Hex(cream ? (heatStage == HeatHot ? "#C57B38" : "#B88C66") :
                (heatStage == HeatHot ? "#E08B3B" : "#A8744C"));
            accent = Hex(cream ? "#99602B" : "#E8AE73");
        }
        else if (heatStage == HeatCool)
        {
            border = Hex(cream ? "#6F93AC" : "#4C7FA8");
            accent = Hex(cream ? "#3C6E96" : "#8FD0FF");
        }

        double transition = motion && heatChanged != DateTime.MinValue
            ? Math.Max(0.0, Math.Min(1.0, (DateTime.UtcNow - heatChanged).TotalMilliseconds / 360.0))
            : 1.0;
        double ambientSeconds = motion ? AnimationSeconds() : 0;
        using (Bitmap bitmap = new Bitmap(CardWidth, CardHeight, PixelFormat.Format32bppPArgb))
        using (Graphics graphics = Graphics.FromImage(bitmap))
        {
            graphics.Clear(Color.Transparent);
            graphics.SmoothingMode = SmoothingMode.AntiAlias;
            graphics.TextRenderingHint = TextRenderingHint.AntiAliasGridFit;
            Rectangle card = new Rectangle(0, 0, CardWidth - 2, CardHeight - 4);
            using (GraphicsPath shadowPath = RoundedRectangle(new Rectangle(2, 4, card.Width, card.Height), 12))
            using (SolidBrush shadow = new SolidBrush(Color.FromArgb(34, 0, 8, 20)))
                graphics.FillPath(shadow, shadowPath);
            using (GraphicsPath path = RoundedRectangle(card, 12))
            {
                using (SolidBrush brush = new SolidBrush(fill)) graphics.FillPath(brush, path);
                if (previousHeatStage != heatStage && transition < 1.0)
                    DrawCardAtmosphere(graphics, card, previousHeatStage, themeName, motion, ambientSeconds, (float)(1.0 - transition));
                DrawCardAtmosphere(graphics, card, heatStage, themeName, motion, ambientSeconds, (float)transition);
                using (Pen pen = new Pen(border, heatStage == HeatBurn || heatStage == HeatFrozen ? 1.6f : 1f)) graphics.DrawPath(pen, path);
            }
            using (SolidBrush brush = new SolidBrush(label))
            {
                string headerLabel = HeaderLabel(amount, detail);
                if (headerLabel == "今日赚到") graphics.DrawString("今日赚到", labelFont, brush, 12, 7);
                else graphics.DrawString(headerLabel, labelFont, brush, 12, 7);
            }
            DrawActionButton(graphics, ModeButtonBounds, miniMode == 2 ? "悬停" : "常显", accent);
            DrawActionButton(graphics, TrackingButtonBounds, tracking ? "暂停" : "开始", accent);
            using (SolidBrush brush = new SolidBrush(ink))
                graphics.DrawString(amount, amountFont, brush, 10, 22);
            int barWidth = card.Width - 24;
            Rectangle bar = new Rectangle(12, 53, barWidth, 9);
            using (GraphicsPath trackPath = RoundedRectangle(bar, 4))
            using (SolidBrush track = new SolidBrush(barBackground))
                graphics.FillPath(track, trackPath);
            int fillWidth = (int)Math.Round(barWidth * percent / 100.0);
            if (fillWidth >= 4)
            {
                Rectangle fillRect = new Rectangle(bar.Left, bar.Top, fillWidth, bar.Height);
                double seconds = motion ? AnimationSeconds() : 0;
                using (GraphicsPath fillPath = RoundedRectangle(fillRect, 4))
                {
                    if (heatStage == HeatBurn)
                    {
                        DrawBurnHalo(graphics, fillRect, seconds, themeName);
                        DrawHeatLight(graphics, fillRect, seconds, themeName);
                        using (LinearGradientBrush brush = BurnBrush(fillRect, themeName))
                            graphics.FillPath(brush, fillPath);
                        GraphicsState clip = graphics.Save();
                        graphics.SetClip(fillPath);
                        DrawCharredEdge(graphics, fillRect, themeName);
                        DrawMoltenCore(graphics, fillRect, themeName);
                        DrawHeatFlow(graphics, fillRect, seconds, themeName);
                        DrawLeadingEdge(graphics, fillRect, seconds, true, themeName);
                        graphics.Restore(clip);
                    }
                    else if (heatStage == HeatFrozen)
                    {
                        DrawFrostHalo(graphics, fillRect, seconds, themeName);
                        DrawColdLight(graphics, fillRect, seconds, themeName);
                        using (LinearGradientBrush brush = FrostBrush(fillRect, themeName))
                            graphics.FillPath(brush, fillPath);
                        GraphicsState clip = graphics.Save();
                        graphics.SetClip(fillPath);
                        DrawColdSheen(graphics, fillRect, seconds, themeName);
                        DrawFrostMottling(graphics, fillRect, (float)transition);
                        DrawIceCracks(graphics, fillRect, (float)transition);
                        DrawLeadingEdge(graphics, fillRect, seconds, false, themeName);
                        graphics.Restore(clip);
                        DrawFrostArcs(graphics, fillRect, seconds, (float)transition);
                    }
                    else if (heatStage == HeatHot)
                    {
                        using (LinearGradientBrush brush = HotBrush(fillRect, themeName))
                            graphics.FillPath(brush, fillPath);
                        GraphicsState clip = graphics.Save();
                        graphics.SetClip(fillPath);
                        DrawStageSheen(graphics, fillRect, seconds, themeName, heatStage);
                        DrawLeadingEdge(graphics, fillRect, seconds, true, themeName);
                        graphics.Restore(clip);
                        DrawHotHalo(graphics, fillRect, seconds, themeName);
                        DrawStageTip(graphics, fillRect, themeName, heatStage);
                        DrawHeatWaves(graphics, fillRect, seconds, themeName, 0.48f);
                        DrawHotEmbers(graphics, fillRect, seconds, themeName, 0.8f);
                    }
                    else
                    {
                        using (LinearGradientBrush brush = StageBrush(fillRect, themeName, heatStage == HeatWarm))
                            graphics.FillPath(brush, fillPath);
                        GraphicsState clip = graphics.Save();
                        graphics.SetClip(fillPath);
                        if (heatStage == HeatCool)
                        {
                            DrawCoolGlow(graphics, fillRect, seconds, themeName);
                            DrawCoolMotes(graphics, fillRect, seconds, themeName);
                        }
                        DrawStageSheen(graphics, fillRect, seconds, themeName, heatStage);
                        if (heatStage == HeatCool) DrawLeadingEdge(graphics, fillRect, seconds, false, themeName);
                        graphics.Restore(clip);
                        if (heatStage == HeatCool)
                        {
                            DrawCoolHalo(graphics, fillRect, seconds, themeName);
                            DrawStageTip(graphics, fillRect, themeName, heatStage);
                        }
                        else
                        {
                            DrawWarmHalo(graphics, fillRect, seconds, themeName);
                            DrawStageTip(graphics, fillRect, themeName, heatStage);
                            DrawHeatWaves(graphics, fillRect, seconds, themeName, 0.22f);
                        }
                    }
                    if (transition < 1 && previousHeatStage != heatStage)
                    {
                        Color tint = previousHeatStage == HeatBurn
                            ? Color.FromArgb((int)(65 * (1 - transition)), 255, 130, 45)
                            : (previousHeatStage == HeatFrozen
                                ? Color.FromArgb((int)(55 * (1 - transition)), 120, 190, 205)
                                : Color.Empty);
                        if (tint != Color.Empty)
                            using (SolidBrush brush = new SolidBrush(tint)) graphics.FillPath(brush, fillPath);
                    }
                }
            }
            float waveOpacity = 0f;
            if (heatStage == HeatBurn)
                waveOpacity = previousHeatStage == HeatBurn ? 1f : (float)transition;
            else if (previousHeatStage == HeatBurn && transition < 1)
                waveOpacity = 1f - (float)transition;
            if (waveOpacity > 0.01f && fillWidth >= 4)
            {
                Rectangle fx = new Rectangle(bar.Left, bar.Top, fillWidth, bar.Height);
                double seconds = motion ? AnimationSeconds() : 0;
                DrawHeatWaves(graphics, fx, seconds, themeName, waveOpacity);
                if (heatStage == HeatBurn || previousHeatStage == HeatBurn)
                {
                    DrawLightning(graphics, fx, seconds, themeName, waveOpacity);
                    DrawBurnEmbers(graphics, fx, seconds, themeName, waveOpacity);
                }
            }
            string shownDetail = DisplayDetail(amount, detail);
            string detailLine = status + " · " + shownDetail + (String.IsNullOrEmpty(shownDetail) ? "" : " · ") + percent + "%";
            float detailSize = FittedDetailSize(graphics, detailLine, detailFont, card.Width - 24);
            using (SolidBrush brush = new SolidBrush(muted))
            {
                if (detailSize >= detailFont.Size) graphics.DrawString(detailLine, detailFont, brush, 12, 65);
                else using (Font fitted = new Font(detailFont.FontFamily, detailSize, detailFont.Style, detailFont.Unit))
                    graphics.DrawString(detailLine, fitted, brush, 12, 65);
            }

            IntPtr screen = GetDC(IntPtr.Zero);
            IntPtr memory = screen != IntPtr.Zero ? CreateCompatibleDC(screen) : IntPtr.Zero;
            IntPtr handle = IntPtr.Zero;
            IntPtr previous = IntPtr.Zero;
            try
            {
                if (screen == IntPtr.Zero || memory == IntPtr.Zero) return;
                handle = bitmap.GetHbitmap(Color.FromArgb(0));
                previous = SelectObject(memory, handle);
                NativePoint destination = new NativePoint(Left, Top);
                NativePoint source = new NativePoint(0, 0);
                NativeSize size = new NativeSize(bitmap.Width, bitmap.Height);
                BlendFunction blend = new BlendFunction();
                blend.Alpha = 255;
                blend.Format = AC_SRC_ALPHA;
                UpdateLayeredWindow(window, screen, ref destination, ref size, memory, ref source, 0, ref blend, ULW_ALPHA);
            }
            finally
            {
                if (previous != IntPtr.Zero) SelectObject(memory, previous);
                if (handle != IntPtr.Zero) DeleteObject(handle);
                if (memory != IntPtr.Zero) DeleteDC(memory);
                if (screen != IntPtr.Zero) ReleaseDC(IntPtr.Zero, screen);
            }
        }
        painted = true;
    }

    private static LinearGradientBrush BurnBrush(Rectangle fill, string theme)
    {
        string[] colors = theme == "cream"
            ? new[] { "#8A3A0C", "#E9A12C", "#F7D467", "#FFF4C0" }
            : (theme == "glass"
                ? new[] { "#9C3303", "#FFB21E", "#FFE04A", "#FFF8C8" }
                : new[] { "#A83A04", "#FFB21E", "#FFE04A", "#FFF7C0" });
        LinearGradientBrush brush = new LinearGradientBrush(fill,
            Hex(colors[0]), Hex(colors[3]), LinearGradientMode.Horizontal);
        ColorBlend blend = new ColorBlend(4);
        blend.Colors = new[] { Hex(colors[0]), Hex(colors[1]), Hex(colors[2]), Hex(colors[3]) };
        blend.Positions = new[] { 0f, 0.4f, 0.76f, 1f };
        brush.InterpolationColors = blend;
        return brush;
    }

    private static void DrawCharredEdge(Graphics graphics, Rectangle fill, string theme)
    {
        int top = theme == "cream" ? 170 : 225;
        int bottom = theme == "cream" ? 70 : 105;
        using (LinearGradientBrush shade = new LinearGradientBrush(fill,
            Color.FromArgb(top, 8, 3, 2), Color.FromArgb(40, 80, 24, 8), LinearGradientMode.Vertical))
        {
            ColorBlend blend = new ColorBlend(4);
            blend.Colors = new[]
            {
                Color.FromArgb(top, 8, 3, 2), Color.FromArgb(90, 30, 10, 4),
                Color.FromArgb(18, 120, 45, 12), Color.FromArgb(bottom, 55, 14, 5)
            };
            blend.Positions = new[] { 0f, 0.24f, 0.58f, 1f };
            shade.InterpolationColors = blend;
            graphics.FillRectangle(shade, fill);
        }
    }

    private static LinearGradientBrush FrostBrush(Rectangle fill, string theme)
    {
        string[] colors = theme == "cream"
            ? new[] { "#3A5058", "#64828A", "#B7CED1" }
            : (theme == "glass"
                ? new[] { "#19343C", "#32565F", "#7A9EA3" }
                : new[] { "#1B3038", "#35535E", "#83A8B0" });
        LinearGradientBrush brush = new LinearGradientBrush(fill,
            Hex(colors[0]), Hex(colors[2]), LinearGradientMode.Horizontal);
        ColorBlend blend = new ColorBlend(3);
        blend.Colors = new[] { Hex(colors[0]), Hex(colors[1]), Hex(colors[2]) };
        blend.Positions = new[] { 0f, 0.58f, 1f };
        brush.InterpolationColors = blend;
        return brush;
    }

    private static LinearGradientBrush StageBrush(Rectangle fill, string theme, bool warm)
    {
        if (warm)
        {
            string start = theme == "cream" ? "#59636F" : "#414C5E";
            string middle = theme == "cream" ? "#A97648" : "#A46E43";
            string end = theme == "cream" ? "#D3A36E" : "#D8A56E";
            LinearGradientBrush warmBrush = new LinearGradientBrush(fill, Hex(start), Hex(end), LinearGradientMode.Horizontal);
            ColorBlend blend = new ColorBlend(3);
            blend.Colors = new[] { Hex(start), Hex(middle), Hex(end) };
            blend.Positions = new[] { 0f, 0.52f, 1f };
            warmBrush.InterpolationColors = blend;
            return warmBrush;
        }
        string coolStart = theme == "cream" ? "#3F6178" :
            theme == "glass" ? "#1F4A52" : "#244A66";
        string coolEnd = theme == "cream" ? "#7EA6BA" :
            theme == "glass" ? "#5C8B90" : "#5F93B5";
        return new LinearGradientBrush(fill, Hex(coolStart), Hex(coolEnd), LinearGradientMode.Horizontal);
    }

    private static LinearGradientBrush HotBrush(Rectangle fill, string theme)
    {
        string start = theme == "cream" ? "#6B4A2F" : "#5A3A25";
        string middle = theme == "cream" ? "#C07A3A" : "#B96B2F";
        string end = theme == "cream" ? "#E2B06A" : "#E8A95C";
        LinearGradientBrush brush = new LinearGradientBrush(fill, Hex(start), Hex(end), LinearGradientMode.Horizontal);
        ColorBlend blend = new ColorBlend(3);
        blend.Colors = new[] { Hex(start), Hex(middle), Hex(end) };
        blend.Positions = new[] { 0f, 0.52f, 1f };
        brush.InterpolationColors = blend;
        return brush;
    }

    private static double AnimationSeconds()
    {
        return (Environment.TickCount & Int32.MaxValue) / 1000.0;
    }

    private static void DrawRadialGlow(Graphics graphics, Rectangle bounds, int alpha, Color color)
    {
        if (bounds.Width <= 0 || bounds.Height <= 0) return;
        using (GraphicsPath path = new GraphicsPath())
        {
            path.AddEllipse(bounds);
            using (PathGradientBrush glow = new PathGradientBrush(path))
            {
                glow.CenterColor = Color.FromArgb(alpha, color);
                glow.SurroundColors = new[] { Color.FromArgb(0, color.R, color.G, color.B) };
                graphics.FillPath(glow, path);
            }
        }
    }

    private static void DrawCardAtmosphere(Graphics graphics, Rectangle card, int stage, string theme,
        bool motionEnabled, double seconds, float opacity)
    {
        if (opacity <= 0.01f) return;
        seconds = motionEnabled ? seconds : 0;
        double period = stage == HeatBurn ? 2.8 : (stage == HeatHot ? 3.8 : 7.0);
        float pulse = motionEnabled ? 0.5f + 0.5f * (float)Math.Sin(seconds * Math.PI * 2 / period) : 0.5f;
        bool cream = theme == "cream";
        Color color = stage == HeatFrozen ? Color.FromArgb(cream ? 122 : 155, 213, 230) :
            stage == HeatBurn ? Color.FromArgb(255, 145, 35) :
            stage == HeatHot ? Color.FromArgb(255, 155, 55) :
            stage == HeatWarm ? Color.FromArgb(235, 165, 100) : Color.FromArgb(105, 195, 245);
        int tint = stage == HeatFrozen ? 30 : (stage == HeatBurn ? 34 :
            (stage == HeatHot ? 20 : (stage == HeatWarm ? 13 : 8)));
        int glow = stage == HeatFrozen ? 74 : (stage == HeatBurn ? 98 :
            (stage == HeatHot ? 72 : (stage == HeatWarm ? 48 : 40)));
        GraphicsState saved = graphics.Save();
        using (GraphicsPath path = RoundedRectangle(card, 12))
        {
            graphics.SetClip(path);
            using (SolidBrush brush = new SolidBrush(Color.FromArgb((int)(tint * opacity), color)))
                graphics.FillPath(brush, path);
            DrawRadialGlow(graphics, new Rectangle(card.Left - 32, card.Top - 31, 115, 80),
                (int)(glow * (0.55f + 0.25f * pulse) * opacity), color);
            DrawRadialGlow(graphics, new Rectangle(card.Right - 95, card.Bottom - 68, 130, 86),
                (int)(glow * (0.65f + 0.35f * pulse) * opacity), color);
            using (Pen edge = new Pen(Color.FromArgb((int)(glow * opacity), color), stage == HeatBurn ? 3f : 2.5f))
                graphics.DrawPath(edge, path);
            if (stage == HeatFrozen) DrawCardFrost(graphics, card, opacity);
            if (stage == HeatHot || stage == HeatBurn)
                DrawCardArcs(graphics, card, stage, seconds, opacity);
            if (motionEnabled && stage != HeatFrozen && stage != HeatWarm)
                DrawCardMotes(graphics, card, stage, seconds, opacity);
        }
        graphics.Restore(saved);
    }

    private static void DrawCardFrost(Graphics graphics, Rectangle card, float opacity)
    {
        using (Pen line = new Pen(Color.FromArgb((int)(155 * opacity), 220, 249, 255), 1f))
        using (Pen glow = new Pen(Color.FromArgb((int)(42 * opacity), 170, 225, 245), 3f))
        {
            PointF[] top = {
                new PointF(card.Left + 3, card.Top + 19), new PointF(card.Left + 8, card.Top + 15),
                new PointF(card.Left + 7, card.Top + 10), new PointF(card.Left + 15, card.Top + 7),
                new PointF(card.Left + 19, card.Top + 2)
            };
            PointF[] bottom = {
                new PointF(card.Right - 2, card.Bottom - 20), new PointF(card.Right - 5, card.Bottom - 16),
                new PointF(card.Right - 3, card.Bottom - 11), new PointF(card.Right - 8, card.Bottom - 7),
                new PointF(card.Right - 8, card.Bottom - 2)
            };
            graphics.DrawLines(glow, top);
            graphics.DrawLines(line, top);
            graphics.DrawLine(line, top[2], new PointF(card.Left + 14, card.Top + 12));
            graphics.DrawLines(glow, bottom);
            graphics.DrawLines(line, bottom);
            graphics.DrawLine(line, bottom[2], new PointF(card.Right - 9, card.Bottom - 14));
        }
    }

    private static void DrawCardArcs(Graphics graphics, Rectangle card, int stage, double seconds, float opacity)
    {
        float movement = (float)Math.Sin(seconds * 2.4);
        float flicker = 0.65f + 0.35f * (float)Math.Abs(Math.Sin(seconds * 2.1 + 0.4));
        int alpha = (int)((stage == HeatBurn ? 185 : 95) * opacity * flicker);
        using (Pen core = new Pen(Color.FromArgb(alpha, 255, 235, 170), 1f))
        using (Pen glow = new Pen(Color.FromArgb(alpha / 3, 255, 167, 65), 3f))
        {
            PointF[] top = {
                new PointF(card.Left + 20, card.Top + 3), new PointF(card.Left + 38, card.Top + 3 + movement),
                new PointF(card.Left + 46, card.Top + 5 - movement), new PointF(card.Left + 63, card.Top + 2),
                new PointF(card.Left + 74, card.Top + 4 + movement), new PointF(card.Left + 91, card.Top + 3)
            };
            PointF[] bottom = {
                new PointF(card.Right - 104, card.Bottom - 3), new PointF(card.Right - 87, card.Bottom - 4 - movement),
                new PointF(card.Right - 79, card.Bottom - 2 + movement), new PointF(card.Right - 61, card.Bottom - 5),
                new PointF(card.Right - 47, card.Bottom - 3 + movement), new PointF(card.Right - 27, card.Bottom - 3)
            };
            graphics.DrawLines(glow, top);
            graphics.DrawLines(core, top);
            graphics.DrawLine(core, top[2], new PointF(top[2].X + 3, top[2].Y + 3));
            graphics.DrawLines(glow, bottom);
            graphics.DrawLines(core, bottom);
            graphics.DrawLine(core, bottom[3], new PointF(bottom[3].X - 4, bottom[3].Y - 3));
        }
    }

    private static void DrawCardMotes(Graphics graphics, Rectangle card, int stage, double seconds, float opacity)
    {
        bool cool = stage == HeatCool;
        Color color = cool ? Color.FromArgb(195, 239, 255) : Color.FromArgb(255, 222, 145);
        float[] positions = { 0.08f, 0.28f, 0.56f, 0.83f };
        for (int i = 0; i < positions.Length; i++)
        {
            double phase = seconds * (cool ? 0.55 : 1.1) + i * 2.15;
            float x = card.Left + 10 + (card.Width - 20) * positions[i] + 3f * (float)Math.Sin(phase);
            float y = i % 2 == 0 ? card.Top + 5 : card.Bottom - 5;
            int alpha = (int)((cool ? 95 : (stage == HeatBurn ? 165 : 115)) *
                (0.55 + 0.45 * Math.Sin(phase)) * opacity);
            DrawRadialGlow(graphics, new Rectangle((int)x - 4, (int)y - 4, 9, 9), alpha / 2, color);
            using (SolidBrush dot = new SolidBrush(Color.FromArgb(alpha, color)))
                graphics.FillEllipse(dot, x, y, 2f, 2f);
        }
    }

    private static void DrawHeatLight(Graphics graphics, Rectangle fill, double seconds, string theme)
    {
        float pulse = 0.5f + 0.5f * (float)Math.Sin(seconds * (Math.PI * 2 / 2.8));
        Color color = theme == "cream" ? Color.FromArgb(140, 80, 30) :
            (theme == "glass" ? Color.FromArgb(170, 95, 32) : Color.FromArgb(150, 75, 25));
        DrawRadialGlow(graphics, new Rectangle(fill.Right - 24, fill.Top - 12, 48, 30),
            (int)(50 + 60 * pulse), color);
    }

    private static void DrawColdLight(Graphics graphics, Rectangle fill, double seconds, string theme)
    {
        float pulse = 0.5f + 0.5f * (float)Math.Sin(seconds * (Math.PI * 2 / 5.2));
        Color color = theme == "cream" ? Color.FromArgb(120, 135, 140) :
            (theme == "glass" ? Color.FromArgb(90, 125, 132) : Color.FromArgb(95, 130, 140));
        DrawRadialGlow(graphics, new Rectangle(fill.Left - 8, fill.Top - 7, fill.Width + 16, 20),
            (int)(18 + 18 * pulse), color);
    }

    private static void DrawHeatFlow(Graphics graphics, Rectangle fill, double seconds, string theme)
    {
        float sweep = (float)((seconds % 1.8) / 1.8);
        int bandWidth = Math.Max(36, fill.Width / 3);
        int x = fill.Left - bandWidth + (int)(sweep * (fill.Width + bandWidth * 2));
        Rectangle band = new Rectangle(x, fill.Top, bandWidth, fill.Height);
        Color glow = theme == "cream" ? Color.FromArgb(255, 236, 200) :
            (theme == "glass" ? Color.FromArgb(255, 240, 205) : Color.FromArgb(255, 232, 190));
        using (LinearGradientBrush brush = new LinearGradientBrush(band, Color.FromArgb(0, glow), glow,
            LinearGradientMode.Horizontal))
        {
            ColorBlend blend = new ColorBlend(3);
            blend.Colors = new[] { Color.FromArgb(0, glow), Color.FromArgb(150, glow), Color.FromArgb(0, glow) };
            blend.Positions = new[] { 0f, 0.5f, 1f };
            brush.InterpolationColors = blend;
            graphics.FillRectangle(brush, band);
        }
    }

    private static void DrawColdSheen(Graphics graphics, Rectangle fill, double seconds, string theme)
    {
        float sweep = (float)((seconds % 8.0) / 8.0);
        int bandWidth = Math.Max(36, fill.Width / 3);
        int x = fill.Left - bandWidth + (int)(sweep * (fill.Width + bandWidth * 2));
        Rectangle band = new Rectangle(x, fill.Top, bandWidth, fill.Height);
        Color glow = theme == "cream" ? Color.FromArgb(225, 238, 242) : Color.FromArgb(220, 240, 246);
        using (LinearGradientBrush brush = new LinearGradientBrush(band, Color.FromArgb(0, glow), glow,
            LinearGradientMode.Horizontal))
        {
            ColorBlend blend = new ColorBlend(3);
            blend.Colors = new[] { Color.FromArgb(0, glow), Color.FromArgb(38, glow), Color.FromArgb(0, glow) };
            blend.Positions = new[] { 0f, 0.5f, 1f };
            brush.InterpolationColors = blend;
            graphics.FillRectangle(brush, band);
        }
    }

    private static void DrawFrostMottling(Graphics graphics, Rectangle fill, float opacity)
    {
        if (opacity <= 0.01f) return;
        int[] centers = { 32, 96, 166 };
        int[] widths = { 54, 72, 48 };
        for (int i = 0; i < centers.Length; i++)
        {
            int x = fill.Left + centers[i];
            if (x - widths[i] / 2 >= fill.Right) break;
            Rectangle patch = new Rectangle(x - widths[i] / 2, fill.Top - 2, widths[i], fill.Height + 4);
            int alpha = (int)((52 + i * 8) * opacity);
            DrawRadialGlow(graphics, patch, alpha, Color.FromArgb(228, 250, 253));
        }
    }

    private static void DrawIceCracks(Graphics graphics, Rectangle fill, float opacity)
    {
        if (opacity <= 0.01f || fill.Width < 40) return;
        int[] positions = { 42, 106, 168 };
        int[] leans = { 4, -3, 3 };
        using (Pen light = new Pen(Color.FromArgb((int)(135 * opacity), 236, 253, 255), 1.3f))
        using (Pen shade = new Pen(Color.FromArgb((int)(55 * opacity), 20, 55, 66), 1.3f))
        {
            for (int i = 0; i < positions.Length; i++)
            {
                int x = fill.Left + positions[i];
                if (x >= fill.Right) break;
                int top = fill.Top + 1, bottom = fill.Bottom - 1;
                int tip = x - leans[i];
                graphics.DrawLine(light, x, top, tip, bottom);
                graphics.DrawLine(shade, x + 1, top, tip + 1, bottom);
                if (i == 1)
                    graphics.DrawLine(light, x, (top + bottom) / 2, x + 6, (top + bottom) / 2 - 2);
                if (i == 2)
                    graphics.DrawLine(light, x, (top + bottom) / 2, x - 6, (top + bottom) / 2 + 2);
            }
        }
    }

    private static void DrawMoltenCore(Graphics graphics, Rectangle fill, string theme)
    {
        int coreHeight = Math.Max(3, fill.Height / 2);
        Rectangle core = new Rectangle(fill.Left, fill.Top + (fill.Height - coreHeight) / 2, fill.Width, coreHeight);
        Color glow = theme == "cream" ? Color.FromArgb(255, 244, 180) : Color.FromArgb(255, 252, 190);
        using (LinearGradientBrush brush = new LinearGradientBrush(core,
            Color.FromArgb(30, glow), glow, LinearGradientMode.Vertical))
        {
            ColorBlend blend = new ColorBlend(3);
            blend.Colors = new[] { Color.FromArgb(30, glow), Color.FromArgb(235, glow), Color.FromArgb(30, glow) };
            blend.Positions = new[] { 0f, 0.5f, 1f };
            brush.InterpolationColors = blend;
            graphics.FillRectangle(brush, core);
        }
    }

    private static void DrawStageTip(Graphics graphics, Rectangle fill, string theme, int stage)
    {
        Color color = stage == HeatHot
            ? (theme == "cream" ? Color.FromArgb(255, 220, 150) : Color.FromArgb(255, 225, 160))
            : (stage == HeatWarm ? Color.FromArgb(255, 220, 170) : Color.FromArgb(190, 230, 255));
        int alpha = stage == HeatHot ? 120 : (stage == HeatWarm ? 78 : 55);
        DrawRadialGlow(graphics, new Rectangle(fill.Right - 12, fill.Top - 3, 20, fill.Height + 6), alpha, color);
        using (SolidBrush brush = new SolidBrush(Color.FromArgb(stage == HeatHot ? 185 : (stage == HeatWarm ? 135 : 115), color)))
            graphics.FillRectangle(brush, fill.Right - 2, fill.Top + 1, 2, fill.Height - 2);
    }

    private static void DrawCoolGlow(Graphics graphics, Rectangle fill, double seconds, string theme)
    {
        float pulse = 0.5f + 0.5f * (float)Math.Sin(seconds * (Math.PI * 2 / 7.0));
        Color glow = theme == "cream" ? Color.FromArgb(115, 155, 170) : Color.FromArgb(115, 205, 255);
        DrawRadialGlow(graphics, new Rectangle(fill.Right - 16, fill.Top - 2, 26, fill.Height + 4),
            (int)(24 + 26 * pulse), glow);
        using (SolidBrush brush = new SolidBrush(Color.FromArgb((int)(42 + 30 * pulse), 195, 238, 255)))
        {
            graphics.FillRectangle(brush, fill.Left, fill.Top, fill.Width, 1);
            graphics.FillRectangle(brush, fill.Left, fill.Bottom - 1, fill.Width, 1);
        }
    }

    private static void DrawCoolMotes(Graphics graphics, Rectangle fill, double seconds, string theme)
    {
        if (fill.Width < 8) return;
        float[] xs = { 0.12f, 0.28f, 0.44f, 0.61f, 0.78f, 0.9f };
        float[] phases = { 0f, 2.1f, 4.3f, 1.2f, 3.4f, 5.1f };
        for (int i = 0; i < xs.Length; i++)
        {
            float x = fill.Left + fill.Width * xs[i];
            if (x >= fill.Right - 1) break;
            double phase = seconds * (Math.PI * 2 / (7.5 + i * 0.6)) + phases[i];
            float px = x + 3.2f * (float)Math.Sin(phase);
            float py = fill.Top + 2 + (i % 3) * 2.4f + 0.8f * (float)Math.Sin(phase * 1.6);
            int alpha = Math.Min(230, (int)(95 + 95 * (0.5 + 0.5 * Math.Sin(phase))));
            float size = i % 2 == 0 ? 2.5f : 1.8f;
            using (SolidBrush dot = new SolidBrush(Color.FromArgb(alpha, 205, 242, 255)))
                graphics.FillEllipse(dot, px, py, size, size);
            DrawRadialGlow(graphics, new Rectangle((int)(px - 4), (int)(py - 4), 10, 10), alpha / 3,
                Color.FromArgb(120, 210, 255));
        }
    }

    private static void DrawCoolHalo(Graphics graphics, Rectangle fill, double seconds, string theme)
    {
        float pulse = 0.5f + 0.5f * (float)Math.Sin(seconds * (Math.PI * 2 / 7.0));
        Color glow = theme == "cream" ? Color.FromArgb(95, 145, 160) : Color.FromArgb(95, 195, 250);
        DrawRadialGlow(graphics, new Rectangle(fill.Left - 8, fill.Top - 7, fill.Width + 16, fill.Height + 14),
            (int)(16 + 18 * pulse), glow);
        DrawRadialGlow(graphics, new Rectangle(fill.Right - 14, fill.Top - 6, 28, fill.Height + 12),
            (int)(28 + 28 * pulse), glow);
    }

    private static void DrawWarmHalo(Graphics graphics, Rectangle fill, double seconds, string theme)
    {
        float pulse = 0.5f + 0.5f * (float)Math.Sin(seconds * (Math.PI * 2 / 5.2));
        Color glow = theme == "cream" ? Color.FromArgb(230, 170, 95) : Color.FromArgb(255, 170, 75);
        DrawRadialGlow(graphics, new Rectangle(fill.Right - 16, fill.Top - 6, 34, fill.Height + 12),
            (int)(30 + 24 * pulse), glow);
    }

    private static void DrawHotHalo(Graphics graphics, Rectangle fill, double seconds, string theme)
    {
        float pulse = 0.5f + 0.5f * (float)Math.Sin(seconds * (Math.PI * 2 / 2.8));
        Color glow = theme == "cream" ? Color.FromArgb(255, 195, 120) : Color.FromArgb(255, 175, 70);
        DrawRadialGlow(graphics, new Rectangle(fill.Right - 18, fill.Top - 7, 38, fill.Height + 14),
            (int)(45 + 35 * pulse), glow);
        DrawRadialGlow(graphics, new Rectangle(fill.Left - 6, fill.Top - 4, fill.Width + 12, fill.Height + 8),
            (int)(12 + 10 * pulse), glow);
    }

    private static void DrawHotEmbers(Graphics graphics, Rectangle fill, double seconds, string theme, float opacity)
    {
        if (opacity <= 0.01f) return;
        for (int i = 0; i < 3; i++)
        {
            double phase = (seconds * 0.45 + i * 0.31) % 1.0;
            float x = fill.Right - 6 - i * 9 + 2f * (float)Math.Sin(seconds * 1.1 + i * 2);
            float y = fill.Top - 1 - (float)(phase * 12);
            int alpha = Math.Max(0, (int)((160 * (1 - phase)) * opacity));
            float size = 1.5f + (float)(phase * 1.8);
            using (SolidBrush ember = new SolidBrush(Color.FromArgb(alpha, 255, 215, 110)))
                graphics.FillEllipse(ember, x, y, size, size);
        }
    }

    private static void DrawBurnHalo(Graphics graphics, Rectangle fill, double seconds, string theme)
    {
        float pulse = 0.5f + 0.5f * (float)Math.Sin(seconds * (Math.PI * 2 / 2.8));
        DrawRadialGlow(graphics, new Rectangle(fill.Left - 8, fill.Top - 8, fill.Width + 16, fill.Height + 16),
            (int)(40 + 30 * pulse), Color.FromArgb(255, 150, 45));
        DrawRadialGlow(graphics, new Rectangle(fill.Right - 22, fill.Top - 10, 44, fill.Height + 20),
            (int)(55 + 45 * pulse), Color.FromArgb(255, 190, 70));
    }

    private static void DrawFrostHalo(Graphics graphics, Rectangle fill, double seconds, string theme)
    {
        float pulse = 0.5f + 0.5f * (float)Math.Sin(seconds * (Math.PI * 2 / 5.2));
        Color glow = theme == "cream" ? Color.FromArgb(120, 150, 155) : Color.FromArgb(100, 190, 220);
        DrawRadialGlow(graphics, new Rectangle(fill.Left - 8, fill.Top - 8, fill.Width + 16, fill.Height + 16),
            (int)(26 + 18 * pulse), glow);
        DrawRadialGlow(graphics, new Rectangle(fill.Right - 18, fill.Top - 6, 34, fill.Height + 12),
            (int)(20 + 16 * pulse), glow);
    }

    private static void DrawStageSheen(Graphics graphics, Rectangle fill, double seconds, string theme, int stage)
    {
        double period = stage == HeatHot ? 3.4 : (stage == HeatWarm ? 5.2 : 8.0);
        float sweep = (float)((seconds % period) / period);
        int bandWidth = Math.Max(24, fill.Width / 4);
        int x = fill.Left - bandWidth + (int)(sweep * (fill.Width + bandWidth * 2));
        Rectangle band = new Rectangle(x, fill.Top, bandWidth, fill.Height);
        Color glow = stage == HeatHot
            ? (theme == "cream" ? Color.FromArgb(255, 225, 170) : Color.FromArgb(255, 220, 150))
            : (stage == HeatWarm ? Color.FromArgb(255, 218, 165) : (theme == "cream" ? Color.FromArgb(200, 235, 245) : Color.FromArgb(180, 225, 255)));
        int alpha = stage == HeatHot ? 70 : (stage == HeatWarm ? 46 : 40);
        using (LinearGradientBrush brush = new LinearGradientBrush(band, Color.FromArgb(0, glow), glow,
            LinearGradientMode.Horizontal))
        {
            ColorBlend blend = new ColorBlend(3);
            blend.Colors = new[] { Color.FromArgb(0, glow), Color.FromArgb(alpha, glow), Color.FromArgb(0, glow) };
            blend.Positions = new[] { 0f, 0.5f, 1f };
            brush.InterpolationColors = blend;
            graphics.FillRectangle(brush, band);
        }
    }

    private static void DrawFrostArcs(Graphics graphics, Rectangle fill, double seconds, float opacity)
    {
        if (opacity <= 0.01f) return;
        float shimmer = 0.55f + 0.35f * (float)Math.Abs(Math.Sin(seconds * 0.7));
        int alpha = (int)(135 * opacity * shimmer);
        using (Pen corePen = new Pen(Color.FromArgb(alpha, 220, 250, 255), 1.2f))
        using (Pen glowPen = new Pen(Color.FromArgb((int)(38 * opacity * shimmer), 170, 230, 245), 4f))
        {
            corePen.StartCap = corePen.EndCap = LineCap.Round;
            glowPen.StartCap = glowPen.EndCap = LineCap.Round;
            const int count = 26;
            PointF[] top = new PointF[count];
            PointF[] bottom = new PointF[count];
            float x = fill.Left;
            for (int i = 0; i < count; i++)
            {
                float jitter = (1.2f + 1.6f * (0.5f + 0.5f * (float)Math.Sin(seconds * 0.9 + i * 2.1))) *
                    (float)Math.Sin(seconds * 1.1 + i * 1.7);
                top[i] = new PointF(x, fill.Top - 1 + jitter);
                bottom[i] = new PointF(x, fill.Bottom + 0.5f - jitter * 0.4f);
                float step = fill.Width * (0.03f + 0.07f * (0.5f + 0.5f * (float)Math.Sin(i * 1.3 + seconds * 0.8)));
                x = i == count - 2 ? fill.Right : Math.Min(fill.Right, x + step);
            }
            graphics.DrawLines(glowPen, top);
            graphics.DrawLines(corePen, top);
            graphics.DrawLines(glowPen, bottom);
            graphics.DrawLines(corePen, bottom);
            int[] branches = { 4, 14, 21 };
            foreach (int index in branches)
            {
                PointF point = top[index];
                graphics.DrawLine(glowPen, point, new PointF(point.X + 5, point.Y - 4));
                graphics.DrawLine(corePen, point, new PointF(point.X + 5, point.Y - 4));
            }
            PointF branch = bottom[20];
            graphics.DrawLine(corePen, branch, new PointF(branch.X - 5, branch.Y - 3));
        }
    }

    private static void DrawLightning(Graphics graphics, Rectangle fill, double seconds, string theme, float opacity)
    {
        if (opacity <= 0.01f) return;
        DrawFireWisps(graphics, fill, seconds, theme, opacity);
        float flash = 0.35f + 0.65f * (float)Math.Abs(Math.Sin(seconds * 4.7));
        int alpha = (int)(255 * opacity * flash);
        Color core = theme == "cream"
            ? Color.FromArgb(alpha, 255, 250, 190)
            : Color.FromArgb(alpha, 255, 253, 200);
        Color glow = Color.FromArgb((int)(82 * opacity * flash), 255, 205, 70);
        using (Pen corePen = new Pen(core, 1.25f))
        using (Pen glowPen = new Pen(glow, 4.2f))
        {
            corePen.StartCap = corePen.EndCap = LineCap.Round;
            glowPen.StartCap = glowPen.EndCap = LineCap.Round;
            const int count = 26;
            PointF[] top = new PointF[count];
            PointF[] bottom = new PointF[count];
            float x = fill.Left;
            for (int i = 0; i < count; i++)
            {
                float jitter = (1.4f + 2.2f * (0.5f + 0.5f * (float)Math.Sin(seconds * 5.3 + i * 2.7))) *
                    (float)Math.Sin(seconds * 6.5 + i * 2.3);
                top[i] = new PointF(x, fill.Top - 1 + jitter);
                bottom[i] = new PointF(x, fill.Bottom + 0.5f - jitter * 0.45f);
                float step = fill.Width * (0.025f + 0.06f * (0.5f + 0.5f * (float)Math.Sin(i * 1.7 + seconds * 2.1)));
                x = i == count - 2 ? fill.Right : Math.Min(fill.Right, x + step);
            }
            graphics.DrawLines(glowPen, top);
            graphics.DrawLines(corePen, top);
            graphics.DrawLines(glowPen, bottom);
            graphics.DrawLines(corePen, bottom);
            int[] branches = { 4, 11, 19, 23 };
            foreach (int index in branches)
            {
                PointF point = top[index];
                float bx = point.X + (index % 2 == 0 ? 6 : -6);
                float by = point.Y - 5;
                graphics.DrawLine(glowPen, point, new PointF(bx, by));
                graphics.DrawLine(corePen, point, new PointF(bx, by));
                graphics.DrawLine(corePen, new PointF(bx, by), new PointF(bx + 4, by - 2));
            }
            PointF branch = bottom[18];
            graphics.DrawLine(glowPen, branch, new PointF(branch.X - 6, branch.Y - 4));
            graphics.DrawLine(corePen, branch, new PointF(branch.X - 6, branch.Y - 4));
        }
    }

    private static void DrawFireWisps(Graphics graphics, Rectangle fill, double seconds, string theme, float opacity)
    {
        float[] positions = { 0.08f, 0.27f, 0.48f, 0.7f, 0.89f };
        float[] widths = { 10f, 17f, 12f, 19f, 11f };
        float[] heights = { 8f, 14f, 10f, 16f, 9f };
        for (int i = 0; i < positions.Length; i++)
        {
            float shift = 0.015f * (float)Math.Sin(seconds * 1.3 + i * 1.9);
            float cx = fill.Left + fill.Width * (positions[i] + shift);
            float height = heights[i] * (0.7f + 0.3f * (0.5f + 0.5f * (float)Math.Sin(seconds * 2.1 + i)));
            Rectangle plume = new Rectangle((int)(cx - widths[i] / 2), (int)(fill.Top - height),
                (int)widths[i], (int)height + 4);
            Color warm = theme == "cream" ? Color.FromArgb(230, 180, 80) : Color.FromArgb(255, 205, 60);
            DrawRadialGlow(graphics, plume, (int)(70 * opacity), warm);
        }
    }

    private static void DrawBurnEmbers(Graphics graphics, Rectangle fill, double seconds, string theme, float opacity)
    {
        if (opacity <= 0.01f) return;
        for (int i = 0; i < 8; i++)
        {
            double phase = (seconds * 0.5 + i * 0.17) % 1.0;
            float x = fill.Right - 22 - i * 24 + 3f * (float)Math.Sin(seconds * 0.9 + i * 2);
            float y = fill.Top - 2 - (float)(phase * 18);
            int alpha = Math.Max(0, (int)((220 * (1 - phase)) * opacity));
            float size = 2.0f + (float)(phase * 2.4);
            using (SolidBrush ember = new SolidBrush(Color.FromArgb(alpha, 255, 210, 90)))
                graphics.FillEllipse(ember, x, y, size, size);
        }
    }

    private static void DrawHeatWaves(Graphics graphics, Rectangle fill, double seconds, string theme, float opacity)
    {
        if (opacity <= 0.01f) return;
        int start = fill.Left + (int)(fill.Width * 0.64);
        int span = Math.Max(30, fill.Right - start);
        DrawRadialGlow(graphics, new Rectangle(start - 6, fill.Top - 10, span + 12, 22), (int)(32 * opacity),
            theme == "cream" ? Color.FromArgb(200, 140, 80) : Color.FromArgb(230, 150, 70));
        for (int i = 0; i < 5; i++)
        {
            double phase = seconds * (Math.PI * 2 / 3.4) + i * 1.45;
            float rise = 4f + 6f * (0.5f + 0.5f * (float)Math.Sin(phase));
            int width = span / 2 + 16;
            int x = start + i * (span / 6) - 7;
            Rectangle band = new Rectangle(x, (int)(fill.Top - rise - 4), width, (int)(14 + rise));
            Color warm = theme == "cream" ? Color.FromArgb(215, 150, 85) :
                (theme == "glass" ? Color.FromArgb(255, 185, 95) : Color.FromArgb(245, 160, 75));
            int alpha = (int)((75 + 65 * (0.5 + 0.5 * Math.Sin(phase + 0.9))) * opacity);
            DrawRadialGlow(graphics, band, alpha, warm);
        }
    }

    private static void DrawLeadingEdge(Graphics graphics, Rectangle fill, double seconds, bool hot, string theme)
    {
        if (hot)
        {
            float pulse = 0.5f + 0.5f * (float)Math.Sin(seconds * (Math.PI * 2 / 2.4));
            int alpha = (int)(150 + 80 * pulse);
            Color color = theme == "cream"
                ? Color.FromArgb(alpha, 255, 238, 205)
                : Color.FromArgb(alpha, 255, 246, 220);
            using (SolidBrush brush = new SolidBrush(color))
                graphics.FillRectangle(brush, fill.Right - 2, fill.Top, 2, fill.Height);
        }
        else
        {
            using (SolidBrush brush = new SolidBrush(Color.FromArgb(72, 232, 251, 253)))
            {
                graphics.FillRectangle(brush, fill.Left, fill.Top, fill.Width, 1);
                graphics.FillRectangle(brush, fill.Left, fill.Bottom - 1, fill.Width, 1);
            }
        }
    }

    private static Color Hex(string value)
    {
        return Color.FromArgb(
            Convert.ToInt32(value.Substring(1, 2), 16),
            Convert.ToInt32(value.Substring(3, 2), 16),
            Convert.ToInt32(value.Substring(5, 2), 16));
    }

    private static GraphicsPath RoundedRectangle(Rectangle rect, int radius)
    {
        GraphicsPath path = new GraphicsPath();
        int diameter = radius * 2;
        path.AddArc(rect.Left, rect.Top, diameter, diameter, 180, 90);
        path.AddArc(rect.Right - diameter, rect.Top, diameter, diameter, 270, 90);
        path.AddArc(rect.Right - diameter, rect.Bottom - diameter, diameter, diameter, 0, 90);
        path.AddArc(rect.Left, rect.Bottom - diameter, diameter, diameter, 90, 90);
        path.CloseFigure();
        return path;
    }
}
