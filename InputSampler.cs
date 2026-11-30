using System;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

// Lightweight native idle-time sampler: queries GetLastInputInfo once per second
// and writes "<utcEpochMs>|<idleMs>" without capturing keys, cursor, or content.
public static class WorkBankSampler
{
    private const double AliveTimeoutSeconds = 30;
    private const int SampleIntervalMilliseconds = 1000;
    private const uint MOVEFILE_REPLACE_EXISTING = 0x1;

    [StructLayout(LayoutKind.Sequential)]
    private struct LASTINPUTINFO
    {
        public uint cbSize;
        public uint dwTime;
    }

    [DllImport("user32.dll")]
    private static extern bool GetLastInputInfo(ref LASTINPUTINFO value);

    [DllImport("kernel32.dll")]
    private static extern uint GetTickCount();

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern bool MoveFileEx(string existingFileName, string newFileName, uint flags);

    public static uint IdleMilliseconds()
    {
        LASTINPUTINFO value = new LASTINPUTINFO();
        value.cbSize = (uint)Marshal.SizeOf(typeof(LASTINPUTINFO));
        return GetLastInputInfo(ref value) ? unchecked(GetTickCount() - value.dwTime) : UInt32.MaxValue;
    }

    public static string FormatSample(DateTime utcNow, uint idleMilliseconds)
    {
        long epochMs = (utcNow.Ticks - 621355968000000000L) / 10000L;
        return epochMs.ToString(CultureInfo.InvariantCulture) + "|" + idleMilliseconds.ToString(CultureInfo.InvariantCulture);
    }

    private static void WriteAtomic(string path, string value)
    {
        string temp = path + ".tmp";
        try
        {
            File.WriteAllText(temp, value, Encoding.ASCII);
            if (!MoveFileEx(temp, path, MOVEFILE_REPLACE_EXISTING))
            {
                try { if (File.Exists(temp)) File.Delete(temp); } catch (IOException) { } catch (UnauthorizedAccessException) { }
                File.WriteAllText(path, value, Encoding.ASCII);
            }
        }
        catch (IOException) { try { if (File.Exists(temp)) File.Delete(temp); } catch (IOException) { } catch (UnauthorizedAccessException) { } }
        catch (UnauthorizedAccessException) { try { if (File.Exists(temp)) File.Delete(temp); } catch (IOException) { } catch (UnauthorizedAccessException) { } }
    }

    private static void DeleteQuiet(string path)
    {
        try { if (!String.IsNullOrEmpty(path) && File.Exists(path)) File.Delete(path); }
        catch (IOException) { }
        catch (UnauthorizedAccessException) { }
    }

    [STAThread]
    public static int Main(string[] args)
    {
        if (args == null || args.Length < 2) return 1;
        string alive = args[0], sample = args[1];
        try
        {
            while (File.Exists(alive))
            {
                DateTime now = DateTime.UtcNow;
                if ((now - File.GetLastWriteTimeUtc(alive)).TotalSeconds > AliveTimeoutSeconds) break;
                WriteAtomic(sample, FormatSample(now, IdleMilliseconds()));
                Thread.Sleep(SampleIntervalMilliseconds);
            }
            return 0;
        }
        catch (Exception)
        {
            return 1;
        }
        finally
        {
            DeleteQuiet(sample);
            DeleteQuiet(alive);
        }
    }
}
