// カーソルマスコットのダウンローダー。GitHub のリリースから、アプリとキャラパックを取ってきて、選んだフォルダーに入れる。
// もう一度動かすと、新しい版への更新と、キャラクターの追加になる（pets.txt と設定は、そのまま残す）。
// 外へ送る物はない。取りに行く先は下の Home だけで、届いたファイルは一覧の SHA-256 と合う時だけ使う。
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Net;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;

[assembly: AssemblyTitle("カーソルマスコット ダウンローダー")]
[assembly: AssemblyProduct("カーソルマスコット")]
[assembly: AssemblyVersion("1.2.0.0")]

public class Item { public int Face = -1; public bool First; public string Key, Name, Version, File, Hash; public long Size; public override string ToString() { return Name; } }

// 画面に頼らない部分
public class Fetcher
{
    public const string Home = "https://github.com/pikkuri/Cursor-mascot/releases/latest/download/";
    public string Base = Home; public Action<string, long, long> Report = (a, b, c) => { }; public volatile bool Stop;
    public Item App, Faces; public Bitmap FaceStrip; public List<Item> Chars = new List<Item>();

    HttpWebRequest Ask(string file) { var r = (HttpWebRequest)WebRequest.Create(Base + file); r.UserAgent = "CursorMascotSetup"; r.Timeout = r.ReadWriteTimeout = 30000; r.AllowAutoRedirect = true; return r; }
    static Item Read(Dictionary<string, object> d)
    {
        var i = new Item { Key = d.ContainsKey("key") ? (string)d["key"] : "", Name = (string)d["name"], Version = Convert.ToString(d["version"]), File = (string)d["file"], Hash = ((string)d["sha256"]).ToLowerInvariant(), Size = Convert.ToInt64(d["size"]) };
        if (!Regex.IsMatch(i.File, @"^[A-Za-z0-9._-]{1,100}$") || (i.Key != "" && !Regex.IsMatch(i.Key, "^[a-z0-9_-]{1,32}$")) || !Regex.IsMatch(i.Hash, "^[0-9a-f]{64}$") || i.Size <= 0) throw new Exception("一覧の書き方が正しくありません");
        return i;
    }
    public void List()
    {
        string s; using (var a = Ask("manifest.json").GetResponse()) using (var r = new StreamReader(a.GetResponseStream(), Encoding.UTF8)) s = r.ReadToEnd();
        var j = new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(s); App = Read((Dictionary<string, object>)j["app"]);
        // more：1.2.0 で増えたキャラ。前のダウンローダーは読まないので、知らずに全部入れてしまうことがない
        Chars = new[] { "characters", "more" }.Where(j.ContainsKey).SelectMany(n => ((System.Collections.IEnumerable)j[n]).Cast<Dictionary<string, object>>().Select(d => { var c = Read(d); if (d.ContainsKey("face")) c.Face = Convert.ToInt32(d["face"]); c.First = n == "characters"; return c; })).ToList(); if (Chars.Any(c => c.Key == "")) throw new Exception("一覧の書き方が正しくありません");
        if (j.ContainsKey("faces")) try { Faces = Read((Dictionary<string, object>)j["faces"]); if (Faces.Size < 20000000) FaceStrip = GetFaces(); } catch { }      // 顔の絵は、なくても入れられる
    }
    Bitmap GetFaces()
    {
        using (var a = Ask(Faces.File).GetResponse()) using (var s = a.GetResponseStream()) using (var m = new MemoryStream())
        {
            var b = new byte[1 << 16]; int k; while ((k = s.Read(b, 0, b.Length)) > 0) { m.Write(b, 0, k); if (m.Length > Faces.Size) return null; }
            using (var sha = SHA256.Create()) if (BitConverter.ToString(sha.ComputeHash(m.ToArray())).Replace("-", "").ToLowerInvariant() != Faces.Hash) return null;
            m.Position = 0; using (var t = new Bitmap(m)) return new Bitmap(t);
        }
    }
    // 1 つ取ってくる。途中で切れたら、続きから 4 回まで試す
    void Get(Item i, string to)
    {
        for (int n = 0; ; n++)
            try
            {
                long have = File.Exists(to) ? new FileInfo(to).Length : 0; if (have > i.Size) { File.Delete(to); have = 0; }
                if (have < i.Size)
                {
                    var q = Ask(i.File); if (have > 0) q.AddRange(have);
                    using (var a = (HttpWebResponse)q.GetResponse()) using (var src = a.GetResponseStream())
                    {
                        if (a.StatusCode != HttpStatusCode.PartialContent) have = 0;
                        using (var dst = new FileStream(to, have > 0 ? FileMode.Append : FileMode.Create))
                        { var b = new byte[1 << 17]; int k; while ((k = src.Read(b, 0, b.Length)) > 0) { if (Stop) throw new OperationCanceledException(); dst.Write(b, 0, k); have += k; if (have > i.Size) throw new IOException("大きさが一覧と違います"); Report(i.Name, have, i.Size); } }
                    }
                }
                if (new FileInfo(to).Length != i.Size) throw new IOException("途中で切れました");
                string h; using (var sha = SHA256.Create()) using (var f = File.OpenRead(to)) h = BitConverter.ToString(sha.ComputeHash(f)).Replace("-", "").ToLowerInvariant();
                if (h != i.Hash) { File.Delete(to); throw new IOException("中身が一覧と合いません"); }
                return;
            }
            catch (OperationCanceledException) { throw; }
            catch (Exception e) { if (n >= 3) throw new Exception(i.Name + " を取ってこられませんでした。" + e.Message); Thread.Sleep(1500 * (n + 1)); }
    }
    // ZIP の中身を出す。外のフォルダーへは書かせない
    static void Unzip(string zip, string dir, string only)
    {
        string root = Path.GetFullPath(dir).TrimEnd('\\') + "\\";
        using (var z = ZipFile.OpenRead(zip)) foreach (var e in z.Entries)
            {
                var n = e.FullName.Replace('\\', '/'); if (only != "") { if (!n.StartsWith(only)) continue; n = n.Substring(only.Length); } if (n == "" || n.EndsWith("/")) continue;
                var to = Path.GetFullPath(Path.Combine(root, n)); if (!to.StartsWith(root, StringComparison.OrdinalIgnoreCase)) throw new Exception("ZIP の中身が正しくありません");
                Directory.CreateDirectory(Path.GetDirectoryName(to)); e.ExtractToFile(to, true);
            }
    }
    public static string CharVersion(string dir, string key)
    {
        try { return Convert.ToString(new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(File.ReadAllText(Path.Combine(dir, "chars", key, "pack.json")))["charVersion"]); } catch { return null; }
    }
    public static bool Running() { try { Mutex m; if (!Mutex.TryOpenExisting("CursorMascot", out m)) return false; m.Dispose(); return true; } catch { return false; } }
    public void Install(string dir, IList<Item> want)
    {
        Directory.CreateDirectory(dir); var tmp = Path.Combine(dir, "download.tmp"); Directory.CreateDirectory(tmp);
        long need = App.Size * 3 + want.Sum(c => c.Size) + (want.Count > 0 ? want.Max(c => c.Size) : 0) + 50000000; try { if (new DriveInfo(Path.GetPathRoot(Path.GetFullPath(dir))).AvailableFreeSpace < need) throw new IOException("空きが足りません。" + need / 1000000 + " MB ほど要ります"); } catch (ArgumentException) { }
        var zip = Path.Combine(tmp, App.File); Get(App, zip); Unzip(zip, dir, ""); File.Delete(zip);
        foreach (var c in want)
        {
            if (Stop) throw new OperationCanceledException(); zip = Path.Combine(tmp, c.File); Get(c, zip); Report(c.Name + " を入れています", c.Size, c.Size);
            string dst = Path.Combine(dir, "chars", c.Key), fresh = dst + ".new", old = dst + ".old"; foreach (var d in new[] { fresh, old }) if (Directory.Exists(d)) Directory.Delete(d, true);
            Unzip(zip, fresh, "character/"); if (!File.Exists(Path.Combine(fresh, "sheet.json"))) throw new Exception(c.Name + " のパックが正しくありません");
            using (var z = ZipFile.OpenRead(zip)) z.Entries.First(e => e.FullName == "pack.json").ExtractToFile(Path.Combine(fresh, "pack.json"), true);
            if (Directory.Exists(dst)) Directory.Move(dst, old); Directory.Move(fresh, dst); if (Directory.Exists(old)) Directory.Delete(old, true); File.Delete(zip);
        }
        // 出すキャラの一覧。前からある時は、手を付けない
        var pets = Path.Combine(dir, "pets.txt"); if (!File.Exists(pets)) File.WriteAllText(pets, "# 出すキャラクター。1 行に「キャラ 動きの型 [free]」。何行でもよい\r\n# キャラクターを右クリックしても変えられます（ここも自動で書き換わります）\r\n" + string.Concat(want.Take(5).Select(c => c.Key.PadRight(9) + "stroll\r\n")), new UTF8Encoding(false));
        try { Directory.Delete(tmp, true); } catch { }
    }
}

// 顔が並ぶ一覧。押すと、選ぶ・外す
public class FaceGrid : Panel
{
    public List<Item> All = new List<Item>(), Seen = new List<Item>(); public readonly HashSet<string> On = new HashSet<string>(); public Func<Item, string> State = i => ""; public Bitmap Strip; public Action Changed = () => { }; public float K = 1; int hot = -1;
    public FaceGrid() { DoubleBuffered = true; AutoScroll = true; BackColor = Color.White; Cursor = Cursors.Hand; SetStyle(ControlStyles.ResizeRedraw | ControlStyles.Selectable, true); }
    int S(double v) { return (int)Math.Round(v * K); }
    int Cols { get { return Math.Max(1, (Width - SystemInformation.VerticalScrollBarWidth) / S(116)); } }
    Rectangle Tile(int i) { int pad = Math.Max(0, (ClientSize.Width - Cols * S(116)) / 2); return new Rectangle(pad + i % Cols * S(116) + S(3), i / Cols * S(142) + S(3) + AutoScrollPosition.Y, S(110), S(136)); }
    // ひらがなで打っても、カタカナの名前が見つかるようにする
    static string Norm(string s) { return new string(s.Normalize(NormalizationForm.FormKC).ToLowerInvariant().Where(c => !char.IsWhiteSpace(c) && c != '・' && c != '=').Select(c => c >= 'ぁ' && c <= 'ゖ' ? (char)(c + 0x60) : c).Select(c => c == 'ヱ' || c == 'ゑ' ? 'エ' : c == 'ヰ' || c == 'ゐ' ? 'イ' : c).ToArray()); }
    public void Find(string q) { q = Norm(q); Seen = All.Where(i => q == "" || Norm(i.Name).Contains(q) || i.Key.Contains(q)).ToList(); AutoScrollPosition = Point.Empty; AutoScrollMinSize = new Size(0, (Seen.Count + Cols - 1) / Cols * S(142) + S(6)); hot = -1; Invalidate(); }
    int Hit(Point p) { for (int i = 0; i < Seen.Count; i++) if (Tile(i).Contains(p)) return i; return -1; }
    protected override void OnMouseMove(MouseEventArgs e) { base.OnMouseMove(e); int h = Hit(e.Location); if (h != hot) { hot = h; Invalidate(); } }
    protected override void OnMouseLeave(EventArgs e) { base.OnMouseLeave(e); hot = -1; Invalidate(); }
    protected override void OnMouseDown(MouseEventArgs e) { base.OnMouseDown(e); Focus(); int i = Hit(e.Location); if (i < 0 || e.Button != MouseButtons.Left) return; if (!On.Remove(Seen[i].Key)) On.Add(Seen[i].Key); Invalidate(); Changed(); }
    protected override void OnScroll(ScrollEventArgs e) { base.OnScroll(e); Invalidate(); }
    protected override void OnPaint(PaintEventArgs e)
    {
        var g = e.Graphics; g.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.HighQualityBicubic; g.SmoothingMode = System.Drawing.Drawing2D.SmoothingMode.AntiAlias; g.PixelOffsetMode = System.Drawing.Drawing2D.PixelOffsetMode.Half;
        using (var f = new Font(Font.FontFamily, 8.5f)) using (var small = new Font(Font.FontFamily, 7.5f)) using (var mid = new StringFormat { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center, Trimming = StringTrimming.EllipsisCharacter })
            for (int i = 0; i < Seen.Count; i++)
            {
                var t = Tile(i); if (t.Bottom < 0 || t.Top > ClientSize.Height) continue; var c = Seen[i]; bool on = On.Contains(c.Key);
                using (var b = new SolidBrush(on ? Color.FromArgb(226, 239, 255) : i == hot ? Color.FromArgb(240, 240, 244) : Color.FromArgb(249, 249, 251))) g.FillRectangle(b, t);
                using (var p = new Pen(on ? Color.FromArgb(60, 125, 220) : Color.FromArgb(226, 226, 232), on ? S(2) : 1)) g.DrawRectangle(p, t.X, t.Y, t.Width - 1, t.Height - 1);
                if (Strip != null && c.Face >= 0 && (c.Face + 1) * Strip.Height <= Strip.Width) g.DrawImage(Strip, new Rectangle(t.X + (t.Width - S(82)) / 2, t.Y + S(3), S(82), S(82)), new Rectangle(c.Face * Strip.Height, 0, Strip.Height, Strip.Height), GraphicsUnit.Pixel);
                var box = new Rectangle(t.X + S(5), t.Y + S(5), S(18), S(18)); using (var b = new SolidBrush(on ? Color.FromArgb(60, 125, 220) : Color.White)) g.FillRectangle(b, box); using (var p = new Pen(on ? Color.FromArgb(60, 125, 220) : Color.FromArgb(170, 170, 180))) g.DrawRectangle(p, box);
                if (on) using (var p = new Pen(Color.White, S(2))) g.DrawLines(p, new[] { new Point(box.X + S(4), box.Y + S(9)), new Point(box.X + S(8), box.Y + S(13)), new Point(box.X + S(14), box.Y + S(5)) });
                g.DrawString(c.Name, f, Brushes.Black, new RectangleF(t.X + 1, t.Y + S(85), t.Width - 2, S(33)), mid); var st = State(c); g.DrawString(st == "" ? c.Size / 1000000 + " MB" : st, small, st == "" ? Brushes.Gray : Brushes.SeaGreen, new RectangleF(t.X, t.Y + S(118), t.Width, S(16)), mid);
            }
        if (Seen.Count == 0 && All.Count > 0) g.DrawString("見つかりません", Font, Brushes.Gray, S(16), S(16));
    }
}

public class SetupForm : Form
{
    [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
    readonly Fetcher net; readonly TextBox path = new TextBox(); readonly FaceGrid list = new FaceGrid(); readonly TextBox find = new TextBox(); readonly Button all = new Button(), none = new Button(); readonly CheckBox icon = new CheckBox(); readonly ProgressBar bar = new ProgressBar(); readonly Label note = new Label(), sum = new Label(); readonly Button go = new Button(), pick = new Button(); bool busy, done;
    public SetupForm(Fetcher f)
    {
        net = f; Text = "カーソルマスコット ダウンローダー"; Font = new Font("Yu Gothic UI", 10); AutoScaleMode = AutoScaleMode.Dpi; AutoScaleDimensions = new SizeF(96, 96); ClientSize = new Size(760, 650); FormBorderStyle = FormBorderStyle.FixedDialog; MaximizeBox = false; StartPosition = FormStartPosition.CenterScreen; BackColor = Color.White;
        Func<Control, int, int, int, int, Control> put = (c, x, y, w, h) => { c.SetBounds(x, y, w, h); Controls.Add(c); return c; };
        put(new Label { Text = "デスクトップを歩く、小さなキャラクターたちを入れます。" }, 20, 16, 440, 24);
        put(new Label { Text = "入れる場所" }, 20, 50, 200, 22); put(path, 20, 74, 620, 28); path.Text = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "CursorMascot"); pick.Text = "選ぶ…"; put(pick, 650, 73, 90, 30);
        put(new Label { Text = "入れるキャラクターを選びます（顔を押すと、選ぶ・外す）" }, 20, 112, 420, 22); put(new Label { Text = "さがす" }, 446, 112, 50, 22); put(find, 498, 108, 242, 28);
        list.BorderStyle = BorderStyle.FixedSingle; put(list, 20, 142, 720, 330); put(sum, 20, 482, 500, 22); all.Text = "全部選ぶ"; put(all, 540, 478, 95, 30); none.Text = "全部外す"; put(none, 645, 478, 95, 30);
        icon.Text = "デスクトップにショートカットを作る"; icon.Checked = true; put(icon, 20, 508, 440, 26); put(bar, 20, 542, 720, 18); put(note, 20, 566, 720, 40); go.Text = "ダウンロードして入れる"; go.Enabled = false; put(go, 520, 606, 220, 34);
        note.Text = "一覧を取りに行っています…";
        pick.Click += (o, e) => { using (var d = new FolderBrowserDialog { Description = "入れる場所を選びます。中に CursorMascot フォルダーを作ります" }) if (d.ShowDialog(this) == DialogResult.OK) path.Text = Path.GetFileName(d.SelectedPath.TrimEnd('\\')) == "CursorMascot" ? d.SelectedPath : Path.Combine(d.SelectedPath, "CursorMascot"); };
        path.TextChanged += (o, e) => Fill(); list.Changed = Total; find.TextChanged += (o, e) => list.Find(find.Text);
        all.Click += (o, e) => { foreach (var c in list.Seen) list.On.Add(c.Key); list.Invalidate(); Total(); }; none.Click += (o, e) => { foreach (var c in list.Seen) list.On.Remove(c.Key); list.Invalidate(); Total(); }; go.Click += (o, e) => Start();
        FormClosing += (o, e) => { if (!busy) return; if (MessageBox.Show(this, "途中でやめますか？", Text, MessageBoxButtons.YesNo) == DialogResult.Yes) net.Stop = true; e.Cancel = true; };
        net.Report = (n, a, b) => Say(n + "　" + a / 1000000 + " / " + Math.Max(1, b / 1000000) + " MB", (int)(a * 1000 / b));
        Shown += (o, e) => Run(net.List, () => { Fill(); note.Text = ""; go.Enabled = true; }, "一覧を取ってこられませんでした。インターネットにつながっているか確かめて、開き直してください。");
    }
    int tick; void Say(string t, int v) { int now = Environment.TickCount; if (v < 1000 && now - tick < 80 && now >= tick) return; tick = now; try { BeginInvoke((Action)(() => { note.Text = t; bar.Maximum = 1000; bar.Value = Math.Max(0, Math.Min(1000, v)); })); } catch (InvalidOperationException) { } }
    // 初めて入れる時は、作者のモデルの子（一覧の先頭の組）に印を付けておく。2 回目からは、新しい版がある子だけ
    void Fill()
    {
        if (net.App == null) return; list.K = CurrentAutoScaleDimensions.Width / 96f; list.Strip = net.FaceStrip; list.All = net.Chars; list.On.Clear(); bool first = !File.Exists(SafeExe(path.Text)); var have = net.Chars.ToDictionary(c => c.Key, c => Fetcher.CharVersion(path.Text, c.Key));
        foreach (var c in net.Chars) if (have[c.Key] == null ? first && c.First : have[c.Key] != c.Version) list.On.Add(c.Key);
        list.State = c => have[c.Key] == null ? "" : have[c.Key] == c.Version ? "入っています" : "新しい版があります"; list.Find(find.Text); Total();
    }
    static string SafeExe(string dir) { try { return Path.Combine(dir, "CursorMascot.exe"); } catch { return "?"; } }
    List<Item> Want() { return net.Chars.Where(c => list.On.Contains(c.Key)).ToList(); }
    void Total() { var w = Want(); long n = net.App.Size + w.Sum(c => c.Size); sum.Text = w.Count + " 人　ダウンロードの大きさ：" + (n >= 1000000000 ? (n / 1e9).ToString("0.0") + " GB" : n / 1000000 + " MB"); }
    void Run(Action work, Action ok, string bad)
    {
        busy = true; new Thread(() => { Exception x = null; try { work(); } catch (Exception e) { x = e; } BeginInvoke((Action)(() => { busy = false; if (x == null) ok(); else { note.Text = x is OperationCanceledException ? "やめました。" : bad ?? "うまくいきませんでした。"; if (!(x is OperationCanceledException)) MessageBox.Show(this, (bad ?? "うまくいきませんでした。") + "\r\n\r\n" + x.Message, Text); Lock(false); } })); }) { IsBackground = true }.Start();
    }
    void Lock(bool on) { foreach (Control c in new Control[] { path, pick, find, list, all, none, icon, go }) c.Enabled = !on; if (net.App == null) go.Enabled = false; }
    void Start()
    {
        string dir = path.Text.Trim(), exe; if (done) { try { Process.Start(new ProcessStartInfo(Path.Combine(dir, "CursorMascot.exe")) { WorkingDirectory = dir }); } catch (Exception e) { MessageBox.Show(this, e.Message, Text); } Close(); return; }
        try { dir = Path.GetFullPath(dir); path.Text = dir; } catch { MessageBox.Show(this, "入れる場所が正しくありません。", Text); return; }
        var want = Want(); exe = Path.Combine(dir, "CursorMascot.exe"); if (want.Count == 0 && !Directory.Exists(Path.Combine(dir, "chars"))) { MessageBox.Show(this, "キャラクターを 1 体は選んでください。", Text); return; }
        if (Directory.Exists(dir) && !File.Exists(exe) && Directory.EnumerateFileSystemEntries(dir).Any(p => Path.GetFileName(p) != "download.tmp") && MessageBox.Show(this, "このフォルダーには、ほかの物が入っています。ここに入れますか？\r\n" + dir, Text, MessageBoxButtons.YesNo) != DialogResult.Yes) return;
        while (Fetcher.Running()) if (MessageBox.Show(this, "カーソルマスコットが動いています。タスクトレイのアイコンを右クリックして「終わる」を選んでから、再試行を押してください。", Text, MessageBoxButtons.RetryCancel) != DialogResult.Retry) return;
        net.Stop = false; Lock(true); Run(() => net.Install(dir, want), () => { if (icon.Checked) Shortcut(exe, dir); done = true; note.Text = "入りました。終わり方や設定は、画面右下のアイコンの右クリックから。"; bar.Value = bar.Maximum; go.Text = "はじめる"; go.Enabled = true; }, null);
    }
    static void Shortcut(string exe, string dir)
    {
        try { var t = Type.GetTypeFromProgID("WScript.Shell"); dynamic sh = Activator.CreateInstance(t); dynamic l = sh.CreateShortcut(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), "カーソルマスコット.lnk")); l.TargetPath = exe; l.WorkingDirectory = dir; l.Save(); } catch { }
    }
    [STAThread]
    static int Main(string[] a)
    {
        ServicePointManager.SecurityProtocol |= (SecurityProtocolType)3072; var f = new Fetcher();      // 3072 = TLS 1.2
        // 試し用：--base http://127.0.0.1:番号/ で、手元の置き場から取る。--auto <フォルダー> [key,key] で、画面を出さずに入れる（書かなければ全部）
        int b = Array.IndexOf(a, "--base"); if (b >= 0 && b + 1 < a.Length) { var u = new Uri(a[b + 1]); if (!u.IsLoopback) return 2; f.Base = a[b + 1]; }
        int k = Array.IndexOf(a, "--auto"); if (k >= 0 && k + 1 < a.Length) try { f.List(); f.Install(a[k + 1], k + 2 < a.Length ? f.Chars.Where(c => a[k + 2].Split(',').Contains(c.Key)).ToList() : f.Chars); return 0; } catch (Exception e) { File.WriteAllText(a[k + 1].TrimEnd('\\') + ".error.txt", e.ToString()); return 1; }
        SetProcessDPIAware(); Application.EnableVisualStyles(); Application.SetCompatibleTextRenderingDefault(false); Application.Run(new SetupForm(f)); return 0;
    }
}
