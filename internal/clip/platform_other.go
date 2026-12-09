//go:build !windows

package clip

// This file keeps the package buildable (and testable) on non-Windows hosts.
// ClipNest itself targets Windows: the clipboard listener, DIB conversion and
// tray integration are all Win32 only.

type Watcher struct{ changes chan struct{} }

func StartWatcher() (*Watcher, error) { return nil, ErrNotSupported }
func (w *Watcher) Changes() <-chan struct{} {
	if w == nil {
		return nil
	}
	return w.changes
}
func (w *Watcher) Stop() {}

// 剪贴板：这条路给"平台能力在宿主手里"的构建。宿主启动时注入 ClipboardBridge，
// 没有注入就退回 ErrNotSupported —— 桌面上的 linux/darwin 现在就是这种情况。
// 实现口径见 clipboard_bridge.go（手机壳已移除，这条现在是纯接口 + 桩）。
func captureClipboard() (*Captured, error) {
	if b := clipboardBridge; b != nil {
		return captureFromBridge(b)
	}
	return nil, ErrNotSupported
}

func WriteTextToClipboard(s string) error {
	if b := clipboardBridge; b != nil {
		b.WriteText(s)
		return nil
	}
	return ErrNotSupported
}

func WriteImageToClipboard(data []byte) error {
	if b := clipboardBridge; b != nil {
		return b.WriteImage(data)
	}
	return ErrNotSupported
}

// 宿主侧平台拿不到"HTML/RTF 两份表示"：降级成纯文本，至少内容还在。
func WriteHTMLToClipboard(_ string, plain string) error { return WriteTextToClipboard(plain) }
func WriteRTFToClipboard(_ string, plain string) error  { return WriteTextToClipboard(plain) }

func WriteFilesToClipboard([]string) error              { return ErrNotSupported }
func WriteRawToClipboard(uint32, string, []byte) error  { return ErrNotSupported }
func WriteRichToClipboard(_ string, _ string, plain string) error {
	return WriteTextToClipboard(plain)
}
func foregroundAppName() string { return "" }
func setAutoStart(bool, string) error                   { return ErrNotSupported }
func autoStartEnabled() bool                            { return false }
func autoStartCommandValue() string                     { return "" }
func autoStartCommand(string) string                    { return "" }
func launchProgram(string) error                        { return ErrNotSupported }
func runCommand(string) (string, error)                 { return "", ErrNotSupported }
func ProcessImageName(uintptr) string                   { return "" }
func sendLeftArrows(int)                                {}
func shellOpen(string) error                            { return ErrNotSupported }
func OpenExternal(string) error                         { return ErrNotSupported }
func revealInExplorer(string) error                     { return ErrNotSupported }

// entryEchoHash is Win32-only (it mirrors the clipboard capture hashes).
func entryEchoHash(Entry) string { return "" }

// Picker plumbing is Win32 only.
func ForegroundWindowHandle() uintptr           { return 0 }
func CaretAnchor() (int, int)                   { return 0, 0 }
func ClampToWorkArea(x, y, w, h int) (int, int) { return x, y }

func ActivateWindow(uintptr)  {}
func SendPaste() error        { return ErrNotSupported }
func PasteInto(uintptr) error { return ErrNotSupported }

// 截图（GDI 抓屏 + 遮罩窗摆放）只有 Windows 有实现。
func CaptureCursorMonitor() (*ShotFrame, error)      { return nil, ErrNotSupported }
func PlaceOverlayWindow(uintptr, int, int, int, int) {}
func HideOverlayWindow(uintptr)                      {}
func FocusOverlayWindow(uintptr)                     {}
