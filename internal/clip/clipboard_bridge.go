package clip

import (
	"crypto/sha256"
	"encoding/hex"
	"strings"
)

// 有些平台的剪贴板能力住在**宿主**里（当初是 Android 的 ClipboardManager），
// 而业务层不许 import 宿主 —— 所以中间放这一层桥：宿主启动时 SetClipboardBridge
// 注入一次，中立桩文件（platform_other.go）里的 captureClipboard / Write* 就转发给它。
//
// 手机壳已于 2026-12-09 移除，所以**目前没有生产调用方**；这层留着是因为它同时是
// "非 Windows 平台怎么接剪贴板"的唯一接口（linux/darwin 的可编译桩就走这条路，
// 将来 macOS/Linux 的实现也照这个形状接）。Windows 有原生实现
// （clipboard_windows.go），完全不经过这里。
//
// 为什么值得单独一层：构造 Captured 的口径（哈希、Preview、Kind）必须是同一份，
// 否则同一句话在两种壳里会算出两个哈希，同步时变成两条重复条目。

// ClipboardBridge 是宿主提供的剪贴板能力。四个方法都是"尽力而为"：没有内容就返回空。
type ClipboardBridge interface {
	// ReadText 返回当前剪贴板的纯文本（没有就空串）。
	ReadText() string
	// ReadImage 返回当前剪贴板的图片字节（PNG/JPEG 都行，没有就 nil）。
	ReadImage() []byte
	// WriteText 把文本放进剪贴板。
	WriteText(text string)
	// WriteImage 把图片字节放进剪贴板。
	WriteImage(data []byte) error
}

var clipboardBridge ClipboardBridge

// SetClipboardBridge 由宿主在启动时注入一次（手机壳已移除，目前没有生产调用方；
// 将来接 macOS/Linux 宿主能力时在这里注入）。
func SetClipboardBridge(b ClipboardBridge) { clipboardBridge = b }

// captureFromBridge 把宿主给的内容折成 Captured。判定顺序与 Windows 一致：先图后文。
func captureFromBridge(b ClipboardBridge) (*Captured, error) {
	if data := b.ReadImage(); len(data) > 0 {
		if c, err := buildPNGCapture(data); err == nil && c != nil {
			return c, nil
		}
		// 解不开的图片格式（宿主给了 webp 之类）：照样存下来，只是没有尺寸。
		// 宁可存一条"图像"，也别因为解不出尺寸把用户刚复制的东西丢了。
		sum := sha256.Sum256(data)
		return &Captured{
			Kind:      KindImage,
			PNG:       data,
			Preview:   "图像",
			Hash:      hex.EncodeToString(sum[:16]),
			Size:      len(data),
			SourceApp: foregroundAppName(),
		}, nil
	}
	text := b.ReadText()
	if strings.TrimSpace(text) == "" {
		return nil, nil
	}
	return buildTextCapture(text), nil
}
