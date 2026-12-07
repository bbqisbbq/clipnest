package clip

import (
	"crypto/sha256"
	"encoding/hex"
	"strings"
)

// 手机上的剪贴板住在宿主里（Android 的 ClipboardManager），而业务层不许 import 宿主 ——
// 所以中间放这一层桥：宿主启动时 SetClipboardBridge 注入一次，中立桩文件
// （platform_other.go）里的 captureClipboard / Write* 就转发给它。
//
// Windows 有自己的原生实现（clipboard_windows.go），完全不经过这里；
// 这层只服务"平台能力在宿主手里"的地方（现在是 Android，将来 macOS/Linux 也能用）。
//
// 为什么值得单独一层：构造 Captured 的口径（哈希、Preview、Kind）必须是同一份，
// 否则同一句话在手机和桌面会算出两个哈希，同步时变成两条重复条目。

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

// SetClipboardBridge 由宿主在启动时注入一次（现在只有 main_android.go 调它）。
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
