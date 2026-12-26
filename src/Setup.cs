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
[assembly: AssemblyVersion("1.0.0.0")]

public class Item { public string Key, Name, Version, File, Hash; public long Size; public override string ToString() { return Name; } }

// 画面に頼らない部分
public class Fetcher
{
    public const string Home = "https://github.com/pikkuri/Cursor-mascot/releases/latest/download/";
    public string Base = Home; public Action<string, long, long> Report = (a, b, c) => { }; public volatile bool Stop;
    public Item App; public List<Item> Chars = new List<Item>();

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
        var j = new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(s); App = Read((Dictionary<string, object>)j["app"]); Chars = ((System.Collections.IEnumerable)j["characters"]).Cast<Dictionary<string, object>>().Select(Read).ToList(); if (Chars.Any(c => c.Key == "")) throw new Exception("一覧の書き方が正しくありません");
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
        var pets = Path.Combine(dir, "pets.txt"); if (!File.Exists(pets)) File.WriteAllText(pets, "# 出すキャラクター。1 行に「キャラ 動きの型 [free]」。最大 5 行\r\n# キャラクターを右クリックしても変えられます（ここも自動で書き換わります）\r\n" + string.Concat(want.Take(5).Select(c => c.Key.PadRight(9) + "stroll\r\n")), new UTF8Encoding(false));
        try { Directory.Delete(tmp, true); } catch { }
    }
}

public class SetupForm : Form
{
    [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
    readonly Fetcher net; readonly TextBox path = new TextBox(); readonly CheckedListBox list = new CheckedListBox(); readonly CheckBox icon = new CheckBox(); readonly ProgressBar bar = new ProgressBar(); readonly Label note = new Label(), sum = new Label(); readonly Button go = new Button(), pick = new Button(); bool busy, done;
    public SetupForm(Fetcher f)
    {
        net = f; Text = "カーソルマスコット ダウンローダー"; Font = new Font("Yu Gothic UI", 10); AutoScaleMode = AutoScaleMode.Dpi; AutoScaleDimensions = new SizeF(96, 96); ClientSize = new Size(480, 470); FormBorderStyle = FormBorderStyle.FixedDialog; MaximizeBox = false; StartPosition = FormStartPosition.CenterScreen; BackColor = Color.White;
        Func<Control, int, int, int, int, Control> put = (c, x, y, w, h) => { c.SetBounds(x, y, w, h); Controls.Add(c); return c; };
        put(new Label { Text = "デスクトップを歩く、小さなキャラクターたちを入れます。" }, 20, 16, 440, 24);
        put(new Label { Text = "入れる場所" }, 20, 50, 200, 22); put(path, 20, 74, 340, 28); path.Text = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "CursorMascot"); pick.Text = "選ぶ…"; put(pick, 370, 73, 90, 30);
        put(new Label { Text = "入れるキャラクター（同時に出せるのは 5 体まで）" }, 20, 116, 440, 22); list.CheckOnClick = true; list.IntegralHeight = false; put(list, 20, 140, 440, 150); put(sum, 20, 294, 440, 22);
        icon.Text = "デスクトップにショートカットを作る"; icon.Checked = true; put(icon, 20, 320, 440, 26); put(bar, 20, 356, 440, 18); put(note, 20, 380, 440, 40); go.Text = "ダウンロードして入れる"; go.Enabled = false; put(go, 240, 424, 220, 34);
        note.Text = "一覧を取りに行っています…";
        pick.Click += (o, e) => { using (var d = new FolderBrowserDialog { Description = "入れる場所を選びます。中に CursorMascot フォルダーを作ります" }) if (d.ShowDialog(this) == DialogResult.OK) path.Text = Path.GetFileName(d.SelectedPath.TrimEnd('\\')) == "CursorMascot" ? d.SelectedPath : Path.Combine(d.SelectedPath, "CursorMascot"); };
        path.TextChanged += (o, e) => Fill(); list.ItemCheck += (o, e) => BeginInvoke((Action)Total); go.Click += (o, e) => Start();
        FormClosing += (o, e) => { if (!busy) return; if (MessageBox.Show(this, "途中でやめますか？", Text, MessageBoxButtons.YesNo) == DialogResult.Yes) net.Stop = true; e.Cancel = true; };
        net.Report = (n, a, b) => Say(n + "　" + a / 1000000 + " / " + Math.Max(1, b / 1000000) + " MB", (int)(a * 1000 / b));
        Shown += (o, e) => Run(net.List, () => { Fill(); note.Text = ""; go.Enabled = true; }, "一覧を取ってこられませんでした。インターネットにつながっているか確かめて、開き直してください。");
    }
    int tick; void Say(string t, int v) { int now = Environment.TickCount; if (v < 1000 && now - tick < 80 && now >= tick) return; tick = now; try { BeginInvoke((Action)(() => { note.Text = t; bar.Maximum = 1000; bar.Value = Math.Max(0, Math.Min(1000, v)); })); } catch (InvalidOperationException) { } }
    void Fill() { if (net.App == null) return; list.Items.Clear(); foreach (var c in net.Chars) { var v = Fetcher.CharVersion(path.Text, c.Key); list.Items.Add(new Row { I = c, T = c.Name + "（" + c.Size / 1000000 + " MB）" + (v == null ? "" : v == c.Version ? "　入っています" : "　新しい版があります") }, v == null ? !File.Exists(Path.Combine(path.Text, "CursorMascot.exe")) : v != c.Version); } Total(); }
    class Row { public Item I; public string T; public override string ToString() { return T; } }
    List<Item> Want() { return list.CheckedItems.Cast<Row>().Select(r => r.I).ToList(); }
    void Total() { sum.Text = "ダウンロードの大きさ：" + (net.App.Size + Want().Sum(c => c.Size)) / 1000000 + " MB"; }
    void Run(Action work, Action ok, string bad)
    {
        busy = true; new Thread(() => { Exception x = null; try { work(); } catch (Exception e) { x = e; } BeginInvoke((Action)(() => { busy = false; if (x == null) ok(); else { note.Text = x is OperationCanceledException ? "やめました。" : bad ?? "うまくいきませんでした。"; if (!(x is OperationCanceledException)) MessageBox.Show(this, (bad ?? "うまくいきませんでした。") + "\r\n\r\n" + x.Message, Text); Lock(false); } })); }) { IsBackground = true }.Start();
    }
    void Lock(bool on) { foreach (Control c in new Control[] { path, pick, list, icon, go }) c.Enabled = !on; if (net.App == null) go.Enabled = false; }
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
        // 試し用：--base http://127.0.0.1:番号/ で、手元の置き場から取る。--auto <フォルダー> で、画面を出さずに全部入れる
        int b = Array.IndexOf(a, "--base"); if (b >= 0 && b + 1 < a.Length) { var u = new Uri(a[b + 1]); if (!u.IsLoopback) return 2; f.Base = a[b + 1]; }
        int k = Array.IndexOf(a, "--auto"); if (k >= 0 && k + 1 < a.Length) try { f.List(); f.Install(a[k + 1], f.Chars); return 0; } catch (Exception e) { File.WriteAllText(a[k + 1].TrimEnd('\\') + ".error.txt", e.ToString()); return 1; }
        SetProcessDPIAware(); Application.EnableVisualStyles(); Application.SetCompatibleTextRenderingDefault(false); Application.Run(new SetupForm(f)); return 0;
    }
}
