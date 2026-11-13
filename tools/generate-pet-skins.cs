using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;

// Fits the user-provided generated pose illustrations into the 600x800 pet frame.
// Run with: csc /nologo /r:System.Drawing.dll /out:generate-pet-skins.exe tools/generate-pet-skins.cs
//          generate-pet-skins.exe <repository-root>
internal static class GeneratePetSkins
{
    private const int Width = 600;
    private const int Height = 800;
    private const float Baseline = 780f;
    private static readonly string[] Poses = { "character", "blink", "tired", "wave", "celebrate", "working", "sprint", "fight" };
    private static readonly string[] Sources =
    {
        "08_character.png", "07_blink.png", "05_tired.png", "01_wave.png",
        "02_celebrate.png", "06_working.png", "03_sprint.png", "04_fight.png"
    };

    private static int Main(string[] args)
    {
        string root = args.Length == 0 ? Directory.GetCurrentDirectory() : Path.GetFullPath(args[0]);
        RenderSet(root, "warm-assistant", "claude");
        RenderSet(root, "armored-whale", "gpt");
        return 0;
    }

    private static void RenderSet(string root, string skin, string sourceFolder)
    {
        string sourceDirectory = Path.Combine(root, "assets", "skins", "source", sourceFolder);
        string outputDirectory = Path.Combine(root, "assets", "skins", skin);
        Directory.CreateDirectory(outputDirectory);

        Bitmap[] images = new Bitmap[Poses.Length];
        Rectangle[] boxes = new Rectangle[Poses.Length];
        try
        {
            for (int i = 0; i < Sources.Length; i++)
            {
                images[i] = new Bitmap(Path.Combine(sourceDirectory, Sources[i]));
                boxes[i] = AlphaBounds(images[i]);
            }

            int maxWidth = 1, maxHeight = 1;
            foreach (Rectangle box in boxes)
            {
                if (box.Width > maxWidth) maxWidth = box.Width;
                if (box.Height > maxHeight) maxHeight = box.Height;
            }
            float scale = Math.Min(590f / maxWidth, 760f / maxHeight);

            for (int i = 0; i < Poses.Length; i++)
            {
                float drawWidth = boxes[i].Width * scale;
                float drawHeight = boxes[i].Height * scale;
                float x = (Width - drawWidth) / 2f;
                float y = Baseline - drawHeight;
                using (Bitmap frame = new Bitmap(Width, Height, PixelFormat.Format32bppArgb))
                using (Graphics g = Graphics.FromImage(frame))
                {
                    g.SmoothingMode = SmoothingMode.AntiAlias;
                    g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                    g.CompositingQuality = CompositingQuality.HighQuality;
                    g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                    g.DrawImage(images[i], new RectangleF(x, y, drawWidth, drawHeight),
                        new RectangleF(boxes[i].X, boxes[i].Y, boxes[i].Width, boxes[i].Height), GraphicsUnit.Pixel);
                    frame.Save(Path.Combine(outputDirectory, Poses[i] + ".png"), ImageFormat.Png);
                }
                Console.WriteLine(skin + "/" + Poses[i] + ".png");
            }
        }
        finally
        {
            foreach (Bitmap image in images)
                if (image != null) image.Dispose();
        }
    }

    private static Rectangle AlphaBounds(Bitmap bitmap)
    {
        int w = bitmap.Width, h = bitmap.Height;
        BitmapData data = bitmap.LockBits(new Rectangle(0, 0, w, h), ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
        int stride = data.Stride / 4;
        int[] pixels = new int[stride * h];
        Marshal.Copy(data.Scan0, pixels, 0, pixels.Length);
        bitmap.UnlockBits(data);

        int minX = w, minY = h, maxX = -1, maxY = -1;
        for (int y = 0; y < h; y++)
            for (int x = 0; x < w; x++)
            {
                int alpha = (pixels[y * stride + x] >> 24) & 255;
                if (alpha < 16) continue;
                if (x < minX) minX = x;
                if (x > maxX) maxX = x;
                if (y < minY) minY = y;
                if (y > maxY) maxY = y;
            }
        if (maxX < minX || maxY < minY) return new Rectangle(0, 0, w, h);
        return Rectangle.FromLTRB(minX, minY, maxX + 1, maxY + 1);
    }
}
