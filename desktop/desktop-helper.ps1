<#
  Jell-E's eyes on the Windows desktop, and its touch: a small helper process
  that the app (desktop/desktop-helper.js) keeps running while Jell-E is
  doing tasks.

  It looks: where icons, taskbar buttons, windows and text fields are, and
  what's on the screen around a bud (asked for by desktop/tasks.js). And it
  presses and scrolls things without the mouse (desktop/touch.js): it asks
  the app to do it through UI Automation, the way a screen reader does for
  someone who can't use a mouse, so the cursor never moves. It never moves
  the mouse and never sends keys itself: those go through Windows-MCP
  (desktop/windows-mcp.js), and the mouse only when the user has said so.

  It answers one request per line on stdin with one line of JSON on stdout.
  Everything is in physical screen pixels (the app converts them). A new
  request needs a case in the switch at the bottom and a few lines here.

    {"id":1,"op":"icon","names":["Google Chrome"],"ignorePid":123}
        Finds a desktop icon by its label: the same name (ignoring case) is
        best, then a label starting with it, then a label with it as a word
        ("chrome" finds "Google Chrome"); earlier names before later ones:
        {"id":1,"icon":{"name","path","x","y","size","visible"}} or "icon":null.
        x, y = the centre of the icon's picture and size = its width.
        path = the file behind it (e.g. the .lnk). visible = the desktop shows
        there: no window covers it (windows of process ignorePid, Jell-E
        itself, don't count).

    {"id":16,"op":"taskbutton","names":["Google Chrome"]}
        Finds a button on the taskbar (a pinned or running app) by its name,
        matched like 'icon': {"id":16,"button":{"name","x","y","w","h"}}
        (x, y = its centre) or "button":null.

    {"id":19,"op":"icons"}
        Every desktop icon: {"id":19,"icons":[{"name","x","y","size"}, ...]}
        (x, y = the centre of its picture; empty if the desktop's icons are hidden).

    {"id":20,"op":"embed","hwnd":1234,"x":0,"y":0,"w":2560,"h":1600,"layer":"under"}
        Puts one of Jell-E's windows inside the desktop itself, at that
        rectangle: "under" its icons (over the wallpaper) or "over" them,
        behind every other window (the evil desktop: desktop/infect.js):
        {"id":20,"embedded":true}. The window must not be waiting on this
        answer (the move sends it messages).

    {"id":21,"op":"windows","ignorePid":123,"max":40}
        The windows in front of the desktop, topmost first, as one string:
        {"id":21,"windows":"id,x,y,w,h,app;id,x,y,w,h,app;..."}: each one's
        handle, its visible frame, and app = 1 if it's an app's own window
        (not a menu, tooltip, flyout or dialog). The taskbars aren't in it.
        (The evil desktop puts its sludge on them: desktop/infect.js.)
        With "watch":true it goes on telling, unasked, the moment a window
        moves, opens, closes or goes in front of another (every step of a
        drag): lines {"event":"windows","at":123,"windows":"..."},
        until "watch":false. ("at", in the answer too: ms on the helper's
        clock when it looked, to tell which of two is the newer.)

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
        x (its right edge), y (its middle), "h" tall (h = 0: where it ends
        isn't known; x and y are below 0 on a screen left of or above the
        main one),
        and the field's bounds fx, fy, fw, fh: {"id":11,"caret":{...}} or null.

    {"id":7,"op":"screen","x":0,"y":0,"w":120,"h":120}
        A picture of what's on the screen in that rectangle, windows and all
        (for a bud on a button): {"id":7,"png":"<base64>"}

    {"id":12,"op":"press","x":500,"y":300,"how":"click","ignorePid":123}
        Presses what's at that point, as a click there would, without the
        mouse: {"id":12,"pressed":{"did","kind","name","error","slow"}}.
        did = what that came to: "press" (a button, a link), "toggle" (a
        check box), "select" (a tab, a list item), "expand" / "collapse" (a
        combo box, a menu), "focus" (a text field: it has the keyboard now),
        or "" if nothing there can be pressed this way. kind and name say
        what it is. how = "click", "open" (a double click) or "add" (a
        click with Ctrl held: adds to the selection). error = why it failed,
        if it did; slow = it hadn't finished in time (it may have opened a
        dialog). "pressed":null if there's nothing there at all.

    {"id":13,"op":"focus"}
        Gives the watched text field (see 'watch') the keyboard, so that
        keys typed next go into it: {"id":13,"field":{"focused","value"}}:
        whether it has the keyboard now, and its text (null if that can't
        be read). "field":null if no field is being watched. With
        "give":false it only says how the field is.

    {"id":15,"op":"scroll","x":500,"y":300,"dx":0,"dy":3,"notch":100,"ignorePid":123}
        Scrolls what's at that point by so many turns of a mouse wheel (dy:
        down is positive; dx: right is positive; a turn is `notch` pixels),
        without the mouse: {"id":15,"scrolled":{"kind","name","moved"}}
        (moved = false: it was at the end already), or "scrolled":null if
        nothing there scrolls.

    {"id":17,"op":"media"}
        What's playing, from Windows' media controls (the ones Spotify,
        browsers and music apps report to, which the volume flyout shows):
        {"id":17,"media":[{"app","title","artist","album","status","position",
        "duration","updated","current"}, ...]}. app = the app's ID (e.g.
        "Spotify.exe"), status = "playing", "paused", "stopped", ...;
        position and duration in seconds, position being where it was at
        `updated` (ms since 1970); current = the one Windows puts first.

    {"id":18,"op":"mediaControl","app":"Spotify.exe","action":"pause"}
        Asks that app's media session to "play", "pause", "toggle", "stop",
        "next" or "previous": {"id":18,"done":true} (false: it said no, or
        there's no such session).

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
  [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr hwnd, int index);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr hwnd, out RECT rect);
  [DllImport("user32.dll")] static extern bool GetLayeredWindowAttributes(IntPtr hwnd, out uint key, out byte alpha, out uint flags);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern bool ClientToScreen(IntPtr hwnd, ref POINT pt);
  [DllImport("user32.dll")] static extern bool PrintWindow(IntPtr hwnd, IntPtr hdc, uint flags);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindowEx(IntPtr parent, IntPtr after, string cls, string title);
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr hwnd, int attr, out int value, int size);
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr hwnd, int attr, out RECT value, int size);
  [DllImport("shell32.dll")] static extern int SHGetNameFromIDList(IntPtr pidl, uint sigdn, out IntPtr name);

  const int GWL_EXSTYLE = -20;
  const int WS_EX_TRANSPARENT = 0x20;
  const int WS_EX_LAYERED = 0x80000;
  const uint LWA_ALPHA = 0x2;
  const uint PW_RENDERFULLCONTENT = 2;
  const int DWMWA_EXTENDED_FRAME_BOUNDS = 9;
  const int DWMWA_CLOAKED = 14;
  const uint SIGDN_NORMALDISPLAY = 0;
  const uint SIGDN_FILESYSPATH = 0x80058000;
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

  /** Every icon on the desktop: where its picture is (name, x, y = its centre, size). No path, and `visible` isn't worked out. */
  public static JelleIcon[] AllIcons() {
    var icons = new List<JelleIcon>();
    IntPtr list = DesktopList();
    if (list == IntPtr.Zero || !IsWindowVisible(list)) return icons.ToArray(); // (icons hidden: View > Show desktop icons)
    IFolderView view = DesktopShellView() as IFolderView;
    if (view == null) return icons.ToArray();
    int count;
    if (view.ItemCount(SVGIO_ALLVIEW, out count) != 0) return icons.ToArray();
    uint dpi = GetDpiForWindow(list);
    if (dpi == 0) dpi = 96;
    int size = IconSize(dpi);
    for (int i = 0; i < count && i < 500; i++) {
      IntPtr pidl;
      if (view.Item(i, out pidl) != 0 || pidl == IntPtr.Zero) continue;
      try {
        POINT pos;
        if (view.GetItemPosition(pidl, out pos) != 0) continue;
        POINT c = new POINT { X = pos.X + size / 2, Y = pos.Y + (int)Math.Round(3 * dpi / 96.0) + size / 2 };
        ClientToScreen(list, ref c);
        icons.Add(new JelleIcon { name = NameOf(pidl, SIGDN_NORMALDISPLAY), x = c.X, y = c.Y, size = size });
      } finally {
        Marshal.FreeCoTaskMem(pidl);
      }
    }
    return icons.ToArray();
  }

  // ---- living in the desktop ---------------------------------------------------

  [DllImport("user32.dll")] static extern IntPtr GetParent(IntPtr hwnd);
  [DllImport("user32.dll")] static extern IntPtr SetParent(IntPtr child, IntPtr parent);
  [DllImport("user32.dll")] static extern int SetWindowLong(IntPtr hwnd, int index, int value);
  [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr hwnd, IntPtr after, int x, int y, int w, int h, uint flags);
  [DllImport("user32.dll")] static extern bool ScreenToClient(IntPtr hwnd, ref POINT pt);
  [DllImport("user32.dll")] static extern bool IsWindow(IntPtr hwnd);

  /**
   * Puts a window (one of Jell-E's) inside the desktop itself, at x, y, w, h
   * (physical screen px): "under" the icons (over the wallpaper) or "over"
   * them. It's a child of the window that holds the desktop's icons (Progman,
   * on Windows 11), so it's behind every other window, like the wallpaper,
   * and goes when the desktop does (Explorer restarting). Returns null, or
   * why it couldn't.
   */
  public static string Embed(IntPtr hwnd, int x, int y, int w, int h, string layer) {
    if (!IsWindow(hwnd)) return "no such window";
    IntPtr list = DesktopList();
    IntPtr defView = list == IntPtr.Zero ? IntPtr.Zero : GetParent(list);
    IntPtr host = defView == IntPtr.Zero ? IntPtr.Zero : GetParent(defView);
    if (host == IntPtr.Zero) return "couldn't find the desktop";
    const int GWL_STYLE = -16;
    const uint WS_POPUP = 0x80000000, WS_CHILD = 0x40000000;
    uint style = (uint)GetWindowLong(hwnd, GWL_STYLE);
    SetWindowLong(hwnd, GWL_STYLE, unchecked((int)((style & ~WS_POPUP) | WS_CHILD)));
    if (SetParent(hwnd, host) == IntPtr.Zero && GetParent(hwnd) != host) return "couldn't move into the desktop";
    POINT at = new POINT { X = x, Y = y };
    ScreenToClient(host, ref at);
    const uint SWP_NOACTIVATE = 0x10, SWP_SHOWWINDOW = 0x40;
    // (under: just below the icons' view; over: on top of everything in the desktop)
    IntPtr after = layer == "under" ? defView : IntPtr.Zero;
    if (!SetWindowPos(hwnd, after, at.X, at.Y, w, h, SWP_NOACTIVATE | SWP_SHOWWINDOW)) return "couldn't place it in the desktop";
    return null;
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

  [DllImport("user32.dll", EntryPoint = "GetWindow")] static extern IntPtr GetRelated(IntPtr hwnd, uint which);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int InternalGetWindowText(IntPtr hwnd, StringBuilder text, int max);
  [DllImport("user32.dll")] static extern IntPtr MonitorFromWindow(IntPtr hwnd, uint flags);
  [StructLayout(LayoutKind.Sequential)] struct MONITORINFO { public int cbSize; public RECT rcMonitor, rcWork; public uint dwFlags; }
  [DllImport("user32.dll")] static extern bool GetMonitorInfo(IntPtr monitor, ref MONITORINFO info);

  /**
   * The windows in front of the desktop, topmost first (at most `max`), as
   * "id,x,y,w,h,app;...": each one's handle, its visible frame, and app = 1
   * if it's an app's own window (one you'd find with Alt+Tab: titled, not a
   * tool window or one owned by another, and not tiny) rather than a menu,
   * a tooltip, a flyout or a dialog. The same ones as 'covers', but for the
   * taskbars, and for overlays: see-through windows that some apps keep over
   * the whole screen (a game's overlay, a pen to draw on the screen with):
   * nothing's hidden behind those. (Nothing here sends the windows a
   * message: a hung app can't hold it up.)
   */
  public static string Windows(uint ignorePid, int max) {
    var sb = new StringBuilder();
    int count = 0;
    var title = new StringBuilder(4);
    EachCover(ignorePid, (h, r) => {
      string cls = ClassOf(h);
      if (cls == "Shell_TrayWnd" || cls == "Shell_SecondaryTrayWnd") return true;
      int ex = GetWindowLong(h, GWL_EXSTYLE);
      int w = r.Right - r.Left, hh = r.Bottom - r.Top;
      // (an overlay: always on top, no title bar, see-through (layered, or drawn straight by the compositor), and most of a screen)
      const int WS_EX_TOPMOST = 0x8, WS_EX_NOREDIRECTIONBITMAP = 0x200000, WS_CAPTION = 0xC00000;
      if ((ex & WS_EX_TOPMOST) != 0 && (ex & (WS_EX_LAYERED | WS_EX_NOREDIRECTIONBITMAP)) != 0 && (GetWindowLong(h, -16) & WS_CAPTION) != WS_CAPTION) {
        var info = new MONITORINFO { cbSize = Marshal.SizeOf(typeof(MONITORINFO)) };
        if (GetMonitorInfo(MonitorFromWindow(h, 2), ref info) &&
            w >= 0.6 * (info.rcMonitor.Right - info.rcMonitor.Left) && hh >= 0.6 * (info.rcMonitor.Bottom - info.rcMonitor.Top)) return true;
      }
      bool tool = (ex & 0x80) != 0, appWindow = (ex & 0x40000) != 0;
      bool owned = GetRelated(h, 4) != IntPtr.Zero; // GW_OWNER
      bool titled = InternalGetWindowText(h, title, title.Capacity) > 0;
      uint dpi = GetDpiForWindow(h);
      double s = (dpi == 0 ? 96 : dpi) / 96.0;
      bool app = titled && w >= 220 * s && hh >= 140 * s && (appWindow || (!tool && !owned));
      if (count > 0) sb.Append(';');
      sb.Append(h.ToInt64()).Append(',').Append(r.Left).Append(',').Append(r.Top).Append(',').Append(w).Append(',').Append(hh).Append(',').Append(app ? 1 : 0);
      return ++count < max;
    });
    return sb.ToString();
  }

  // ---- watching the windows ----------------------------------------------------

  delegate void WinEventProc(IntPtr hook, uint evt, IntPtr hwnd, int idObject, int idChild, uint thread, uint time);
  [DllImport("user32.dll")] static extern IntPtr SetWinEventHook(uint eventMin, uint eventMax, IntPtr module, WinEventProc proc, uint pid, uint thread, uint flags);
  [DllImport("user32.dll")] static extern bool UnhookWinEvent(IntPtr hook);
  [StructLayout(LayoutKind.Sequential)] struct MSG { public IntPtr hwnd; public uint message; public IntPtr wParam, lParam; public uint time; public POINT pt; }
  [DllImport("user32.dll")] static extern int GetMessage(out MSG msg, IntPtr hwnd, uint min, uint max);
  [DllImport("user32.dll")] static extern IntPtr DispatchMessage(ref MSG msg);
  [DllImport("user32.dll")] static extern bool PostThreadMessage(uint thread, uint msg, IntPtr wParam, IntPtr lParam);
  [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] static extern UIntPtr SetTimer(IntPtr hwnd, UIntPtr id, uint ms, IntPtr proc);
  [DllImport("user32.dll", EntryPoint = "GetAncestor")] static extern IntPtr RootOf(IntPtr hwnd, uint which);

  const int WATCH_MIN = 6;                // ms between two lines about the windows, at least
  static System.Threading.Thread watcher; // (null: not watching)
  static uint watcherThread;
  static WinEventProc watcherProc;        // (kept: Windows calls it for as long as the hooks are set)
  static readonly System.Threading.ManualResetEvent watcherUp = new System.Threading.ManualResetEvent(false);
  static readonly System.Diagnostics.Stopwatch watchClock = System.Diagnostics.Stopwatch.StartNew();
  static uint watchIgnore;
  static int watchMax;
  static string watchLast = "";
  static long watchSaid;
  static int watchLooks;                  // how many more times the timer looks, after something happened

  /**
   * Starts (or, with on = false, stops) telling the app about the windows
   * unasked: a line {"event":"windows","at":...,"windows":"..."} (what
   * 'windows' answers) the moment one of them moves, opens, closes, or goes in front
   * of another; no more often than every WATCH_MIN ms, and only when
   * something's different. Windows says when (WinEvents: a window being
   * dragged reports every step of the way), to a thread of its own here.
   */
  public static void Watch(bool on, uint ignorePid, int max) {
    watchIgnore = ignorePid;
    watchMax = max;
    if (on == (watcher != null)) return;
    if (!on) {
      PostThreadMessage(watcherThread, 0x0012, IntPtr.Zero, IntPtr.Zero); // WM_QUIT
      watcher = null;
      return;
    }
    watcherUp.Reset();
    watcher = new System.Threading.Thread(WatchLoop);
    watcher.IsBackground = true;
    watcher.Start();
    watcherUp.WaitOne(2000);
  }

  static void WatchLoop() {
    watcherThread = GetCurrentThreadId();
    watcherProc = OnWinEvent;
    var hooks = new List<IntPtr>();
    // a window to the front (3); a move or resize starting, ending (0xA, 0xB); minimized, restored (0x16, 0x17);
    // destroyed, shown, hidden, reordered (0x8001..0x8004); moved or resized (0x800B); cloaked, uncloaked (0x8017, 0x8018)
    uint[,] ranges = { { 0x0003, 0x0003 }, { 0x000A, 0x000B }, { 0x0016, 0x0017 }, { 0x8001, 0x8004 }, { 0x800B, 0x800B }, { 0x8017, 0x8018 } };
    for (int i = 0; i < ranges.GetLength(0); i++) {
      // (0: called here, on this thread, not inside the other apps; 2: not for this process's own)
      IntPtr hook = SetWinEventHook(ranges[i, 0], ranges[i, 1], IntPtr.Zero, watcherProc, 0, 0, 0 | 2);
      if (hook != IntPtr.Zero) hooks.Add(hook);
    }
    SetTimer(IntPtr.Zero, UIntPtr.Zero, 10, IntPtr.Zero);
    watcherUp.Set();
    MSG m;
    while (GetMessage(out m, IntPtr.Zero, 0, 0) > 0) {
      if (m.message == 0x0113) { // WM_TIMER: a look or two after the last thing that happened (where it ended up)
        if (watchLooks > 0) { watchLooks--; SayWindows(); }
      }
      DispatchMessage(ref m);
    }
    foreach (IntPtr hook in hooks) UnhookWinEvent(hook);
  }

  static void OnWinEvent(IntPtr hook, uint evt, IntPtr hwnd, int idObject, int idChild, uint thread, uint time) {
    // (only windows themselves, not what's in them, their carets, the cursor: and of those, only whole windows, not parts)
    if (idObject != 0 || idChild != 0 || hwnd == IntPtr.Zero) return;
    if (evt >= 0x8001 && RootOf(hwnd, 2) != hwnd) return;
    watchLooks = 4;
    if (watchClock.ElapsedMilliseconds - watchSaid >= WATCH_MIN) SayWindows();
  }

  static void SayWindows() {
    try {
      long at = watchClock.ElapsedMilliseconds;
      string now = Windows(watchIgnore, watchMax);
      if (now == watchLast) return;
      watchLast = now;
      watchSaid = at;
      Console.Out.WriteLine("{\"event\":\"windows\",\"at\":" + at + ",\"windows\":\"" + now + "\"}");
      Console.Out.Flush();
    } catch (Exception) { }
  }

  /** ms on the clock that 'windows' answers and the lines about the windows are stamped with ("at"): which of two is the newer. */
  public static long Clock() { return watchClock.ElapsedMilliseconds; }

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

# Jell-E's own finger: a touch on the screen, as if from a touchscreen.
# Windows has one mouse pointer, and that's the user's, but a touch is a
# pointer of its own: it taps, presses and holds (a right click) and drags
# wherever it likes while the mouse stays where the user has it. (Windows
# does bring the hidden mouse pointer along to where a touch lands: it's put
# straight back afterwards, unless the user has moved it meanwhile.)
# If Windows can't do it, 'finger' answers with an error.
$script:finger = $false
try {
  Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Threading;

public static class JelleFinger {
  [StructLayout(LayoutKind.Sequential)] struct POINT { public int x, y; }
  [StructLayout(LayoutKind.Sequential)] struct RECT { public int left, top, right, bottom; }
  [StructLayout(LayoutKind.Sequential)] struct POINTER_INFO {
    public uint pointerType, pointerId, frameId, pointerFlags;
    public IntPtr sourceDevice, hwndTarget;
    public POINT ptPixelLocation, ptHimetricLocation, ptPixelLocationRaw, ptHimetricLocationRaw;
    public uint dwTime, historyCount;
    public int inputData;
    public uint dwKeyStates;
    public ulong performanceCount;
    public int buttonChangeType;
  }
  [StructLayout(LayoutKind.Sequential)] struct POINTER_TOUCH_INFO {
    public POINTER_INFO pointerInfo;
    public uint touchFlags, touchMask;
    public RECT rcContact, rcContactRaw;
    public uint orientation, pressure;
  }
  [DllImport("user32.dll", SetLastError = true)] static extern bool InitializeTouchInjection(uint maxCount, uint mode);
  [DllImport("user32.dll", SetLastError = true)] static extern bool InjectTouchInput(uint count, [In] POINTER_TOUCH_INFO[] contacts);
  [DllImport("user32.dll")] static extern bool GetCursorPos(out POINT p);
  [DllImport("user32.dll")] static extern bool SetCursorPos(int x, int y);

  const uint DOWN = 0x10000 | 0x2 | 0x4; // down, in range, in contact
  const uint HOLD = 0x20000 | 0x2 | 0x4; // update, in range, in contact
  const uint UP = 0x40000;
  static readonly object gate = new object();
  static bool ready, down;

  static void Send(int x, int y, uint flags) {
    POINTER_TOUCH_INFO c = new POINTER_TOUCH_INFO();
    c.pointerInfo.pointerType = 2; // a touch
    c.pointerInfo.pointerFlags = flags;
    c.pointerInfo.ptPixelLocation.x = x;
    c.pointerInfo.ptPixelLocation.y = y;
    c.touchMask = 1 | 2 | 4;       // contact area, orientation, pressure
    c.rcContact.left = x - 2; c.rcContact.right = x + 2;
    c.rcContact.top = y - 2; c.rcContact.bottom = y + 2;
    c.orientation = 90;
    c.pressure = 32000;
    if (!InjectTouchInput(1, new POINTER_TOUCH_INFO[] { c })) {
      throw new Exception("Windows wouldn't take the touch (error " + Marshal.GetLastWin32Error() + ")");
    }
    down = flags != UP;
  }

  // (a finger that's down has to keep saying so, or Windows takes it for gone)
  static void Hold(int x, int y, int ms) {
    for (int t = 0; t < ms; t += 20) { Thread.Sleep(20); Send(x, y, HOLD); }
  }

  static void Tap(int x, int y) {
    Send(x, y, DOWN);
    Hold(x, y, 40);
    Send(x, y, UP);
  }

  /**
   * how: "click" a tap at (x, y); "double" two; "right" press and hold
   * there, which is a touch's right click; "drag" down at (x, y), over to
   * (x2, y2), and up. In screen pixels. Returns "" when done, or what went
   * wrong.
   */
  public static string Do(string how, int x, int y, int x2, int y2) {
    lock (gate) {
      if (!ready) {
        if (!InitializeTouchInjection(1, 3)) return "Windows has no touch to give (error " + Marshal.GetLastWin32Error() + ")"; // (3: no touch rings drawn)
        ready = true;
      }
      POINT before;
      GetCursorPos(out before);
      int ex = x, ey = y; // where it ends up
      string error = "";
      try {
        if (how == "double") {
          Tap(x, y);
          Thread.Sleep(90);
          Tap(x, y);
        } else if (how == "right") {
          Send(x, y, DOWN);
          Hold(x, y, 1200);
          Send(x, y, UP);
        } else if (how == "drag") {
          ex = x2; ey = y2;
          Send(x, y, DOWN);
          Hold(x, y, 160);
          const int steps = 16;
          for (int i = 1; i <= steps; i++) {
            Thread.Sleep(20);
            Send(x + (x2 - x) * i / steps, y + (y2 - y) * i / steps, HOLD);
          }
          Hold(x2, y2, 120);
          Send(x2, y2, UP);
        } else {
          Tap(x, y);
        }
      } catch (Exception e) {
        error = e.Message;
        if (down) { try { Send(ex, ey, UP); } catch (Exception) { down = false; } }
      }
      // The mouse pointer, if Windows brought it along: back where the user had it.
      Thread.Sleep(60);
      POINT now;
      GetCursorPos(out now);
      bool moved = now.x != before.x || now.y != before.y;
      bool here = Math.Abs(now.x - ex) <= 4 && Math.Abs(now.y - ey) <= 4;
      bool there = Math.Abs(now.x - x) <= 4 && Math.Abs(now.y - y) <= 4;
      if (moved && (here || there)) SetCursorPos(before.x, before.y);
      return error;
    }
  }
}
'@
  $script:finger = $true
} catch {
  [Console]::Error.WriteLine("Jell-E desktop helper: no finger: $($_.Exception.Message)")
}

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
  public int x, y, h;         // where its last character ends: its right edge, middle and height (h = 0: unknown)
  public int fx, fy, fw, fh;  // the field's bounds
}

public class JellePressed {
  public string did;    // "press", "toggle", "select", "add", "expand", "collapse" or "focus"; "" = nothing there to press
  public string kind;   // what it is ("button", "check box", "link"...), in the system's language
  public string name;
  public string error;  // why pressing it failed, if it did
  public bool slow;     // it hadn't finished in time (a dialog it opened may be holding it up)
}

public class JelleField {
  public bool focused;   // it has the keyboard
  public string value;   // its text (null if it can't be read)
}

public class JelleButton {
  public string name;
  public int x, y, w, h;  // its centre and size
}

public class JelleScrolled {
  public string kind, name;  // what scrolled
  public bool moved;         // false: it was at the end already
}

public static class JelleAutomation {
  [StructLayout(LayoutKind.Sequential)] struct POINT { public int X, Y; }
  [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(POINT p);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindowEx(IntPtr parent, IntPtr after, string cls, string title);
  [StructLayout(LayoutKind.Sequential)] struct RECT { public int Left, Top, Right, Bottom; }
  [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr hwnd, uint which);
  [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr hwnd, uint which);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hwnd);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr hwnd);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr hwnd, out RECT r);
  [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr hwnd, int index);
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr hwnd, int attr, out int value, int size);
  [DllImport("user32.dll")] static extern bool IsWindowEnabled(IntPtr hwnd);
  [DllImport("user32.dll")] static extern IntPtr SendMessageTimeout(IntPtr hwnd, uint msg, IntPtr w, IntPtr l, uint flags, uint ms, out IntPtr result);

  class Step { public AutomationElement El; public Rect Box; public ControlType Type; public bool Off; }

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
   * smallest one under the point each time, one in sight before one scrolled
   * out of it (a level at a time, fetching what's needed of all the children
   * at once).
   *
   * WindowFromPoint isn't quite where a click lands, though, and two things
   * it finds are looked past:
   *
   *   - a window that lets clicks through to what's behind it (it says so
   *     itself when asked: ClickGoesThrough). The taskbar has them lying
   *     over the Start button, the search box, the apps and the icons by the
   *     clock: left over from older Windows, with nothing in them. (And
   *     WindowFromPoint goes right past the layer the real buttons are in,
   *     which is in front of them.) Then the window that does get the click
   *     is found from the top (ChildAt);
   *   - a tooltip. Apps show one for whatever has the keyboard, which is
   *     often the thing Jell-E pressed last, and it sits right over the
   *     button next to it. It's a little window of its own with nothing in
   *     it to press, and a real pointer would never meet it (it goes away
   *     as the pointer comes): the window under it is the one (WindowUnder).
   *     It turns up a second time among the app's own controls on the way
   *     down, and is passed over there too.
   */
  static List<Step> PathAt(int x, int y, uint ignorePid) {
    IntPtr hwnd = WindowFromPoint(new POINT { X = x, Y = y });
    if (hwnd != IntPtr.Zero && ClickGoesThrough(hwnd, x, y)) {
      IntPtr top = GetAncestor(hwnd, GA_ROOT);
      hwnd = ClickGoesThrough(top, x, y) ? WindowUnder(top, x, y) : ChildAt(top, x, y);
    }
    if (hwnd == IntPtr.Zero) return null;
    var root = AutomationElement.FromHandle(hwnd);
    for (int i = 0; i < 3 && root != null && JustATooltip(root); i++) {
      hwnd = WindowUnder(hwnd, x, y);
      if (hwnd == IntPtr.Zero) return null;
      root = AutomationElement.FromHandle(hwnd);
    }
    if (root == null || (uint)root.Current.ProcessId == ignorePid) return null;

    var cache = new CacheRequest();
    cache.Add(AutomationElement.BoundingRectangleProperty);
    cache.Add(AutomationElement.ControlTypeProperty);
    cache.Add(AutomationElement.IsOffscreenProperty);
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
        bool off = Offscreen(kid);
        if (best != null && !Better(off, r, best)) continue;
        var type = (ControlType)kid.GetCachedPropertyValue(AutomationElement.ControlTypeProperty);
        // (the tooltip again: an app's pop-ups are among its window's own controls too)
        if (type == ControlType.ToolTip || (type == ControlType.Window && JustATooltip(kid))) continue;
        best = new Step { El = kid, Box = r, Type = type, Off = off };
      }
      if (best == null) break;
      el = best.El;
      path.Add(best);
    }
    return path;
  }

  /**
   * Is this control (fetched with IsOffscreen cached) out of sight? Like a
   * list's items scrolled out of view: they still say they're where they
   * would be, which can be right over something that does show there (in
   * Chromium, a link below the list, say), and a click there gets that.
   */
  static bool Offscreen(AutomationElement el) {
    try {
      object off = el.GetCachedPropertyValue(AutomationElement.IsOffscreenProperty);
      return off is bool && (bool)off;
    } catch (Exception) {
      return false;
    }
  }

  /** Does a control under the point (`off`: out of sight, `r`: its box) beat `best`? One in sight first, then the smallest. */
  static bool Better(bool off, Rect r, Step best) {
    if (off != best.Off) return !off;
    return r.Width * r.Height < best.Box.Width * best.Box.Height;
  }

  /**
   * Is this window nothing but a tooltip? Either it is one, or it's a pop-up
   * with only a tooltip in it, which is how XAML apps (Clock, Settings,
   * Calculator...) make theirs: "PopupHost" > "Pop-up" > the tooltip. (A
   * pop-up with a menu or a list in it is not: that's there to be pressed.)
   */
  static bool JustATooltip(AutomationElement root) {
    try {
      var walker = TreeWalker.ControlViewWalker;
      var el = root;
      for (int depth = 0; depth < 3; depth++) {
        if (el.Current.ControlType == ControlType.ToolTip) return true;
        var only = walker.GetFirstChild(el);
        if (only == null || walker.GetNextSibling(only) != null) return false;
        el = only;
      }
      return el.Current.ControlType == ControlType.ToolTip;
    } catch (Exception) {
      return false;
    }
  }

  const uint GA_ROOT = 2, GW_HWNDNEXT = 2, GW_CHILD = 5;

  /**
   * Does a click at (x, y) go through this window to what's behind it? A
   * window says so itself, when asked what part of it is there. (No answer
   * in time: no.)
   */
  static bool ClickGoesThrough(IntPtr hwnd, int x, int y) {
    const uint WM_NCHITTEST = 0x84, SMTO_ABORTIFHUNG = 0x2;
    IntPtr hit;
    var where = (IntPtr)unchecked((int)(((uint)(y & 0xFFFF) << 16) | (uint)(x & 0xFFFF)));
    if (SendMessageTimeout(hwnd, WM_NCHITTEST, IntPtr.Zero, where, SMTO_ABORTIFHUNG, 200, out hit) == IntPtr.Zero) return false;
    return hit.ToInt64() == -1; // HTTRANSPARENT
  }

  /** Is this window there to be clicked at (x, y)? (Showing, switched on, and not one that clicks go through.) */
  static bool TakesClicksAt(IntPtr w, int x, int y) {
    const int GWL_EXSTYLE = -20, WS_EX_TRANSPARENT = 0x20, DWMWA_CLOAKED = 14;
    RECT r;
    int cloaked;
    if (!IsWindowVisible(w) || !IsWindowEnabled(w) || IsIconic(w) || !GetWindowRect(w, out r)) return false;
    if (x < r.Left || x >= r.Right || y < r.Top || y >= r.Bottom) return false;
    if ((GetWindowLong(w, GWL_EXSTYLE) & WS_EX_TRANSPARENT) != 0) return false;
    if (DwmGetWindowAttribute(w, DWMWA_CLOAKED, out cloaked, sizeof(int)) == 0 && cloaked != 0) return false; // (there, but not shown)
    return !ClickGoesThrough(w, x, y);
  }

  /**
   * Down from window `w` to the window inside it that a click at (x, y)
   * lands in: at each level, the frontmost child that takes clicks there.
   * (An app from the Store is a frame with the app's own window inside it,
   * and it's that one whose controls are the app's.)
   */
  static IntPtr ChildAt(IntPtr w, int x, int y) {
    for (int down = 0; down < 20; down++) {
      IntPtr kid = GetWindow(w, GW_CHILD);
      while (kid != IntPtr.Zero && !TakesClicksAt(kid, x, y)) kid = GetWindow(kid, GW_HWNDNEXT);
      if (kid == IntPtr.Zero) break;
      w = kid;
    }
    return w;
  }

  /**
   * The window a click at (x, y) would land in if the window `hwnd` is in
   * weren't there: the first one behind it on the screen that takes clicks
   * there, and the window inside that one at the point (ChildAt).
   */
  static IntPtr WindowUnder(IntPtr hwnd, int x, int y) {
    for (IntPtr w = GetWindow(GetAncestor(hwnd, GA_ROOT), GW_HWNDNEXT); w != IntPtr.Zero; w = GetWindow(w, GW_HWNDNEXT)) {
      if (TakesClicksAt(w, x, y)) return ChildAt(w, x, y);
    }
    return IntPtr.Zero;
  }

  /** Which step of a PathAt is the text field it's in, if it's in one (the point may be on the text inside it), else the innermost. */
  static int FieldIn(List<Step> path) {
    for (int i = path.Count - 1; i >= 0 && i >= path.Count - 5; i--) {
      var t = path[i].Type;
      if (t == ControlType.Edit || t == ControlType.ComboBox) return i;
    }
    return path.Count - 1;
  }

  // ---- pressing, typing and scrolling without the mouse ------------------------
  //
  // UI Automation can press a button, tick a box, pick a list item, set a
  // text field's text and scroll a pane by asking the app to do it, the way
  // a screen reader does for someone who can't use a mouse. The cursor
  // never moves, and no mouse or keyboard input is made up.

  const int REACH = 5;  // how many controls out from the point to look (the point may be on the text or picture inside a button)

  static string Short(string s) {
    if (s == null) return "";
    s = s.Replace("\r", " ").Replace("\n", " ").Trim();
    return s.Length > 80 ? s.Substring(0, 80) + "..." : s;
  }

  static T Pattern<T>(AutomationElement el, AutomationPattern pattern) where T : class {
    object p;
    return el.TryGetCurrentPattern(pattern, out p) ? p as T : null;
  }

  /**
   * What a click on this control would do, as something UI Automation can
   * do instead (and `did`, a word for it), or null if there's nothing.
   * how: "click", "open" (a double click) or "add" (a click with Ctrl held).
   */
  static Action Plan(AutomationElement el, ControlType type, string how, out string did) {
    did = null;
    var invoke = Pattern<InvokePattern>(el, InvokePattern.Pattern);
    var toggle = Pattern<TogglePattern>(el, TogglePattern.Pattern);
    var item = Pattern<SelectionItemPattern>(el, SelectionItemPattern.Pattern);
    var fold = Pattern<ExpandCollapsePattern>(el, ExpandCollapsePattern.Pattern);
    if (fold != null && fold.Current.ExpandCollapseState == ExpandCollapseState.LeafNode) fold = null;
    Action flip = null;
    string flipped = null;
    if (fold != null) {
      bool shut = fold.Current.ExpandCollapseState == ExpandCollapseState.Collapsed;
      flipped = shut ? "expand" : "collapse";
      flip = () => { if (shut) fold.Expand(); else fold.Collapse(); };
    }

    if (how == "open") {
      if (invoke != null) { did = "press"; return () => invoke.Invoke(); }
      if (flip != null) { did = flipped; return flip; }
      return null;
    }
    if (how == "add") {
      if (item != null) {
        did = "add";
        return () => { if (item.Current.IsSelected) item.RemoveFromSelection(); else item.AddToSelection(); };
      }
      if (toggle != null) { did = "toggle"; return () => toggle.Toggle(); }
      return null;
    }

    // A plain click means different things on different controls: into a
    // text field it puts the keyboard there, on a tab or a list item it
    // picks it (opening it takes a double click), on a button it presses it.
    if (type == ControlType.Edit) { did = "focus"; return () => el.SetFocus(); }
    if (type == ControlType.ComboBox) {
      if (flip != null) { did = flipped; return flip; }
      did = "focus";
      return () => el.SetFocus();
    }
    if (type == ControlType.CheckBox && toggle != null) { did = "toggle"; return () => toggle.Toggle(); }
    bool picks = type == ControlType.RadioButton || type == ControlType.TabItem || type == ControlType.ListItem ||
                 type == ControlType.DataItem || type == ControlType.TreeItem;
    if (picks && item != null) { did = "select"; return () => item.Select(); }
    if (type == ControlType.MenuItem && flip != null) { did = flipped; return flip; }
    if (invoke != null) { did = "press"; return () => invoke.Invoke(); }
    if (toggle != null) { did = "toggle"; return () => toggle.Toggle(); }
    if (item != null) { did = "select"; return () => item.Select(); }
    if (flip != null) { did = flipped; return flip; }
    return null;
  }

  /**
   * Presses what's at (x, y) as a click there would (see Plan), without the
   * mouse. Null if there's nothing there (or it's process ignorePid's, or
   * the app took longer than timeoutMs to say what's there); did = "" if
   * what's there can't be pressed this way.
   *
   * Pressing can take a while (a button that opens a dialog may not answer
   * until the dialog is closed), so once it has started it's left to
   * finish, and the answer says `slow`. But if it hasn't even started by
   * then, it's called off: it never happens after we've said it didn't.
   */
  public static JellePressed Press(int x, int y, uint ignorePid, string how, int timeoutMs) {
    var job = new JellePressed();
    var gate = new object();
    bool calledOff = false;
    var worker = new Thread(() => {
      try {
        var path = PathAt(x, y, ignorePid);
        if (path == null) return;
        Action act = null;
        string did = null;
        AutomationElement target = null;
        for (int i = path.Count - 1; i >= 0 && i >= path.Count - REACH && act == null; i--) {
          act = Plan(path[i].El, path[i].Type, how, out did);
          if (act != null) target = path[i].El;
        }
        // Nothing to press: a click would still put the keyboard there, if it can have it.
        for (int i = path.Count - 1; how == "click" && i >= 0 && i >= path.Count - REACH && act == null; i--) {
          var el = path[i].El;
          if (!el.Current.IsKeyboardFocusable) continue;
          did = "focus";
          act = () => el.SetFocus();
          target = el;
        }
        var said = target ?? path[path.Count - 1].El;
        try { job.kind = said.Current.LocalizedControlType; job.name = Short(said.Current.Name); } catch (Exception) { }
        lock (gate) {
          if (calledOff) return;
          job.did = act == null ? "" : did;
        }
        if (act == null) return;
        try { act(); } catch (Exception e) { job.error = e.Message; }
      } catch (Exception) { }
    });
    worker.IsBackground = true;
    worker.Start();
    bool finished = worker.Join(timeoutMs);
    lock (gate) {
      if (job.did == null) {
        calledOff = true;
        return null;
      }
      job.slow = !finished;
      return job;
    }
  }

  /**
   * A button on the taskbar (a pinned or running app) by its name: the
   * same name is best, then a name starting with it ("Google Chrome - 2
   * running windows"), then one with it as a word ("chrome"); earlier
   * names before later ones, and the shorter name of two as good. Null if
   * there's none (or the taskbar doesn't answer in time).
   */
  public static JelleButton TaskbarButton(string[] names, int timeoutMs) {
    return Run(() => {
      JelleButton best = null;
      int bestRank = int.MaxValue;
      var cache = new CacheRequest();
      cache.Add(AutomationElement.NameProperty);
      cache.Add(AutomationElement.BoundingRectangleProperty);
      foreach (string cls in new[] { "Shell_TrayWnd", "Shell_SecondaryTrayWnd" }) {
        for (IntPtr bar = FindWindowEx(IntPtr.Zero, IntPtr.Zero, cls, null); bar != IntPtr.Zero; bar = FindWindowEx(IntPtr.Zero, bar, cls, null)) {
          AutomationElementCollection buttons;
          using (cache.Activate()) {
            buttons = AutomationElement.FromHandle(bar).FindAll(TreeScope.Descendants,
              new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Button));
          }
          foreach (AutomationElement b in buttons) {
            string label = b.Cached.Name ?? "";
            var r = b.Cached.BoundingRectangle;
            if (label.Length == 0 || r.IsEmpty || r.Width < 1 || r.Height < 1) continue;
            string padded = " " + label.ToLowerInvariant() + " ";
            for (int i = 0; i < names.Length; i++) {
              string n = (names[i] ?? "").Trim().ToLowerInvariant();
              if (n.Length == 0) continue;
              int rank = padded == " " + n + " " ? 0 : padded.StartsWith(" " + n + " ") ? 1 : padded.Contains(" " + n + " ") ? 2 : -1;
              if (rank < 0) continue;
              rank += i * 3;
              if (rank < bestRank || (rank == bestRank && label.Length < best.name.Length)) {
                bestRank = rank;
                best = new JelleButton {
                  name = label, w = (int)Math.Round(r.Width), h = (int)Math.Round(r.Height),
                  x = (int)Math.Round(r.X + r.Width / 2), y = (int)Math.Round(r.Y + r.Height / 2),
                };
              }
              break;
            }
          }
        }
      }
      return best;
    }, timeoutMs);
  }

  static JelleField FieldNow() {
    var el = watched;
    if (el == null) return null;
    var f = new JelleField();
    var value = Pattern<ValuePattern>(el, ValuePattern.Pattern);
    if (value != null) {
      string v = value.Current.Value;
      f.value = v != null && v.Length > 2000 ? v.Substring(v.Length - 2000) : v; // (the end of it is what was just typed)
    }
    f.focused = el.Current.HasKeyboardFocus;
    return f;
  }

  /**
   * How the watched text field (Watch) is, first giving it the keyboard if
   * `give`: the keys typed next (by Windows-MCP) then go into it, as if it
   * had been clicked. Null if there's none, or no answer in time.
   */
  public static JelleField Focus(bool give, int timeoutMs) {
    return Run(() => {
      var el = watched;
      if (el == null) return null;
      if (give) {
        try { el.SetFocus(); } catch (Exception) { }
        for (int i = 0; i < 6 && !el.Current.HasKeyboardFocus; i++) Thread.Sleep(30);
      }
      return FieldNow();
    }, timeoutMs);
  }

  /**
   * Scrolls what's at (x, y) by so many turns of a mouse wheel (dy down,
   * dx right, `notch` pixels a turn), without the mouse: the nearest
   * control round the point that scrolls that way. Null if nothing there
   * does. (It works out how far that is of the whole and scrolls there in
   * one go: asked for one small step after another, apps don't all add them up.)
   */
  public static JelleScrolled Scroll(int x, int y, uint ignorePid, int dx, int dy, int notch, int timeoutMs) {
    return Run(() => {
      var path = PathAt(x, y, ignorePid);
      if (path == null) return null;
      bool vertical = dy != 0;
      int turns = Math.Abs(vertical ? dy : dx);
      bool forward = (vertical ? dy : dx) > 0;
      for (int i = path.Count - 1; i >= 0; i--) {
        var done = ScrollBy(path[i].El, vertical, forward, turns, notch);
        if (done != null) return done;
      }
      // Chromium (Chrome, Edge, Discord and other apps built on it) lists a
      // page's controls straight under its window, without the boxes they're
      // in, so what scrolls (the page itself, a list on it) isn't on the path.
      // The tree walker's raw view does go through those boxes.
      var walked = WalkTo(path[0].El, new Point(x, y), 900);
      for (int i = walked.Count - 1; i >= 0; i--) {
        var done = ScrollBy(walked[i], vertical, forward, turns, notch);
        if (done != null) return done;
      }
      return null;
    }, timeoutMs);
  }

  /** Scrolls `el` by so many turns of a mouse wheel (see Scroll), if it scrolls that way: what it is, or null. */
  static JelleScrolled ScrollBy(AutomationElement el, bool vertical, bool forward, int turns, int notch) {
    var scroll = Pattern<ScrollPattern>(el, ScrollPattern.Pattern);
    if (scroll == null) return null;
    if (vertical ? !scroll.Current.VerticallyScrollable : !scroll.Current.HorizontallyScrollable) return null;
    double from = vertical ? scroll.Current.VerticalScrollPercent : scroll.Current.HorizontalScrollPercent;
    double view = vertical ? scroll.Current.VerticalViewSize : scroll.Current.HorizontalViewSize; // % of it that shows
    var box = el.Current.BoundingRectangle;
    double shown = vertical ? box.Height : box.Width;
    if (from < 0 || view <= 0 || view >= 100 || shown <= 0) return null;
    double range = shown * (100 - view) / view; // pixels from one end to the other
    double to = Math.Max(0, Math.Min(100, from + (forward ? 100.0 : -100.0) * turns * Math.Max(notch, 1) / range));
    if (vertical) scroll.SetScrollPercent(ScrollPattern.NoScroll, to); else scroll.SetScrollPercent(to, ScrollPattern.NoScroll);
    var done = new JelleScrolled { moved = Math.Abs(to - from) > 0.001 };
    try { done.kind = el.Current.LocalizedControlType; done.name = Short(el.Current.Name); } catch (Exception) { }
    return done;
  }

  /**
   * The controls at `pt` inside `root`, outermost first (not `root` itself),
   * found the slow way: through the tree walker's raw view (the boxes
   * controls are in aren't controls themselves there), a child at a time,
   * into the smallest one under the point each time (one in sight before one
   * scrolled out of it). For where PathAt's way misses those boxes (see
   * Scroll). It stops looking after `ms`.
   */
  static List<AutomationElement> WalkTo(AutomationElement root, Point pt, int ms) {
    var clock = System.Diagnostics.Stopwatch.StartNew();
    var walker = TreeWalker.RawViewWalker;
    var cache = new CacheRequest();
    cache.Add(AutomationElement.BoundingRectangleProperty);
    cache.Add(AutomationElement.IsOffscreenProperty);
    var found = new List<AutomationElement>();
    var el = root;
    for (int depth = 0; depth < 30 && clock.ElapsedMilliseconds < ms; depth++) {
      Step best = null;
      var kid = walker.GetFirstChild(el, cache);
      for (int n = 0; kid != null && n < 400 && clock.ElapsedMilliseconds < ms; n++) {
        var r = (Rect)kid.GetCachedPropertyValue(AutomationElement.BoundingRectangleProperty);
        if (!r.IsEmpty && r.Contains(pt)) {
          bool off = Offscreen(kid);
          if (best == null || Better(off, r, best)) best = new Step { El = kid, Box = r, Off = off };
        }
        kid = walker.GetNextSibling(kid, cache);
      }
      if (best == null) break;
      found.Add(best.El);
      el = best.El;
    }
    return found;
  }
}
'@
  $script:automation = $true
} catch {
  [Console]::Error.WriteLine("UI Automation isn't available: $($_.Exception.Message)")
}

# ---- what's playing: Windows' media controls (WinRT), set up when first asked

$script:mediaManager = $null
$script:asTask = $null

# Waits for a WinRT IAsyncOperation<type> and returns its result.
function Wait-Media($operation, [Type]$type, [int]$ms = 2000) {
  $task = $script:asTask.MakeGenericMethod($type).Invoke($null, @($operation))
  if (-not $task.Wait($ms)) { throw "Windows' media controls didn't answer" }
  return $task.Result
}

function Get-MediaManager {
  if ($null -eq $script:mediaManager) {
    Add-Type -AssemblyName System.Runtime.WindowsRuntime
    $script:asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() |
      Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' } |
      Select-Object -First 1
    $null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
    $script:mediaManager = Wait-Media ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
  }
  return $script:mediaManager
}

function Get-Media {
  $manager = Get-MediaManager
  $current = $manager.GetCurrentSession()
  $list = @()
  foreach ($session in $manager.GetSessions()) {
    $playback = $session.GetPlaybackInfo()
    $timeline = $session.GetTimelineProperties()
    $props = $null
    try {
      $props = Wait-Media ($session.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties]) 1500
    } catch { }
    $title = ''; $artist = ''; $album = ''
    if ($null -ne $props) { $title = [string]$props.Title; $artist = [string]$props.Artist; $album = [string]$props.AlbumTitle }
    $list += @{
      app = [string]$session.SourceAppUserModelId
      title = $title
      artist = $artist
      album = $album
      status = ([string]$playback.PlaybackStatus).ToLower()
      position = $timeline.Position.TotalSeconds
      duration = ($timeline.EndTime - $timeline.StartTime).TotalSeconds
      updated = $timeline.LastUpdatedTime.ToUnixTimeMilliseconds()
      current = ($null -ne $current -and $current.SourceAppUserModelId -eq $session.SourceAppUserModelId)
    }
  }
  return ,$list
}

function Set-Media([string]$app, [string]$action) {
  $manager = Get-MediaManager
  $session = $manager.GetSessions() | Where-Object { $_.SourceAppUserModelId -eq $app } | Select-Object -First 1
  if ($null -eq $session) { return $false }
  $operation = switch ($action) {
    'play' { $session.TryPlayAsync() }
    'pause' { $session.TryPauseAsync() }
    'toggle' { $session.TryTogglePlayPauseAsync() }
    'stop' { $session.TryStopAsync() }
    'next' { $session.TrySkipNextAsync() }
    'previous' { $session.TrySkipPreviousAsync() }
    default { throw "unknown media action: $action" }
  }
  return [bool](Wait-Media $operation ([bool]))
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
      'covers' {
        $out = @{ id = $id; rects = @([JelleDesktop]::Covers([uint32]$req.ignorePid, [int]$req.max)) }
      }
      'windows' {
        if ($null -ne $req.watch) { [JelleDesktop]::Watch([bool]$req.watch, [uint32]$req.ignorePid, [int]$req.max) }
        $at = [JelleDesktop]::Clock()
        $out = @{ id = $id; at = $at; windows = [JelleDesktop]::Windows([uint32]$req.ignorePid, [int]$req.max) }
      }
      'icons' {
        $out = @{ id = $id; icons = @([JelleDesktop]::AllIcons()) }
      }
      'embed' {
        $problem = [JelleDesktop]::Embed([IntPtr][long]$req.hwnd, [int]$req.x, [int]$req.y, [int]$req.w, [int]$req.h, [string]$req.layer)
        if ($problem) { throw $problem }
        $out = @{ id = $id; embedded = $true }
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
      'press' {
        $pressed = $null
        if ($script:automation) { $pressed = [JelleAutomation]::Press([int]$req.x, [int]$req.y, [uint32]$req.ignorePid, [string]$req.how, 1500) }
        $out = @{ id = $id; pressed = $pressed }
      }
      'focus' {
        $field = $null
        if ($script:automation) { $field = [JelleAutomation]::Focus(($req.give -ne $false), 800) }
        $out = @{ id = $id; field = $field }
      }
      'scroll' {
        $scrolled = $null
        if ($script:automation) { $scrolled = [JelleAutomation]::Scroll([int]$req.x, [int]$req.y, [uint32]$req.ignorePid, [int]$req.dx, [int]$req.dy, [int]$req.notch, 1500) }
        $out = @{ id = $id; scrolled = $scrolled }
      }
      'finger' {
        $problem = "this Windows can't do touches"
        if ($script:finger) { $problem = [JelleFinger]::Do([string]$req.how, [int]$req.x, [int]$req.y, [int]$req.x2, [int]$req.y2) }
        $out = @{ id = $id; finger = @{ error = $problem } }
      }
      'taskbutton' {
        $button = $null
        if ($script:automation) { $button = [JelleAutomation]::TaskbarButton([string[]]@($req.names), 1500) }
        $out = @{ id = $id; button = $button }
      }
      'screen' {
        $png = [JelleDesktop]::Screen([int]$req.x, [int]$req.y, [int]$req.w, [int]$req.h)
        if ($null -eq $png) { throw "couldn't get a picture of the screen" }
        $out = @{ id = $id; png = $png }
      }
      'media' {
        $out = @{ id = $id; media = (Get-Media) }
      }
      'mediaControl' {
        $out = @{ id = $id; done = (Set-Media ([string]$req.app) ([string]$req.action)) }
      }
      default { $out = @{ id = $id; error = "unknown op: $($req.op)" } }
    }
  } catch {
    $out = @{ id = $id; error = $_.Exception.Message }
  }
  [Console]::Out.WriteLine(($out | ConvertTo-Json -Compress -Depth 4))
  [Console]::Out.Flush()
}
