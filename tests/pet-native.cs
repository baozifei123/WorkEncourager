using System;
using System.Collections;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Windows.Forms;

public static class PetNativeTests
{
    [DllImport("user32.dll")]
    private static extern bool IsWindowVisible(IntPtr window);
    [DllImport("user32.dll")]
    private static extern bool IsIconic(IntPtr window);
    [DllImport("user32.dll")]
    private static extern bool ShowWindow(IntPtr window, int command);

    [STAThread]
    public static int Main(string[] args)
    {
        string directory = args[0], assets = args[1];
        TestSkinFrames(directory, assets);
        Rectangle work = new Rectangle(0, 0, 1920, 1080);
        Rectangle pet = new Rectangle(1600, 800, 180, 240);
        Rectangle beside = MiniInfoForm.BoundsFor(pet, work, MiniInfoForm.CardWidth, MiniInfoForm.CardHeight, 8);
        if (beside.Left != pet.Left - MiniInfoForm.CardWidth - 8) throw new Exception("Mini card should sit left of the pet");
        if (beside.Bottom != pet.Bottom) throw new Exception("Mini card should align with the pet's bottom");
        Rectangle leftEdge = MiniInfoForm.BoundsFor(new Rectangle(20, 800, 180, 240), work, MiniInfoForm.CardWidth, MiniInfoForm.CardHeight, 8);
        if (leftEdge.Left != 208) throw new Exception("Mini card should move to the right at the left edge");
        Rectangle bottomEdge = MiniInfoForm.BoundsFor(new Rectangle(1600, 1000, 180, 240), work, MiniInfoForm.CardWidth, MiniInfoForm.CardHeight, 8);
        if (bottomEdge.Bottom != work.Bottom) throw new Exception("Mini card should stay inside the work area");
        Rectangle narrow = MiniInfoForm.BoundsFor(new Rectangle(10, 500, 180, 240), new Rectangle(0, 0, 300, 900), MiniInfoForm.CardWidth, MiniInfoForm.CardHeight, 8);
        if (narrow.Left != 0 || narrow.Right > 300) throw new Exception("Mini card should clamp to a narrow work area");
        if (MiniInfoForm.NextVisibleMode(1) != 2 || MiniInfoForm.NextVisibleMode(2) != 1 || MiniInfoForm.NextVisibleMode(0) != 1)
            throw new Exception("The mini mode shortcut should toggle always and hover without making a hidden card unreachable");
        if (MiniInfoForm.CompactStatus("接近计划工时") != "近目标" || MiniInfoForm.CompactStatus("加班中") != "加班中")
            throw new Exception("Compact mini status labels should fit beside the quick controls");
        if (MiniInfoForm.HeatStage("active", 0, true) != MiniInfoForm.HeatCool ||
            MiniInfoForm.HeatStage("active", 59, true) != MiniInfoForm.HeatCool ||
            MiniInfoForm.HeatStage("active", 60, true) != MiniInfoForm.HeatWarm ||
            MiniInfoForm.HeatStage("active", 89, true) != MiniInfoForm.HeatWarm ||
            MiniInfoForm.HeatStage("active", 90, true) != MiniInfoForm.HeatHot ||
            MiniInfoForm.HeatStage("active", 99, true) != MiniInfoForm.HeatHot ||
            MiniInfoForm.HeatStage("paused", 0, false) != MiniInfoForm.HeatFrozen ||
            MiniInfoForm.HeatStage("idle", 50, true) != MiniInfoForm.HeatFrozen ||
            MiniInfoForm.HeatStage("waiting", 100, true) != MiniInfoForm.HeatFrozen ||
            MiniInfoForm.HeatStage("active", 40, true) != MiniInfoForm.HeatCool ||
            MiniInfoForm.HeatStage("active", 65, true) != MiniInfoForm.HeatWarm ||
            MiniInfoForm.HeatStage("urgent", 92, true) != MiniInfoForm.HeatHot ||
            MiniInfoForm.HeatStage("overtime", 100, true) != MiniInfoForm.HeatBurn ||
            MiniInfoForm.HeatStage("overtime-steady", 100, true) != MiniInfoForm.HeatBurn ||
            MiniInfoForm.HeatStage("overtime", 75, true) != MiniInfoForm.HeatWarm ||
            MiniInfoForm.HeatStage("active", 100, true) != MiniInfoForm.HeatBurn ||
            MiniInfoForm.HeatStage("paused", 100, false) != MiniInfoForm.HeatFrozen ||
            MiniInfoForm.HeatStage("idle", 100, true) != MiniInfoForm.HeatFrozen ||
            MiniInfoForm.HeatStage("waiting", 30, true) != MiniInfoForm.HeatFrozen ||
            MiniInfoForm.HeatStage("active", 55, false) != MiniInfoForm.HeatFrozen)
            throw new Exception("Mini card heat should burn at the target, freeze while paused or idle, and warm by progress");
        if (!MiniInfoForm.Animates(MiniInfoForm.HeatBurn, true) || MiniInfoForm.Animates(MiniInfoForm.HeatBurn, false) ||
            !MiniInfoForm.Animates(MiniInfoForm.HeatFrozen, true) || MiniInfoForm.Animates(MiniInfoForm.HeatHot, true))
            throw new Exception("Only burning and frozen bars should animate, and only when motion is enabled");
        if (MiniInfoForm.HeaderLabel("¥ …48.3712", "2.00 / 8.00 小时") != "今日赚到" ||
            MiniInfoForm.HeaderLabel("+42.50 EXP", "Lv.4 · 参考超 82% · +48m") != "Lv.4 成长中" ||
            MiniInfoForm.HeaderLabel("+75.00 EXP", "休息日 · Lv.2 · 参考超 77% · +45m") != "Lv.2 休息日成长")
            throw new Exception("Mini card header should switch to growth level or rest-day growth during growth mode");
        if (MiniInfoForm.DisplayDetail("¥ …48.3712", "2.00 / 8.00 小时") != "2.00 / 8.00 小时" ||
            MiniInfoForm.DisplayDetail("+42.50 EXP", "Lv.4 · 参考超 82% · +48m") != "参考超 82% · +48m" ||
            MiniInfoForm.DisplayDetail("+75.00 EXP", "休息日 · Lv.2 · 参考超 77% · +45m") != "参考超 77% · +45m")
            throw new Exception("Mini card detail should strip level and rest prefixes already shown in the header");
        if (MiniInfoForm.EffectiveHeatStage("overtime", 25, true, true) != MiniInfoForm.HeatBurn ||
            MiniInfoForm.EffectiveHeatStage("paused", 25, false, true) != MiniInfoForm.HeatFrozen ||
            MiniInfoForm.EffectiveHeatStage("active", 25, true, false) != MiniInfoForm.HeatCool)
            throw new Exception("Growth mode progress should keep burning while tracking and freeze when paused");
        if (!MiniInfoForm.IsModeArea(new Point(150, 10)) || !MiniInfoForm.IsTrackingArea(new Point(190, 10)))
            throw new Exception("The mini card mode and tracking controls should have separate click areas");
        if (MiniInfoForm.IsAmountArea(new Point(150, 10)) || MiniInfoForm.IsTrackingArea(new Point(150, 10)) ||
            MiniInfoForm.IsAmountArea(new Point(190, 10)) || MiniInfoForm.IsModeArea(new Point(190, 10)))
            throw new Exception("Header controls must not overlap the amount or each other");
        using (MiniInfoForm mini = new MiniInfoForm(false))
        {
            int opened = 0, amounts = 0, menus = 0, mode = 0, tracking = 0;
            mini.OpenRequested += delegate { opened++; };
            mini.AmountRequested += delegate { amounts++; };
            mini.ModeRequested += delegate { mode++; };
            mini.TrackingRequested += delegate { tracking++; };
            mini.MenuRequested += delegate { menus++; };
            MethodInfo click = typeof(MiniInfoForm).GetMethod("OnMouseUp", BindingFlags.Instance | BindingFlags.NonPublic);
            if (click == null) throw new Exception("Missing mini card click handler");
            click.Invoke(mini, new object[] { new MouseEventArgs(MouseButtons.Left, 1, 150, 10, 0) });
            click.Invoke(mini, new object[] { new MouseEventArgs(MouseButtons.Left, 1, 190, 10, 0) });
            click.Invoke(mini, new object[] { new MouseEventArgs(MouseButtons.Left, 1, 20, 30, 0) });
            click.Invoke(mini, new object[] { new MouseEventArgs(MouseButtons.Left, 1, 20, 70, 0) });
            click.Invoke(mini, new object[] { new MouseEventArgs(MouseButtons.Right, 1, 20, 30, 0) });
            if (amounts != 1 || opened != 1 || menus != 1 || mode != 1 || tracking != 1)
                throw new Exception("Mini card buttons, amount masking, body opening, and right-click routing should stay separate");
        }
        if (WorkBankPet.SelectFrame("active", false, 49) != "normal") throw new Exception("Before halfway the pet should rest");
        if (WorkBankPet.SelectFrame("active", false, 50) != "working") throw new Exception("Halfway should show the working pose");
        if (WorkBankPet.SelectFrame("urgent", false, 90) != "sprint") throw new Exception("Ninety percent should show the sprint pose");
        if (WorkBankPet.SelectFrame("overtime", false, 100) != "fight") throw new Exception("Early overtime should use the fighting pose");
        if (WorkBankPet.SelectFrame("overtime-steady", false, 100) != "working") throw new Exception("Later overtime should use the working pose");
        if (WorkBankPet.SelectFrame("overtime", true, 100) != "wave") throw new Exception("The open panel should take pose precedence during overtime");
        if (WorkBankPet.FightFrameRaised(true, 0) || !WorkBankPet.FightFrameRaised(true, 400) ||
            WorkBankPet.FightFrameRaised(true, 800) || !WorkBankPet.FightFrameRaised(true, 3999) ||
            WorkBankPet.FightFrameRaised(true, 4000) || WorkBankPet.FightFrameRaised(false, 400) ||
            WorkBankPet.FightFrameRaised(true, -1))
            throw new Exception("Fighting pose should alternate briefly and respect the motion setting");
        MethodInfo raise = typeof(WorkBankPet).GetMethod("CreateRaisedFrame", BindingFlags.Static | BindingFlags.NonPublic);
        if (raise == null) throw new Exception("Missing raised frame creator");
        using (Bitmap image = new Bitmap(10, 10, PixelFormat.Format32bppPArgb))
        {
            image.SetPixel(5, 6, Color.Red);
            using (Bitmap raised = (Bitmap)raise.Invoke(null, new object[] { image }))
            {
                if (raised.Size != image.Size || raised.GetPixel(5, 3).R != 255 || raised.GetPixel(5, 6).A != 0)
                    throw new Exception("Raised frame should move the artwork by three pixels without moving or resizing the window");
                if (image.GetPixel(5, 6).R != 255) throw new Exception("Raised frame must not change the original artwork");
            }
        }
        if (WorkBankPet.SelectFrame("celebrate", false, 100) != "celebrate") throw new Exception("Sign-off should celebrate");
        if (WorkBankPet.SelectFrame("celebrate", true, 100) != "wave") throw new Exception("The open panel should take pose precedence");
        if (WorkBankPet.SelectFrame("idle", false, 95) != "tired") throw new Exception("Idle should show the tired pose");
        if (WorkBankPet.SelectFrame("paused", false, 95) != "tired") throw new Exception("Paused should show the tired pose");
        if (WorkBankPet.SessionChangeCommand(7) != "session|locked" || WorkBankPet.SessionChangeCommand(8) != "session|unlocked" ||
            WorkBankPet.SessionChangeCommand(5) != null)
            throw new Exception("Only current-session lock and unlock events should be forwarded");
        string noticeFile = Path.Combine(directory, "unicode.notice");
        File.WriteAllText(noticeFile, "goal|一天房租，赚到了 ✓", Encoding.Unicode);
        if (WorkBankPet.ReadNotice(noticeFile) != "goal|一天房租，赚到了 ✓")
            throw new Exception("Unicode goal notices should decode correctly");
        if (WorkBankPet.NoticeMessage("goal|一天房租，赚到了 ✓") != "一天房租，赚到了 ✓" ||
            WorkBankPet.NoticeMessage("hour") != "又走过一个整点，活跃工时已记账。" ||
            WorkBankPet.NoticeMessage("rest") != "已累计记录一段时间，喝水休息一下吧；右键菜单可稍后提醒。" ||
            WorkBankPet.NoticeMessage("attention") != "请打开工时卡片查看提示。")
            throw new Exception("Goal notices should pass through while legacy codes keep their messages");
        TestNotificationQueue(directory);
        TestPetNoticeBubble();
        DateTime watchdogNow = DateTime.UtcNow;
        if (WorkBankPet.AliveGrace(TimeSpan.FromSeconds(20)) != TimeSpan.FromSeconds(10))
            throw new Exception("A stalled pet timer must open a grace window");
        if (WorkBankPet.AliveGrace(TimeSpan.FromSeconds(-5)) != TimeSpan.FromSeconds(10))
            throw new Exception("A backward clock jump must also open a grace window");
        if (WorkBankPet.AliveGrace(TimeSpan.FromMilliseconds(200)) != TimeSpan.Zero)
            throw new Exception("Normal pet ticks must not defer heartbeat checks");
        if (WorkBankPet.ShouldCloseForMissingAlive(1) || WorkBankPet.ShouldCloseForMissingAlive(4) || !WorkBankPet.ShouldCloseForMissingAlive(5))
            throw new Exception("A single transient missing alive check must not close the pet");
        string atomicPath = Path.Combine(directory, "atomic.beat");
        if (!WorkBankPet.WriteFileAtomic(atomicPath, "1000000000001") || File.ReadAllText(atomicPath) != "1000000000001" ||
            !WorkBankPet.WriteFileAtomic(atomicPath, "1000000000002") || File.ReadAllText(atomicPath) != "1000000000002" ||
            File.Exists(atomicPath + ".tmp"))
            throw new Exception("Atomic file replacement must update content cleanly without leaving temporary files");
        if (!WorkBankPet.HeartbeatExpired(watchdogNow, watchdogNow.AddSeconds(-61), watchdogNow.AddSeconds(-1)))
            throw new Exception("A genuinely stale heartbeat should expire after the grace window");
        if (WorkBankPet.HeartbeatExpired(watchdogNow, watchdogNow.AddSeconds(-61), watchdogNow.AddSeconds(5)))
            throw new Exception("A stall grace window must suppress heartbeat expiry");
        if (WorkBankPet.HeartbeatExpired(watchdogNow, watchdogNow.AddSeconds(-30), watchdogNow.AddSeconds(-1)))
            throw new Exception("A short heartbeat delay should not expire the pet");
        TestProgressEffects();
        TestCardAtmospheres();
        TestDetailTextFit();
        TestTray(directory, assets);
        Console.WriteLine("Pet skin selection, aspect ratio, transparency, same-skin fallback, mini card controls, session events and click routing passed.");
        Console.WriteLine("Notification FIFO, temporary-file filtering, retry, fallback, and cleanup passed.");
        Console.WriteLine("Pet bubble timing, no-activate style, moving anchor, geometry, and non-overlap passed.");
        Console.WriteLine("Tray visibility, restore, external window changes and exit routing passed.");
        return 0;
    }

    private static void TestNotificationQueue(string directory)
    {
        string queue = Path.Combine(directory, "notice-queue");
        Directory.CreateDirectory(queue);
        string first = Path.Combine(queue, "0000000000000001-first.notice");
        string second = Path.Combine(queue, "0000000000000002-second.notice");
        string incomplete = Path.Combine(queue, "0000000000000000-incomplete.tmp");
        File.WriteAllText(first, "goal|first", Encoding.Unicode);
        File.WriteAllText(second, "attention", Encoding.Unicode);
        File.WriteAllText(incomplete, "goal|unfinished", Encoding.Unicode);
        string[] pending = WorkBankPet.PendingNoticeFiles(queue);
        if (pending.Length != 2 || pending[0] != first || pending[1] != second)
            throw new Exception("The notice reader should ignore temporary files and preserve arrival order");

        int retryCalls = 0;
        bool shown = WorkBankPet.TryPresentNextNotice(queue, delegate(string message)
        {
            retryCalls++;
            if (message != "first") throw new Exception("The earliest goal should be presented first");
            return false;
        }, delegate(string message) { return false; });
        if (shown || !File.Exists(first) || retryCalls != 1)
            throw new Exception("A notice should remain queued when neither presentation path succeeds");

        int fallbackCalls = 0;
        shown = WorkBankPet.TryPresentNextNotice(queue, delegate(string message)
        {
            throw new InvalidOperationException("Primary display unavailable");
        }, delegate(string message)
        {
            fallbackCalls++;
            return message == "first";
        });
        if (!shown || File.Exists(first) || fallbackCalls != 1)
            throw new Exception("Fallback display should acknowledge and remove the earliest notice");

        string nextMessage = "";
        shown = WorkBankPet.TryPresentNextNotice(queue, delegate(string message)
        {
            nextMessage = message;
            return true;
        }, null);
        if (!shown || nextMessage != "请打开工时卡片查看提示。" || File.Exists(second))
            throw new Exception("Successful display should remove the next notice without skipping FIFO order");

        WorkBankPet.DeleteNoticeDirectory(queue);
        if (Directory.Exists(queue)) throw new Exception("The per-session notification directory should be cleaned up");
    }

    private static void TestPetNoticeBubble()
    {
        Rectangle work = new Rectangle(0, 0, 1920, 1080);
        Rectangle pet = new Rectangle(1600, 800, 180, 240);
        Rectangle above = PetNoticeBubble.BoundsFor(pet, work);
        AssertBubbleGeometry(pet, work, above, "normal placement");
        if (above.Bottom > pet.Top) throw new Exception("The bubble should sit above the pet when there is room");

        Rectangle topEdgePet = new Rectangle(20, 5, 180, 240);
        Rectangle below = PetNoticeBubble.BoundsFor(topEdgePet, work);
        AssertBubbleGeometry(topEdgePet, work, below, "top edge placement");
        if (below.Top < topEdgePet.Bottom) throw new Exception("At the top edge the bubble should move below the pet");

        Rectangle bottomEdgePet = new Rectangle(1650, 820, 180, 240);
        Rectangle bottomEdge = PetNoticeBubble.BoundsFor(bottomEdgePet, work);
        AssertBubbleGeometry(bottomEdgePet, work, bottomEdge, "bottom edge placement");
        if (bottomEdge.Bottom > bottomEdgePet.Top) throw new Exception("At the bottom edge the bubble should move above the pet");

        Rectangle leftPet = new Rectangle(0, 400, 180, 240);
        Rectangle leftBubble = PetNoticeBubble.BoundsFor(leftPet, work);
        AssertBubbleGeometry(leftPet, work, leftBubble, "left edge placement");
        Rectangle rightPet = new Rectangle(1740, 400, 180, 240);
        Rectangle rightBubble = PetNoticeBubble.BoundsFor(rightPet, work);
        AssertBubbleGeometry(rightPet, work, rightBubble, "right edge placement");

        using (PetNoticeBubble bubble = new PetNoticeBubble())
        {
            PropertyInfo noActivate = typeof(PetNoticeBubble).GetProperty("ShowWithoutActivation", BindingFlags.Instance | BindingFlags.NonPublic);
            PropertyInfo paramsProperty = typeof(PetNoticeBubble).GetProperty("CreateParams", BindingFlags.Instance | BindingFlags.NonPublic);
            if (noActivate == null || !(bool)noActivate.GetValue(bubble, null))
                throw new Exception("The notice bubble must show without activating");
            if (paramsProperty == null || ((((CreateParams)paramsProperty.GetValue(bubble, null)).ExStyle & 0x08000000) == 0))
                throw new Exception("The native window style must include WS_EX_NOACTIVATE");

            bubble.UpdatePetBounds(pet, work);
            Rectangle firstBounds = bubble.Bounds;
            DateTime shownAt = DateTime.UtcNow;
            if (!bubble.ShowMessage("一天房租，赚到了 ✓", pet, work, shownAt))
                throw new Exception("The pet bubble should display its readable message");
            if (bubble.VisibleUntil < shownAt.AddMilliseconds(PetNoticeBubble.MinimumDisplayMilliseconds) ||
                bubble.CanShowNext(shownAt.AddMilliseconds(PetNoticeBubble.MinimumDisplayMilliseconds - 1)))
                throw new Exception("A notification must remain active for at least five seconds");

            Rectangle movedPet = new Rectangle(900, 350, 180, 240);
            bubble.UpdatePetBounds(movedPet, work);
            if (bubble.Bounds == firstBounds || bubble.Bounds.IntersectsWith(movedPet))
                throw new Exception("The visible bubble should follow the moved pet without overlap");
            bubble.Hide();
        }
    }

    private static void AssertBubbleGeometry(Rectangle pet, Rectangle work, Rectangle bubble, string label)
    {
        if (!work.Contains(bubble) || bubble.IntersectsWith(pet) ||
            bubble.Width != PetNoticeBubble.BubbleWidth || bubble.Height != PetNoticeBubble.BubbleHeight)
            throw new Exception("Invalid or overlapping bubble geometry for " + label);
    }

    private static void SaveSolidPng(string path, Color color)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(path));
        using (Bitmap image = new Bitmap(40, 40, PixelFormat.Format32bppArgb))
        {
            using (Graphics graphics = Graphics.FromImage(image)) graphics.Clear(color);
            image.Save(path, ImageFormat.Png);
        }
    }

    private static void CopyDefaultFrames(string source, string destination)
    {
        Directory.CreateDirectory(destination);
        string[] files = { "whale-character.png", "whale-blink.png", "whale-tired.png", "whale-wave.png",
            "whale-celebrate.png", "whale-working.png", "whale-sprint.png", "whale-fight.png" };
        foreach (string file in files) File.Copy(Path.Combine(source, file), Path.Combine(destination, file), true);
    }

    private static void DisposeFrames(Bitmap[] frames)
    {
        if (frames == null) return;
        foreach (Bitmap frame in frames) if (frame != null) frame.Dispose();
    }

    private static void TestSkinFrames(string directory, string assets)
    {
        string resolved;
        Bitmap[] defaults = WorkBankPet.LoadSkinFrames(assets, "default", out resolved);
        if (resolved != "default" || defaults.Length != 8) throw new Exception("The default skin must load its complete pose set");
        foreach (Bitmap frame in defaults)
            if (frame.Size != new Size(180, 240) || frame.GetPixel(0, 0).A != 0 || frame.GetPixel(90, 120).A == 0)
                throw new Exception("Default pet frames must keep their transparent 180x240 bounds");
        Color defaultCenter = defaults[0].GetPixel(90, 120);

        string invalidId = WorkBankPet.SkinIdFromState("active|1|skin=not-installed", true);
        if (invalidId != "default" || WorkBankPet.SkinIdFromState("active|1", false) != "default" ||
            WorkBankPet.SkinIdFromState("active|1", true) != "custom" ||
            WorkBankPet.SkinIdFromState("active|1|skin=warm-assistant", false) != "warm-assistant")
            throw new Exception("Pet state must validate skin IDs and keep the legacy custom-image default");

        string customDirectory = Path.Combine(directory, "custom-skin");
        CopyDefaultFrames(assets, customDirectory);
        string customPath = Path.Combine(customDirectory, "custom-character.png");
        SaveSolidPng(customPath, Color.Red);
        byte[] customBefore = File.ReadAllBytes(customPath);
        Bitmap[] customFrames = WorkBankPet.LoadSkinFrames(customDirectory, "custom", out resolved);
        if (resolved != "custom") throw new Exception("An explicitly selected custom image must load as the static skin");
        foreach (Bitmap frame in customFrames)
            if (frame.GetPixel(90, 120).ToArgb() != Color.Red.ToArgb())
                throw new Exception("The custom image must remain static across every pet pose");
        if (!StructuralComparisons.StructuralEqualityComparer.Equals(customBefore, File.ReadAllBytes(customPath)))
            throw new Exception("Loading a custom image must not modify the user's file");
        DisposeFrames(customFrames);

        Bitmap[] chosenDefault = WorkBankPet.LoadSkinFrames(customDirectory, "default", out resolved);
        if (resolved != "default" || chosenDefault[0].GetPixel(90, 120).ToArgb() != defaultCenter.ToArgb())
            throw new Exception("A custom file must not override an explicitly selected built-in skin");
        DisposeFrames(chosenDefault);

        string warm = Path.Combine(directory, "same-skin", "skins", "warm-assistant");
        SaveSolidPng(Path.Combine(warm, "character.png"), Color.Red);
        SaveSolidPng(Path.Combine(warm, "blink.png"), Color.Lime);
        Bitmap[] warmFrames = WorkBankPet.LoadSkinFrames(Path.Combine(directory, "same-skin"), "warm-assistant", out resolved);
        if (resolved != "warm-assistant" || warmFrames[0].GetPixel(90, 120).ToArgb() != Color.Red.ToArgb() ||
            warmFrames[1].GetPixel(90, 120).ToArgb() != Color.Lime.ToArgb() ||
            warmFrames[3].GetPixel(90, 120).ToArgb() != Color.Red.ToArgb())
            throw new Exception("A missing pose must use its own skin's idle frame, never mix another skin");
        DisposeFrames(warmFrames);

        string damaged = Path.Combine(directory, "damaged-skin");
        CopyDefaultFrames(assets, damaged);
        string damagedIdle = Path.Combine(damaged, "skins", "armored-whale", "character.png");
        Directory.CreateDirectory(Path.GetDirectoryName(damagedIdle));
        File.WriteAllText(damagedIdle, "not a PNG");
        Bitmap[] damagedFrames = WorkBankPet.LoadSkinFrames(damaged, "armored-whale", out resolved);
        if (resolved != "default" || damagedFrames[0].GetPixel(90, 120).ToArgb() != defaultCenter.ToArgb())
            throw new Exception("An unreadable skin must fall back to the complete default whale skin");
        DisposeFrames(damagedFrames);

        string invalidCustom = Path.Combine(directory, "invalid-custom");
        CopyDefaultFrames(assets, invalidCustom);
        File.WriteAllText(Path.Combine(invalidCustom, "custom-character.png"), "not a PNG");
        Bitmap[] invalidCustomFrames = WorkBankPet.LoadSkinFrames(invalidCustom, "custom", out resolved);
        if (resolved != "default" || invalidCustomFrames[0].GetPixel(90, 120).ToArgb() != defaultCenter.ToArgb())
            throw new Exception("An unreadable custom image must fall back to the default whale skin");
        DisposeFrames(invalidCustomFrames);
        DisposeFrames(defaults);
    }

    private static void TestProgressEffects()
    {
        MethodInfo waves = typeof(MiniInfoForm).GetMethod("DrawHeatWaves", BindingFlags.Static | BindingFlags.NonPublic);
        MethodInfo facets = typeof(MiniInfoForm).GetMethod("DrawFrostMottling", BindingFlags.Static | BindingFlags.NonPublic);
        MethodInfo cracks = typeof(MiniInfoForm).GetMethod("DrawIceCracks", BindingFlags.Static | BindingFlags.NonPublic);
        MethodInfo crown = typeof(MiniInfoForm).GetMethod("DrawLightning", BindingFlags.Static | BindingFlags.NonPublic);
        MethodInfo embers = typeof(MiniInfoForm).GetMethod("DrawBurnEmbers", BindingFlags.Static | BindingFlags.NonPublic);
        MethodInfo sheen = typeof(MiniInfoForm).GetMethod("DrawStageSheen", BindingFlags.Static | BindingFlags.NonPublic);
        MethodInfo frostArcs = typeof(MiniInfoForm).GetMethod("DrawFrostArcs", BindingFlags.Static | BindingFlags.NonPublic);
        MethodInfo coolMotes = typeof(MiniInfoForm).GetMethod("DrawCoolMotes", BindingFlags.Static | BindingFlags.NonPublic);
        MethodInfo hotEmbers = typeof(MiniInfoForm).GetMethod("DrawHotEmbers", BindingFlags.Static | BindingFlags.NonPublic);
        if (waves == null || facets == null || cracks == null || crown == null || embers == null ||
            sheen == null || frostArcs == null || coolMotes == null || hotEmbers == null)
            throw new Exception("Missing mini card heat or frost rendering");
        Rectangle fill = new Rectangle(12, 55, 198, 9);
        using (Bitmap first = new Bitmap(224, 88, PixelFormat.Format32bppArgb))
        using (Bitmap second = new Bitmap(224, 88, PixelFormat.Format32bppArgb))
        using (Bitmap ice = new Bitmap(224, 88, PixelFormat.Format32bppArgb))
        using (Bitmap crackImage = new Bitmap(224, 88, PixelFormat.Format32bppArgb))
        using (Bitmap flames = new Bitmap(224, 88, PixelFormat.Format32bppArgb))
        using (Bitmap flamesLater = new Bitmap(224, 88, PixelFormat.Format32bppArgb))
        using (Bitmap stageA = new Bitmap(224, 88, PixelFormat.Format32bppArgb))
        using (Bitmap stageB = new Bitmap(224, 88, PixelFormat.Format32bppArgb))
        using (Bitmap frostArcImage = new Bitmap(224, 88, PixelFormat.Format32bppArgb))
        using (Bitmap coolMoteImage = new Bitmap(224, 88, PixelFormat.Format32bppArgb))
        using (Bitmap coolMoteLater = new Bitmap(224, 88, PixelFormat.Format32bppArgb))
        using (Bitmap hotEmberImage = new Bitmap(224, 88, PixelFormat.Format32bppArgb))
        using (Bitmap hotEmberLater = new Bitmap(224, 88, PixelFormat.Format32bppArgb))
        {
            using (Graphics graphics = Graphics.FromImage(first)) waves.Invoke(null, new object[] { graphics, fill, 0.0, "deep", 1f });
            using (Graphics graphics = Graphics.FromImage(second)) waves.Invoke(null, new object[] { graphics, fill, 0.45, "deep", 1f });
            using (Graphics graphics = Graphics.FromImage(ice))
            {
                graphics.SetClip(fill);
                facets.Invoke(null, new object[] { graphics, fill, 1f });
            }
            using (Graphics graphics = Graphics.FromImage(crackImage))
            {
                graphics.SetClip(fill);
                cracks.Invoke(null, new object[] { graphics, fill, 1f });
            }
            using (Graphics graphics = Graphics.FromImage(flames))
            {
                crown.Invoke(null, new object[] { graphics, fill, 0.0, "deep", 1f });
                embers.Invoke(null, new object[] { graphics, fill, 0.0, "deep", 1f });
            }
            using (Graphics graphics = Graphics.FromImage(flamesLater))
            {
                crown.Invoke(null, new object[] { graphics, fill, 0.5, "deep", 1f });
                embers.Invoke(null, new object[] { graphics, fill, 0.5, "deep", 1f });
            }
            using (Graphics graphics = Graphics.FromImage(stageA))
            {
                graphics.SetClip(fill);
                sheen.Invoke(null, new object[] { graphics, fill, 2.6, "deep", MiniInfoForm.HeatWarm });
            }
            using (Graphics graphics = Graphics.FromImage(stageB))
            {
                graphics.SetClip(fill);
                sheen.Invoke(null, new object[] { graphics, fill, 3.4, "deep", MiniInfoForm.HeatWarm });
            }
            using (Graphics graphics = Graphics.FromImage(frostArcImage))
                frostArcs.Invoke(null, new object[] { graphics, fill, 0.0, 1f });
            using (Graphics graphics = Graphics.FromImage(coolMoteImage))
            {
                graphics.SetClip(fill);
                coolMotes.Invoke(null, new object[] { graphics, fill, 0.0, "deep" });
            }
            using (Graphics graphics = Graphics.FromImage(coolMoteLater))
            {
                graphics.SetClip(fill);
                coolMotes.Invoke(null, new object[] { graphics, fill, 2.4, "deep" });
            }
            using (Graphics graphics = Graphics.FromImage(hotEmberImage))
                hotEmbers.Invoke(null, new object[] { graphics, fill, 0.0, "deep", 1f });
            using (Graphics graphics = Graphics.FromImage(hotEmberLater))
                hotEmbers.Invoke(null, new object[] { graphics, fill, 0.9, "deep", 1f });
            int wavePixels = 0, differentPixels = 0, icePixels = 0, crackPixels = 0, flamePixels = 0, flameChange = 0;
            int stagePixels = 0, stageChange = 0, frostArcPixels = 0;
            int coolPixels = 0, coolChange = 0, hotPixels = 0, hotChange = 0;
            for (int y = 0; y < first.Height; y++)
                for (int x = 0; x < first.Width; x++)
                {
                    if (first.GetPixel(x, y).A > 0) wavePixels++;
                    if (first.GetPixel(x, y).ToArgb() != second.GetPixel(x, y).ToArgb()) differentPixels++;
                    if (ice.GetPixel(x, y).A > 0)
                    {
                        if (!fill.Contains(x, y)) throw new Exception("Frost mottling must stay inside the filled bar");
                        icePixels++;
                    }
                    if (crackImage.GetPixel(x, y).A > 0)
                    {
                        if (!fill.Contains(x, y)) throw new Exception("Ice cracks must stay inside the filled bar");
                        crackPixels++;
                    }
                    if (flames.GetPixel(x, y).A > 0) flamePixels++;
                    if (flames.GetPixel(x, y).ToArgb() != flamesLater.GetPixel(x, y).ToArgb()) flameChange++;
                    if (stageA.GetPixel(x, y).A > 0) stagePixels++;
                    if (stageA.GetPixel(x, y).ToArgb() != stageB.GetPixel(x, y).ToArgb()) stageChange++;
                    if (frostArcImage.GetPixel(x, y).A > 0) frostArcPixels++;
                    if (coolMoteImage.GetPixel(x, y).A > 0) coolPixels++;
                    if (coolMoteImage.GetPixel(x, y).ToArgb() != coolMoteLater.GetPixel(x, y).ToArgb()) coolChange++;
                    if (hotEmberImage.GetPixel(x, y).A > 0) hotPixels++;
                    if (hotEmberImage.GetPixel(x, y).ToArgb() != hotEmberLater.GetPixel(x, y).ToArgb()) hotChange++;
                }
            if (wavePixels == 0 || differentPixels == 0 || icePixels == 0 || crackPixels == 0 ||
                flamePixels == 0 || flameChange == 0 || stagePixels == 0 || stageChange == 0 || frostArcPixels == 0 ||
                coolPixels == 0 || coolChange == 0 || hotPixels == 0 || hotChange == 0)
                throw new Exception("Stage sheens, lightning, frost arcs, cool motes and hot embers should all be visible");
        }
    }

    private static void TestCardAtmospheres()
    {
        MethodInfo atmosphere = typeof(MiniInfoForm).GetMethod("DrawCardAtmosphere", BindingFlags.Static | BindingFlags.NonPublic);
        if (atmosphere == null) throw new Exception("Missing mini card atmosphere rendering");
        Rectangle card = new Rectangle(0, 0, 222, 84);
        Rectangle bar = new Rectangle(12, 53, 198, 9);
        string[] themes = { "deep", "cream", "glass" };
        int[] stages = { MiniInfoForm.HeatCool, MiniInfoForm.HeatWarm, MiniInfoForm.HeatHot,
            MiniInfoForm.HeatBurn, MiniInfoForm.HeatFrozen };
        foreach (string theme in themes)
            foreach (int stage in stages)
            {
                using (Bitmap first = new Bitmap(224, 88, PixelFormat.Format32bppArgb))
                using (Bitmap later = new Bitmap(224, 88, PixelFormat.Format32bppArgb))
                using (Bitmap still = new Bitmap(224, 88, PixelFormat.Format32bppArgb))
                using (Bitmap stillLater = new Bitmap(224, 88, PixelFormat.Format32bppArgb))
                using (Bitmap half = new Bitmap(224, 88, PixelFormat.Format32bppArgb))
                using (Bitmap transparent = new Bitmap(224, 88, PixelFormat.Format32bppArgb))
                {
                    using (Graphics g = Graphics.FromImage(first)) atmosphere.Invoke(null, new object[] { g, card, stage, theme, true, 0.0, 1f });
                    using (Graphics g = Graphics.FromImage(later)) atmosphere.Invoke(null, new object[] { g, card, stage, theme, true, 1.75, 1f });
                    using (Graphics g = Graphics.FromImage(still)) atmosphere.Invoke(null, new object[] { g, card, stage, theme, false, 0.0, 1f });
                    using (Graphics g = Graphics.FromImage(stillLater)) atmosphere.Invoke(null, new object[] { g, card, stage, theme, false, 8.0, 1f });
                    using (Graphics g = Graphics.FromImage(half)) atmosphere.Invoke(null, new object[] { g, card, stage, theme, false, 0.0, 0.5f });
                    using (Graphics g = Graphics.FromImage(transparent)) atmosphere.Invoke(null, new object[] { g, card, stage, theme, true, 0.0, 0f });
                    int outsideBar = 0, changed = 0;
                    long fullAlpha = 0, halfAlpha = 0;
                    for (int y = 0; y < first.Height; y++)
                        for (int x = 0; x < first.Width; x++)
                        {
                            Color a = first.GetPixel(x, y), b = later.GetPixel(x, y);
                            Color fixedPixel = still.GetPixel(x, y), fixedLater = stillLater.GetPixel(x, y);
                            if (a.A > 0 && !bar.Contains(x, y)) outsideBar++;
                            if (a.ToArgb() != b.ToArgb()) changed++;
                            if (fixedPixel.ToArgb() != fixedLater.ToArgb())
                                throw new Exception("Disabled motion must keep the card atmosphere static");
                            if (transparent.GetPixel(x, y).A != 0)
                                throw new Exception("A fully faded atmosphere must be transparent");
                            if (!card.Contains(x, y) && a.A != 0)
                                throw new Exception("Card atmosphere must stay inside the card");
                            fullAlpha += fixedPixel.A;
                            halfAlpha += half.GetPixel(x, y).A;
                        }
                    if (outsideBar < 500 || changed == 0 || halfAlpha <= 0 || halfAlpha >= fullAlpha)
                        throw new Exception("Each stage must animate across the card and support gradual transitions");
                }
            }
    }

    private static void TestDetailTextFit()
    {
        MethodInfo fittedSize = typeof(MiniInfoForm).GetMethod("FittedDetailSize", BindingFlags.Static | BindingFlags.NonPublic);
        if (fittedSize == null) throw new Exception("Missing mini card detail sizing");
        string[] lines = { "上班中 · 2.40 / 8.00 小时 · 30%", "加班中 · 8.96 / 8.00 小时 · 100%",
            "未开工 · 0.00 / 8.00 小时 · 0%", "加班中 · 活跃 10.00 小时 · 100%" };
        using (Bitmap bitmap = new Bitmap(224, 88, PixelFormat.Format32bppArgb))
        using (Graphics graphics = Graphics.FromImage(bitmap))
        using (Font font = new Font("Microsoft YaHei", 7.5f, FontStyle.Regular, GraphicsUnit.Point))
        {
            float shortSize = (float)fittedSize.Invoke(null, new object[] { graphics, "0%", font, 198f });
            if (shortSize != font.Size) throw new Exception("Short status text should keep its normal size");
            foreach (string line in lines)
            {
                float size = (float)fittedSize.Invoke(null, new object[] { graphics, line, font, 198f });
                if (size < 5.5f || size > font.Size) throw new Exception("Invalid fitted status font size");
                using (Font fitted = new Font(font.FontFamily, size, font.Style, font.Unit))
                    if (graphics.MeasureString(line, fitted).Width > 199f)
                        throw new Exception("Status and percentage must fit inside the mini card");
            }
        }
    }

    private static void AssertEvent(string directory, string expected)
    {
        string[] events = Directory.GetFiles(directory, "*.evt");
        if (events.Length != 1 || File.ReadAllText(events[0]).Trim() != expected)
            throw new Exception("Expected exactly one pet event: " + expected);
        File.Delete(events[0]);
    }

    private static void Invoke(WorkBankPet pet, string method, params object[] arguments)
    {
        MethodInfo found = typeof(WorkBankPet).GetMethod(method, BindingFlags.Instance | BindingFlags.NonPublic);
        if (found == null) throw new Exception("Missing pet method: " + method);
        found.Invoke(pet, arguments);
    }

    private static void AssertLoadedSkin(WorkBankPet pet, string imageDirectory, string skinId)
    {
        FieldInfo selected = typeof(WorkBankPet).GetField("currentSkinId", BindingFlags.Instance | BindingFlags.NonPublic);
        FieldInfo normal = typeof(WorkBankPet).GetField("normalFrame", BindingFlags.Instance | BindingFlags.NonPublic);
        if (selected == null || normal == null || (string)selected.GetValue(pet) != skinId)
            throw new Exception("The pet did not apply the selected skin: " + skinId);
        string resolved;
        Bitmap[] expected = WorkBankPet.LoadSkinFrames(imageDirectory, skinId, out resolved);
        Bitmap actual = (Bitmap)normal.GetValue(pet);
        if (resolved != skinId || actual.GetPixel(90, 120).ToArgb() != expected[0].GetPixel(90, 120).ToArgb())
            throw new Exception("The live pet frame does not belong to the selected skin: " + skinId);
        DisposeFrames(expected);
    }

    private static void TestTray(string directory, string assets)
    {
        string images = Path.Combine(directory, "tray-images");
        string events = Path.Combine(directory, "events");
        Directory.CreateDirectory(images);
        Directory.CreateDirectory(events);
        string[] names = { "whale-character.png", "whale-blink.png", "whale-tired.png", "whale-wave.png", "whale-celebrate.png",
            "whale-working.png", "whale-sprint.png", "whale-fight.png", "whale-face.png" };
        foreach (string name in names) File.Copy(Path.Combine(assets, name), Path.Combine(images, name));
        foreach (string skin in new string[] { "warm-assistant", "armored-whale" })
        {
            string skinDirectory = Path.Combine(images, "skins", skin);
            Directory.CreateDirectory(skinDirectory);
            foreach (string pose in new string[] { "character", "blink", "tired", "wave", "celebrate", "working", "sprint", "fight" })
                File.Copy(Path.Combine(assets, "skins", skin, pose + ".png"), Path.Combine(skinDirectory, pose + ".png"));
        }
        string alive = Path.Combine(directory, "tray.alive"), state = Path.Combine(directory, "tray.state");
        string beat = Path.Combine(directory, "tray.beat"), ready = Path.Combine(directory, "tray.ready");
        string control = Path.Combine(directory, "tray.control"), notice = Path.Combine(directory, "tray.notice");
        string position = Path.Combine(directory, "tray.pos");
        File.WriteAllText(alive, "alive");
        using (Form parent = new Form())
        {
            parent.StartPosition = FormStartPosition.Manual;
            parent.Location = new Point(-10000, -10000);
            parent.ShowInTaskbar = false;
            parent.Show();
            object[] arguments = { parent.Handle, images, alive, state, beat, ready, control, notice, events, position, false, 0, 0 };
            using (WorkBankPet pet = (WorkBankPet)Activator.CreateInstance(typeof(WorkBankPet),
                BindingFlags.Instance | BindingFlags.NonPublic, null, arguments, null))
            {
                pet.Location = new Point(-10000, -10000);
                pet.Show();
                Application.DoEvents();
                NotifyIcon tray = (NotifyIcon)typeof(WorkBankPet).GetField("trayIcon", BindingFlags.Instance | BindingFlags.NonPublic).GetValue(pet);
                ContextMenuStrip menu = tray.ContextMenuStrip;
                if (!tray.Visible || tray.Icon == null || menu.Items.Count != 2) throw new Exception("The pet must provide a tray icon and menu");
                if (!IsWindowVisible(parent.Handle)) throw new Exception("The panel must stay visible until the pet is ready to receive commands");

                Bitmap expectedTired = (Bitmap)typeof(WorkBankPet).GetField("tiredFrame", BindingFlags.Instance | BindingFlags.NonPublic).GetValue(pet);
                Bitmap expectedNormal = (Bitmap)typeof(WorkBankPet).GetField("normalFrame", BindingFlags.Instance | BindingFlags.NonPublic).GetValue(pet);
                if (!Object.ReferenceEquals(pet.FrameForPose("tired"), expectedTired) ||
                    Object.ReferenceEquals(pet.FrameForPose("tired"), expectedNormal))
                    throw new Exception("The tired pose must resolve to tiredFrame instead of normalFrame");

                ToolStripMenuItem skinMenu = (ToolStripMenuItem)typeof(WorkBankPet).GetField("skinMenuItem", BindingFlags.Instance | BindingFlags.NonPublic).GetValue(pet);
                ToolStripMenuItem skinWarm = (ToolStripMenuItem)typeof(WorkBankPet).GetField("skinWarmItem", BindingFlags.Instance | BindingFlags.NonPublic).GetValue(pet);
                ToolStripMenuItem skinCustom = (ToolStripMenuItem)typeof(WorkBankPet).GetField("skinCustomItem", BindingFlags.Instance | BindingFlags.NonPublic).GetValue(pet);
                Invoke(pet, "UpdateSkinMenu");
                if (skinMenu.DropDownItems.Count != 4 || skinCustom.Enabled || !skinCustom.Text.Contains("未放置文件"))
                    throw new Exception("Skin menu should disable custom image with a clear hint when no file is present");
                skinWarm.PerformClick();
                AssertEvent(events, "skin|warm-assistant");

                string customPath = Path.Combine(images, "custom-character.png");
                SaveSolidPng(customPath, Color.Red);
                Invoke(pet, "UpdateSkinMenu");
                if (!skinCustom.Enabled || skinCustom.Text.Contains("未放置文件"))
                    throw new Exception("Skin menu should enable custom image once custom-character.png exists");
                byte[] customBefore = File.ReadAllBytes(customPath);
                File.WriteAllText(state, "paused|1|0|1|0|deep|0|¥ ****||always|off|0|custom tip|skin=custom");
                Invoke(pet, "ReadState");
                AssertLoadedSkin(pet, images, "custom");
                if ((string)typeof(WorkBankPet).GetField("currentTip", BindingFlags.Instance | BindingFlags.NonPublic).GetValue(pet) != "custom tip")
                    throw new Exception("The skin marker must not leak into the pet tooltip");
                File.WriteAllText(state, "paused|1|0|1|0|deep|0|¥ ****||always|off|0|warm tip|skin=warm-assistant");
                Invoke(pet, "ReadState");
                AssertLoadedSkin(pet, images, "warm-assistant");
                File.WriteAllText(state, "paused|1|0|1|0|deep|0|¥ ****||always|off|0|fallback tip|skin=unknown");
                Invoke(pet, "ReadState");
                AssertLoadedSkin(pet, images, "default");
                if (!StructuralComparisons.StructuralEqualityComparer.Equals(customBefore, File.ReadAllBytes(customPath)))
                    throw new Exception("Switching to a built-in skin must leave the custom image unchanged");
                File.Delete(state);

                Invoke(pet, "TogglePanel");
                AssertEvent(events, "hide");
                if (IsWindowVisible(parent.Handle) || !pet.Visible || !tray.Visible)
                    throw new Exception("Hiding the panel must leave the pet and tray visible");

                MethodInfo doubleClick = typeof(NotifyIcon).GetMethod("OnDoubleClick", BindingFlags.Instance | BindingFlags.NonPublic);
                if (doubleClick == null) throw new Exception("Missing tray double-click handler");
                doubleClick.Invoke(tray, new object[] { EventArgs.Empty });
                AssertEvent(events, "show");
                menu.Items[0].PerformClick();
                AssertEvent(events, "show");
                File.WriteAllText(control, "show|-10000|-10000");
                Invoke(pet, "OnTick", null, EventArgs.Empty);
                if (!IsWindowVisible(parent.Handle) || IsIconic(parent.Handle) || !pet.Visible)
                    throw new Exception("The tray show request must restore the panel without hiding the pet");

                ShowWindow(parent.Handle, 6);
                Invoke(pet, "OnTick", null, EventArgs.Empty);
                AssertEvent(events, "hide");
                if (IsWindowVisible(parent.Handle) || !pet.Visible)
                    throw new Exception("An external minimize must hide only the panel");
                ShowWindow(parent.Handle, 9);
                Invoke(pet, "OnTick", null, EventArgs.Empty);
                AssertEvent(events, "show");
                if (!IsWindowVisible(parent.Handle) || !pet.Visible)
                    throw new Exception("An externally restored panel must synchronize with the pet");

                Invoke(pet, "TogglePanel");
                AssertEvent(events, "hide");
                menu.Items[0].PerformClick();
                AssertEvent(events, "show");
                File.WriteAllText(control, "hide");
                Invoke(pet, "OnTick", null, EventArgs.Empty);
                DateTime pending = (DateTime)typeof(WorkBankPet).GetField("pendingShow", BindingFlags.Instance | BindingFlags.NonPublic).GetValue(pet);
                if (pending != DateTime.MinValue) throw new Exception("A later hide must cancel a pending restore");

                bool exitRequested = false;
                FormClosingEventHandler closing = delegate(object sender, FormClosingEventArgs e) { exitRequested = true; e.Cancel = true; };
                parent.FormClosing += closing;
                menu.Items[1].PerformClick();
                Application.DoEvents();
                parent.FormClosing -= closing;
                if (!exitRequested) throw new Exception("The tray exit item must request the normal application close");
            }
        }
    }

}
