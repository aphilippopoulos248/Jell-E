<#
  Jell-E's eyes and hands on the Windows desktop: a small helper process that
  the app (desktop/desktop-helper.js) keeps running while Jell-E is doing tasks.

  It answers one request per line on stdin with one line of JSON on stdout.
  Everything is in physical screen pixels (the app converts them).

    {"id":1,"op":"icon","names":["Google Chrome"],"ignorePid":123}
        Finds a desktop icon by its label: the same name (ignoring case) is
        best, then a label starting with it, then a label with it as a word
        ("chrome" finds "Google Chrome"); earlier names before later ones:
        {"id":1,"icon":{"name","path","x","y","size","visible"}} or "icon":null.
        x, y = the centre of the icon's picture and size = its width.
        path = the file behind it (e.g. the .lnk). visible = the desktop shows
        there: no window covers it (windows of process ignorePid, Jell-E
        itself, don't count).

    {"id":2,"op":"windows","procs":["chrome"]}
        The app windows those processes have open (minimized ones too), and
        the foreground window:
        {"id":2,"windows":[{"hwnd","minimized"}, ...],"foreground":hwnd}

    {"id":6,"op":"show","hwnd":12345}
        Restores that window if it's minimized and brings it to the front:
        {"id":6,"ok":true} (ok = it's in front now)

    {"id":3,"op":"covers","ignorePid":123,"max":16}
        The windows in front of the desktop, topmost first (the same ones that
        make an icon not "visible"): {"id":3,"rects":[{"x","y","w","h"}, ...]}

    {"id":4,"op":"capture","x":0,"y":0,"w":200,"h":200}
        A picture of the desktop itself (wallpaper and icons, without the
        windows in front of it) in that rectangle: {"id":4,"png":"<base64>"}

    {"id":8,"op":"active","ignorePid":123}
        The foreground window (null if it's process ignorePid's, or
        minimized): {"id":8,"window":{"x","y","w","h","closeX","closeY"}},
        its visible frame and about where its close button is.

    {"id":9,"op":"element","x":500,"y":300,"ignorePid":123}
        The control at that point, from UI Automation (or the text field
        it's in): {"id":9,"element":{"x","y","w","h","kind"}}, kind being
        "edit", "combo", "document" or "other"; null if there's nothing
        there, it's process ignorePid's, or the app takes too long to say.

    {"id":10,"op":"watch","x":500,"y":300,"ignorePid":123}
        Starts watching the text field at that point as it's typed into:
        {"id":10,"caret":{"length","x","y","h","fx","fy","fw","fh"}} (see
        'caret'), or "caret":null if there's nothing to watch there.

    {"id":11,"op":"caret"}
        The watched field now: "length" characters, the last one ending at
        x (its right edge; -1 if that's not known), y (its middle), "h" tall,
        and the field's bounds fx, fy, fw, fh: {"id":11,"caret":{...}} or null.

    {"id":7,"op":"screen","x":0,"y":0,"w":120,"h":120}
        A picture of what's on the screen in that rectangle, windows and all
        (for a bud on a button): {"id":7,"png":"<base64>"}

    {"id":5,"op":"open","file":"C:\\...\\Discord.lnk","args":""}
        Opens it the way double-clicking it on the desktop would: Explorer
        itself starts it, so the app gets Explorer's environment and doesn't
        inherit Jell-E's (like your API key). {"id":5,"ok":true}

  Errors come back as {"id":n,"error":"..."}.

  Desktop icons are read through the Shell's own interface for the desktop's
  view (IFolderView), the supported way to ask where icons are. (UI
  Automation doesn't list the desktop's icons on Windows 11.)
#>
$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = New-Object System.Text.UTF8Encoding $false
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false

Add-Type -AssemblyName System.Drawing
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;

public class JelleIcon {
  public string name;
  public string path;
  public int x, y, size;
  public bool visible;
}

public class JelleRect {
  public int x, y, w, h;
}

public class JelleWindow {
  public long hwnd;
  public bool minimized;
}

public class JelleActive {
  public int x, y, w, h;      // the visible frame
  public int closeX, closeY;  // about where its close button is
}

public static class JelleDesktop {
  // ---- Win32 ----------------------------------------------------------------

  [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X, Y; }
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
  delegate bool EnumProc(IntPtr hwnd, IntPtr lParam);

  [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr value);
  [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] static extern uint GetDpiForWindow(IntPtr hwnd);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc proc, IntPtr lParam);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hwnd);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr hwnd);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr hwnd, StringBuilder name, int max);
  [DllImport("user32.dll")] static extern int GetWindowTextLength(IntPtr hwnd);
  [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr hwnd, int index);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr hwnd, out RECT rect);
  [DllImport("user32.dll")] static extern bool GetLayeredWindowAttributes(IntPtr hwnd, out uint key, out byte alpha, out uint flags);
  [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr hwnd, uint cmd);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern bool ClientToScreen(IntPtr hwnd, ref POINT pt);
  [DllImport("user32.dll")] static extern bool PrintWindow(IntPtr hwnd, IntPtr hdc, uint flags);
  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr hwnd, int cmd);
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr hwnd);
  [DllImport("user32.dll")] static extern bool BringWindowToTop(IntPtr hwnd);
  [DllImport("user32.dll")] static extern bool AttachThreadInput(uint from, uint to, bool attach);
  [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindowEx(IntPtr parent, IntPtr after, string cls, string title);
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr hwnd, int attr, out int value, int size);
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr hwnd, int attr, out RECT value, int size);
  [DllImport("shell32.dll")] static extern int SHGetNameFromIDList(IntPtr pidl, uint sigdn, out IntPtr name);

  const int GWL_EXSTYLE = -20;
  const int WS_EX_TRANSPARENT = 0x20;
  const int WS_EX_LAYERED = 0x80000;
  const uint LWA_ALPHA = 0x2;
  const uint GW_OWNER = 4;
  const uint PW_RENDERFULLCONTENT = 2;
  const int DWMWA_EXTENDED_FRAME_BOUNDS = 9;
  const int DWMWA_CLOAKED = 14;
  const uint SIGDN_NORMALDISPLAY = 0;
  const uint SIGDN_FILESYSPATH = 0x80058000;
  const uint SVGIO_BACKGROUND = 0;
  const uint SVGIO_ALLVIEW = 2;

  // ---- the Shell's view of the desktop (COM) --------------------------------

  [ComImport, Guid("85CB6900-4D95-11CF-960C-0080C7F4EE85"), InterfaceType(ComInterfaceType.InterfaceIsDual)]
  interface IShellWindows {
    void _Count(); void _Item(); void _NewEnum(); void _Register(); void _RegisterPending();
    void _Revoke(); void _OnNavigate(); void _OnActivated();
    [PreserveSig] int FindWindowSW(ref object loc, ref object locRoot, int swClass, out int hwnd, int options,
                                   [MarshalAs(UnmanagedType.IDispatch)] out object dispatch);
  }

  [ComImport, Guid("6D5140C1-7436-11CE-8034-00AA006009FA"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IServiceProvider {
    [PreserveSig] int QueryService(ref Guid service, ref Guid iid, [MarshalAs(UnmanagedType.IUnknown)] out object obj);
  }

  [ComImport, Guid("000214E2-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IShellBrowser {
    void _GetWindow(); void _ContextSensitiveHelp(); void _InsertMenusSB(); void _SetMenuSB();
    void _RemoveMenusSB(); void _SetStatusTextSB(); void _EnableModelessSB(); void _TranslateAcceleratorSB();
    void _BrowseObject(); void _GetViewStateStream(); void _GetControlWindow(); void _SendControlMsg();
    [PreserveSig] int QueryActiveShellView([MarshalAs(UnmanagedType.IUnknown)] out object view);
  }

  [ComImport, Guid("000214E3-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IShellView {
    void _GetWindow(); void _ContextSensitiveHelp(); void _TranslateAccelerator(); void _EnableModeless();
    void _UIActivate(); void _Refresh(); void _CreateViewWindow(); void _DestroyViewWindow();
    void _GetCurrentInfo(); void _AddPropertySheetPages(); void _SaveViewState(); void _SelectItem();
    [PreserveSig] int GetItemObject(uint item, ref Guid iid, [MarshalAs(UnmanagedType.IDispatch)] out object obj);
  }

  [ComImport, Guid("CDE725B0-CCC9-4519-917E-325D72FAB4CE"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IFolderView {
    void _GetCurrentViewMode(); void _SetCurrentViewMode(); void _GetFolder();
    [PreserveSig] int Item(int index, out IntPtr pidl);
    [PreserveSig] int ItemCount(uint flags, out int count);
    void _Items(); void _GetSelectionMarkedItem(); void _GetFocusedItem();
    [PreserveSig] int GetItemPosition(IntPtr pidl, out POINT pt);
  }

  static readonly Guid CLSID_ShellWindows = new Guid("9BA05972-F6A8-11CF-A442-00A0C90A8F39");
  static readonly Guid SID_STopLevelBrowser = new Guid("4C96BE40-915C-11CF-99D3-00AA004AE837");
  static readonly Guid IID_IShellBrowser = new Guid("000214E2-0000-0000-C000-000000000046");
  static readonly Guid IID_IDispatch = new Guid("00020400-0000-0000-C000-000000000046");
  const int SWC_DESKTOP = 8;
  const int SWFO_NEEDDISPATCH = 1;

  public static void Init() {
    // Physical pixels everywhere, on every monitor.
    try { if (!SetProcessDpiAwarenessContext(new IntPtr(-4))) SetProcessDPIAware(); }
    catch (EntryPointNotFoundException) { SetProcessDPIAware(); }
  }

  /** The desktop's shell view (what shows the icons), or null. */
  static object DesktopShellView() {
    IShellWindows windows = (IShellWindows)Activator.CreateInstance(Type.GetTypeFromCLSID(CLSID_ShellWindows));
    object loc = 0; // CSIDL_DESKTOP
    object root = null;
    int hwnd;
    object dispatch;
    if (windows.FindWindowSW(ref loc, ref root, SWC_DESKTOP, out hwnd, SWFO_NEEDDISPATCH, out dispatch) != 0 || dispatch == null) return null;
    Guid sid = SID_STopLevelBrowser, iid = IID_IShellBrowser;
    object browser;
    if (((IServiceProvider)dispatch).QueryService(ref sid, ref iid, out browser) != 0) return null;
    object view;
    if (((IShellBrowser)browser).QueryActiveShellView(out view) != 0) return null;
    return view;
  }

  /**
   * The desktop's scripting object (IShellFolderViewDual), which lives in
   * Explorer: its .Application.ShellExecute() runs the file from Explorer,
   * just like double-clicking it.
   */
  public static object DesktopAutomation() {
    object view = DesktopShellView();
    if (view == null) return null;
    Guid iid = IID_IDispatch;
    object automation;
    return ((IShellView)view).GetItemObject(SVGIO_BACKGROUND, ref iid, out automation) == 0 ? automation : null;
  }

  /** The window the desktop's icons live in. */
  static IntPtr DesktopList() {
    IntPtr defView = IntPtr.Zero;
    IntPtr progman = FindWindowEx(IntPtr.Zero, IntPtr.Zero, "Progman", null);
    if (progman != IntPtr.Zero) defView = FindWindowEx(progman, IntPtr.Zero, "SHELLDLL_DefView", null);
    if (defView == IntPtr.Zero) {
      // With some wallpaper settings the icons live in a WorkerW instead.
      EnumWindows(delegate (IntPtr h, IntPtr l) {
        if (ClassOf(h) != "WorkerW") return true;
        defView = FindWindowEx(h, IntPtr.Zero, "SHELLDLL_DefView", null);
        return defView == IntPtr.Zero;
      }, IntPtr.Zero);
    }
    return defView == IntPtr.Zero ? IntPtr.Zero : FindWindowEx(defView, IntPtr.Zero, "SysListView32", null);
  }

  static string NameOf(IntPtr pidl, uint sigdn) {
    IntPtr p;
    if (SHGetNameFromIDList(pidl, sigdn, out p) != 0) return null;
    try { return Marshal.PtrToStringUni(p); } finally { Marshal.FreeCoTaskMem(p); }
  }

  static int IconSize(uint dpi) {
    // The size picked in the desktop's View menu (48 = medium), at 100% scale.
    int size = 48;
    try {
      using (var key = Microsoft.Win32.Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\Shell\Bags\1\Desktop")) {
        object v = key == null ? null : key.GetValue("IconSize");
        if (v is int && (int)v >= 16 && (int)v <= 256) size = (int)v;
      }
    } catch { }
    return (int)Math.Round(size * dpi / 96.0);
  }

  /** How well a label matches the names (lower is better), or -1 if it doesn't. */
  static int Rank(string label, string[] names) {
    if (string.IsNullOrEmpty(label)) return -1;
    for (int i = 0; i < names.Length; i++) {
      string n = (names[i] ?? "").Trim();
      if (n.Length == 0) continue;
      if (string.Equals(label, n, StringComparison.OrdinalIgnoreCase)) return i * 3;
      if (label.StartsWith(n + " ", StringComparison.OrdinalIgnoreCase)) return i * 3 + 1;
      string padded = " " + label.ToLowerInvariant() + " ";
      if (padded.Contains(" " + n.ToLowerInvariant() + " ")) return i * 3 + 2;
    }
    return -1;
  }

  /**
   * Between two labels that match equally well: is `a` the app's own icon
   * rather than `b`? Labels like "Alex - Chrome" or "Downloads - Shortcut"
   * are usually profile shortcuts or copies; otherwise the shorter one wins.
   */
  static bool Plainer(string a, string b) {
    bool aDash = a.Contains(" - "), bDash = b.Contains(" - ");
    if (aDash != bDash) return bDash;
    return a.Length < b.Length;
  }

  public static JelleIcon FindIcon(string[] names, uint ignorePid) {
    IntPtr list = DesktopList();
    if (list == IntPtr.Zero) return null;
    IFolderView view = DesktopShellView() as IFolderView;
    if (view == null) return null;

    int count;
    if (view.ItemCount(SVGIO_ALLVIEW, out count) != 0) return null;
    JelleIcon best = null;
    int bestRank = int.MaxValue;
    IntPtr bestPidl = IntPtr.Zero;
    for (int i = 0; i < count; i++) {
      IntPtr pidl;
      if (view.Item(i, out pidl) != 0 || pidl == IntPtr.Zero) continue;
      string label = NameOf(pidl, SIGDN_NORMALDISPLAY);
      int rank = Rank(label, names);
      if (rank >= 0 && (rank < bestRank || (rank == bestRank && Plainer(label, best.name)))) {
        if (bestPidl != IntPtr.Zero) Marshal.FreeCoTaskMem(bestPidl);
        bestRank = rank;
        bestPidl = pidl;
        best = new JelleIcon { name = label, path = NameOf(pidl, SIGDN_FILESYSPATH) };
      } else {
        Marshal.FreeCoTaskMem(pidl);
      }
    }
    if (best == null) return null;

    try {
      POINT pos;
      if (view.GetItemPosition(bestPidl, out pos) != 0) return null;
      uint dpi = GetDpiForWindow(list);
      if (dpi == 0) dpi = 96;
      int size = IconSize(dpi);
      // The position is the top-left corner of the icon's picture (which sits
      // a few pixels into the top of its square).
      POINT c = new POINT { X = pos.X + size / 2, Y = pos.Y + (int)Math.Round(3 * dpi / 96.0) + size / 2 };
      ClientToScreen(list, ref c);
      best.x = c.X;
      best.y = c.Y;
      best.size = size;
      best.visible = IsWindowVisible(list) && DesktopShowsAt(c.X, c.Y, ignorePid);
      return best;
    } finally {
      Marshal.FreeCoTaskMem(bestPidl);
    }
  }

  // ---- windows -----------------------------------------------------------------

  static string ClassOf(IntPtr hwnd) {
    var sb = new StringBuilder(256);
    GetClassName(hwnd, sb, sb.Capacity);
    return sb.ToString();
  }

  static bool IsCloaked(IntPtr hwnd) {
    int cloaked;
    return DwmGetWindowAttribute(hwnd, DWMWA_CLOAKED, out cloaked, 4) == 0 && cloaked != 0;
  }

  static RECT BoundsOf(IntPtr hwnd) {
    RECT r;
    // (the visible frame, without the invisible resize borders)
    if (DwmGetWindowAttribute(hwnd, DWMWA_EXTENDED_FRAME_BOUNDS, out r, 16) != 0) GetWindowRect(hwnd, out r);
    return r;
  }

  /**
   * Visits the windows in front of the desktop that hide it, topmost first,
   * until `visit` returns false or the desktop is reached. Skips windows of
   * process ignorePid, minimized and hidden ("cloaked") windows, and
   * see-through ones that let clicks through (overlays like Jell-E's).
   */
  static void EachCover(uint ignorePid, Func<IntPtr, RECT, bool> visit) {
    EnumWindows(delegate (IntPtr h, IntPtr l) {
      if (!IsWindowVisible(h)) return true;
      string cls = ClassOf(h);
      if (cls == "Progman" || cls == "WorkerW") return false; // reached the desktop
      uint pid;
      GetWindowThreadProcessId(h, out pid);
      if (pid == ignorePid || IsIconic(h) || IsCloaked(h)) return true;
      int ex = GetWindowLong(h, GWL_EXSTYLE);
      if ((ex & WS_EX_LAYERED) != 0) {
        if ((ex & WS_EX_TRANSPARENT) != 0) return true;
        uint key, flags;
        byte alpha;
        if (GetLayeredWindowAttributes(h, out key, out alpha, out flags) && (flags & LWA_ALPHA) != 0 && alpha == 0) return true;
      }
      RECT r = BoundsOf(h);
      if (r.Right <= r.Left || r.Bottom <= r.Top) return true;
      return visit(h, r);
    }, IntPtr.Zero);
  }

  /** Is (x, y) on the desktop itself, with no window in front of it? */
  static bool DesktopShowsAt(int x, int y, uint ignorePid) {
    bool shows = true;
    EachCover(ignorePid, (h, r) => {
      if (x >= r.Left && x < r.Right && y >= r.Top && y < r.Bottom) shows = false;
      return shows;
    });
    return shows;
  }

  /** The windows in front of the desktop, topmost first (at most `max`). */
  public static JelleRect[] Covers(uint ignorePid, int max) {
    var rects = new List<JelleRect>();
    EachCover(ignorePid, (h, r) => {
      rects.Add(new JelleRect { x = r.Left, y = r.Top, w = r.Right - r.Left, h = r.Bottom - r.Top });
      return rects.Count < max;
    });
    return rects.ToArray();
  }

  /**
   * The app windows of the processes with these names: visible, unowned,
   * titled, and not tiny (unless minimized: then they're down in the taskbar).
   */
  public static JelleWindow[] AppWindows(string[] processNames) {
    var pids = new HashSet<uint>();
    foreach (string name in processNames) {
      foreach (Process p in Process.GetProcessesByName(name)) {
        pids.Add((uint)p.Id);
        p.Dispose();
      }
    }
    var found = new List<JelleWindow>();
    if (pids.Count == 0) return found.ToArray();
    EnumWindows(delegate (IntPtr h, IntPtr l) {
      uint pid;
      GetWindowThreadProcessId(h, out pid);
      if (!pids.Contains(pid) || !IsWindowVisible(h) || IsCloaked(h)) return true;
      if (GetWindow(h, GW_OWNER) != IntPtr.Zero || GetWindowTextLength(h) == 0) return true;
      bool minimized = IsIconic(h);
      RECT r = BoundsOf(h);
      if (!minimized && (r.Right - r.Left < 150 || r.Bottom - r.Top < 100)) return true;
      found.Add(new JelleWindow { hwnd = h.ToInt64(), minimized = minimized });
      return true;
    }, IntPtr.Zero);
    return found.ToArray();
  }

  public static long Foreground() {
    return GetForegroundWindow().ToInt64();
  }

  /**
   * The foreground window (unless it's one of process ignorePid's, or
   * minimized): its visible frame and about where its close button is (the
   * usual caption buttons are 46 x 32 at 100% scale, in the top-right corner).
   */
  public static JelleActive Active(uint ignorePid) {
    IntPtr h = GetForegroundWindow();
    if (h == IntPtr.Zero || IsIconic(h)) return null;
    uint pid;
    GetWindowThreadProcessId(h, out pid);
    if (pid == ignorePid) return null;
    RECT r = BoundsOf(h);
    if (r.Right - r.Left < 50 || r.Bottom - r.Top < 30) return null;
    uint dpi = GetDpiForWindow(h);
    double s = (dpi == 0 ? 96 : dpi) / 96.0;
    return new JelleActive {
      x = r.Left, y = r.Top, w = r.Right - r.Left, h = r.Bottom - r.Top,
      closeX = r.Right - (int)Math.Round(23 * s), closeY = r.Top + (int)Math.Round(16 * s),
    };
  }

  /** Restores a window if it's minimized and brings it to the front. Is it in front now? */
  public static bool BringUp(long hwnd) {
    IntPtr h = new IntPtr(hwnd);
    ShowWindow(h, IsIconic(h) ? 9 /* SW_RESTORE */ : 5 /* SW_SHOW */);
    if (SetForegroundWindow(h)) return true;
    // Windows only lets the app you're using put another window in front.
    // Borrow its say for a moment by sharing its input.
    uint ignored;
    uint theirs = GetWindowThreadProcessId(GetForegroundWindow(), out ignored);
    uint mine = GetCurrentThreadId();
    bool attached = theirs != 0 && theirs != mine && AttachThreadInput(mine, theirs, true);
    try {
      BringWindowToTop(h);
      return SetForegroundWindow(h);
    } finally {
      if (attached) AttachThreadInput(mine, theirs, false);
    }
  }

  // ---- pictures of the desktop -------------------------------------------------

  /**
   * A PNG (base64) of the desktop itself in a rectangle of the screen: the
   * wallpaper and icons, without the windows in front of them. The desktop
   * window draws itself into a bitmap for us, wherever it's covered.
   */
  public static string Capture(int x, int y, int w, int h) {
    IntPtr desktop = FindWindowEx(IntPtr.Zero, IntPtr.Zero, "Progman", null);
    if (desktop == IntPtr.Zero || w <= 0 || h <= 0) return null;
    RECT d;
    GetWindowRect(desktop, out d);
    using (var whole = new Bitmap(d.Right - d.Left, d.Bottom - d.Top, PixelFormat.Format32bppRgb)) {
      using (var g = Graphics.FromImage(whole)) {
        IntPtr hdc = g.GetHdc();
        try { if (!PrintWindow(desktop, hdc, PW_RENDERFULLCONTENT)) return null; }
        finally { g.ReleaseHdc(hdc); }
      }
      var part = Rectangle.Intersect(new Rectangle(x - d.Left, y - d.Top, w, h), new Rectangle(0, 0, whole.Width, whole.Height));
      if (part.Width <= 0 || part.Height <= 0) return null;
      using (var piece = new Bitmap(w, h, PixelFormat.Format32bppRgb)) {
        using (var g = Graphics.FromImage(piece)) {
          g.DrawImage(whole, new Rectangle(part.X - (x - d.Left), part.Y - (y - d.Top), part.Width, part.Height), part, GraphicsUnit.Pixel);
        }
        using (var png = new MemoryStream()) {
          piece.Save(png, ImageFormat.Png);
          return Convert.ToBase64String(png.ToArray());
        }
      }
    }
  }

  /**
   * A PNG (base64) of what's on the screen in a rectangle, windows and all.
   * (Windows that keep themselves out of screenshots, like Jell-E's while it
   * works, aren't in it.)
   */
  public static string Screen(int x, int y, int w, int h) {
    if (w <= 0 || h <= 0) return null;
    using (var piece = new Bitmap(w, h, PixelFormat.Format32bppRgb)) {
      using (var g = Graphics.FromImage(piece)) {
        g.CopyFromScreen(x, y, 0, 0, new Size(w, h), CopyPixelOperation.SourceCopy);
      }
      using (var png = new MemoryStream()) {
        piece.Save(png, ImageFormat.Png);
        return Convert.ToBase64String(png.ToArray());
      }
    }
  }
}
'@

# The control under a point, from UI Automation (for a bud on a text field:
# how big the field is). It's asked on a thread of its own with a time limit,
# so an app that doesn't answer can't hold up the helper. (If UI Automation
# can't be loaded, 'element' just answers null.)
$script:automation = $false
try {
  Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, WindowsBase
  $refs = @(
    [System.Windows.Automation.AutomationElement].Assembly.Location,
    [System.Windows.Automation.ControlType].Assembly.Location,
    [System.Windows.Point].Assembly.Location
  )
  Add-Type -ReferencedAssemblies $refs -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Automation.Text;

public class JelleElement {
  public int x, y, w, h;  // its bounds
  public string kind;     // "edit", "combo", "document" or "other"
}

public class JelleCaret {
  public int length;          // how many characters the text field has
  public int x, y, h;         // where its last character ends: its right edge, middle and height (x = -1: unknown)
  public int fx, fy, fw, fh;  // the field's bounds
}

public static class JelleAutomation {
  [StructLayout(LayoutKind.Sequential)] struct POINT { public int X, Y; }
  [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(POINT p);

  class Step { public AutomationElement El; public Rect Box; public ControlType Type; }

  static AutomationElement watched;  // the text field being typed into (Watch)
  static TextPattern watchedText;

  /** The control at (x, y), or null (nothing there, it's process ignorePid's, or no answer within timeoutMs). */
  public static JelleElement At(int x, int y, uint ignorePid, int timeoutMs) {
    return Run(() => {
      var path = PathAt(x, y, ignorePid);
      if (path == null) return null;
      var pick = path[FieldIn(path)];
      var b = pick.Box;
      if (b.IsEmpty || b.Width < 1 || b.Height < 1) return null;
      var type = pick.Type;
      return new JelleElement {
        x = (int)Math.Round(b.X), y = (int)Math.Round(b.Y),
        w = (int)Math.Round(b.Width), h = (int)Math.Round(b.Height),
        kind = type == ControlType.Edit ? "edit" : type == ControlType.ComboBox ? "combo"
             : type == ControlType.Document ? "document" : "other",
      };
    }, timeoutMs);
  }

  /** Starts watching the text field at (x, y) (or whatever's there) as it's typed into, and says how it is now (see Caret). */
  public static JelleCaret Watch(int x, int y, uint ignorePid, int timeoutMs) {
    return Run(() => {
      watched = null;
      watchedText = null;
      var path = PathAt(x, y, ignorePid);
      if (path == null) return null;
      var el = path[FieldIn(path)].El;
      object pattern;
      if (el.TryGetCurrentPattern(TextPattern.Pattern, out pattern)) watchedText = (TextPattern)pattern;
      watched = el;
      return CaretNow();
    }, timeoutMs);
  }

  /** The watched text field now: how much text it has and where its last character is (null if none, or no answer within timeoutMs). */
  public static JelleCaret Caret(int timeoutMs) {
    return Run(CaretNow, timeoutMs);
  }

  static JelleCaret CaretNow() {
    var el = watched;
    if (el == null) return null;
    var box = el.Current.BoundingRectangle;
    var c = new JelleCaret {
      x = -1,
      fx = (int)Math.Round(box.X), fy = (int)Math.Round(box.Y),
      fw = (int)Math.Round(box.Width), fh = (int)Math.Round(box.Height),
    };
    // How much text there is: its value says best (an empty field's text can
    // be its placeholder, like "Search"). Where it ends: its text.
    string v = null;
    object value;
    if (el.TryGetCurrentPattern(ValuePattern.Pattern, out value)) v = ((ValuePattern)value).Current.Value;
    if (v != null) c.length = v.Length;
    var text = watchedText;
    if (text != null && (v == null || v.Length > 0)) {
      var all = text.DocumentRange;
      int n = all.GetText(4000).Length;
      if (v == null) c.length = n;
      if (n > 0) {
        var last = all.Clone();
        last.MoveEndpointByUnit(TextPatternRangeEndpoint.Start, TextUnit.Character, n - 1);
        var rects = last.GetBoundingRectangles();
        if (rects.Length > 0) {
          var r = rects[rects.Length - 1];
          c.x = (int)Math.Round(r.Right);
          c.y = (int)Math.Round(r.Y + r.Height / 2);
          c.h = (int)Math.Round(r.Height);
        }
      }
    }
    return c;
  }

  /** Does `work` on a thread of its own: its answer, or null if it fails or takes longer than timeoutMs. */
  static T Run<T>(Func<T> work, int timeoutMs) where T : class {
    T answer = null;
    var worker = new Thread(() => {
      try { answer = work(); } catch (Exception) { }
    });
    worker.IsBackground = true;
    worker.Start();
    return worker.Join(timeoutMs) ? answer : null;
  }

  /**
   * The controls at (x, y), outermost first, or null. UI Automation's own
   * FromPoint stops at see-through overlays that cover the screen (like
   * NVIDIA's), so: the window a click there would really land in
   * (WindowFromPoint skips those), then down through its controls, into the
   * smallest one under the point each time (a level at a time, fetching
   * what's needed of all the children at once).
   */
  static List<Step> PathAt(int x, int y, uint ignorePid) {
    IntPtr hwnd = WindowFromPoint(new POINT { X = x, Y = y });
    if (hwnd == IntPtr.Zero) return null;
    var root = AutomationElement.FromHandle(hwnd);
    if (root == null || (uint)root.Current.ProcessId == ignorePid) return null;

    var cache = new CacheRequest();
    cache.Add(AutomationElement.BoundingRectangleProperty);
    cache.Add(AutomationElement.ControlTypeProperty);
    var pt = new Point(x, y);
    var path = new List<Step> { new Step { El = root, Box = root.Current.BoundingRectangle, Type = root.Current.ControlType } };
    var el = root;
    for (int depth = 0; depth < 40; depth++) {
      AutomationElementCollection kids;
      using (cache.Activate()) kids = el.FindAll(TreeScope.Children, Condition.TrueCondition);
      Step best = null;
      foreach (AutomationElement kid in kids) {
        var r = (Rect)kid.GetCachedPropertyValue(AutomationElement.BoundingRectangleProperty);
        if (r.IsEmpty || !r.Contains(pt)) continue;
        if (best == null || r.Width * r.Height < best.Box.Width * best.Box.Height) {
          best = new Step { El = kid, Box = r, Type = (ControlType)kid.GetCachedPropertyValue(AutomationElement.ControlTypeProperty) };
        }
      }
      if (best == null) break;
      el = best.El;
      path.Add(best);
    }
    return path;
  }

  /** Which step of a PathAt is the text field it's in, if it's in one (the point may be on the text inside it), else the innermost. */
  static int FieldIn(List<Step> path) {
    for (int i = path.Count - 1; i >= 0 && i >= path.Count - 5; i--) {
      var t = path[i].Type;
      if (t == ControlType.Edit || t == ControlType.ComboBox) return i;
    }
    return path.Count - 1;
  }
}
'@
  $script:automation = $true
} catch {
  [Console]::Error.WriteLine("UI Automation isn't available: $($_.Exception.Message)")
}

[JelleDesktop]::Init()
[Console]::Out.WriteLine('{"ready":true}')
[Console]::Out.Flush()

while ($true) {
  $line = [Console]::In.ReadLine()
  if ($null -eq $line) { break } # the app went away
  $line = $line.Trim().TrimStart([char]0xFEFF) # (some writers start with a byte order mark)
  if (-not $line) { continue }
  $id = $null
  try {
    $req = $line | ConvertFrom-Json
    $id = $req.id
    switch ($req.op) {
      'icon' {
        $icon = [JelleDesktop]::FindIcon([string[]]@($req.names), [uint32]$req.ignorePid)
        $out = @{ id = $id; icon = $icon }
      }
      'windows' {
        $out = @{ id = $id; windows = @([JelleDesktop]::AppWindows([string[]]@($req.procs))); foreground = [JelleDesktop]::Foreground() }
      }
      'covers' {
        $out = @{ id = $id; rects = @([JelleDesktop]::Covers([uint32]$req.ignorePid, [int]$req.max)) }
      }
      'capture' {
        $png = [JelleDesktop]::Capture([int]$req.x, [int]$req.y, [int]$req.w, [int]$req.h)
        if ($null -eq $png) { throw "couldn't get a picture of the desktop" }
        $out = @{ id = $id; png = $png }
      }
      'active' {
        $out = @{ id = $id; window = [JelleDesktop]::Active([uint32]$req.ignorePid) }
      }
      'element' {
        $element = $null
        if ($script:automation) { $element = [JelleAutomation]::At([int]$req.x, [int]$req.y, [uint32]$req.ignorePid, 800) }
        $out = @{ id = $id; element = $element }
      }
      'watch' {
        $caret = $null
        if ($script:automation) { $caret = [JelleAutomation]::Watch([int]$req.x, [int]$req.y, [uint32]$req.ignorePid, 800) }
        $out = @{ id = $id; caret = $caret }
      }
      'caret' {
        $caret = $null
        if ($script:automation) { $caret = [JelleAutomation]::Caret(300) }
        $out = @{ id = $id; caret = $caret }
      }
      'screen' {
        $png = [JelleDesktop]::Screen([int]$req.x, [int]$req.y, [int]$req.w, [int]$req.h)
        if ($null -eq $png) { throw "couldn't get a picture of the screen" }
        $out = @{ id = $id; png = $png }
      }
      'show' {
        $out = @{ id = $id; ok = [JelleDesktop]::BringUp([long]$req.hwnd) }
      }
      'open' {
        $desktop = [JelleDesktop]::DesktopAutomation()
        if ($null -eq $desktop) { throw "couldn't reach the desktop (is Explorer running?)" }
        $arguments = if ($req.args) { [string]$req.args } else { '' }
        $desktop.Application.ShellExecute([string]$req.file, $arguments, '', 'open', 1)
        $out = @{ id = $id; ok = $true }
      }
      default { $out = @{ id = $id; error = "unknown op: $($req.op)" } }
    }
  } catch {
    $out = @{ id = $id; error = $_.Exception.Message }
  }
  [Console]::Out.WriteLine(($out | ConvertTo-Json -Compress -Depth 4))
  [Console]::Out.Flush()
}
