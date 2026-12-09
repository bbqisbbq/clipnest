package clip

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"image"
	"image/png"
	"strings"
)

// 采集结果的构造：把"一段文本 / 一张图 / 一组文件路径"折成 Captured。
//
// 这些是**纯函数**（除了 foregroundAppName 这个平台桩），所以必须留在中立文件里：
// Windows 走 Win32 读剪贴板、宿主侧平台走 ClipboardBridge，两边构造出来的 Captured
// 形状必须是同一份，否则同一句话在两台机器上会算出两个哈希、同步时变成两条。
//
// 哈希口径（textHash / htmlHash / rtfHash / filesHash）在 capture_text.go。

func buildTextCapture(text string) *Captured {
	kind := KindText
	trimmed := strings.TrimSpace(text)
	if isSingleURL(trimmed) {
		kind = KindLink
	}
	return &Captured{
		Kind:      kind,
		Text:      text,
		Preview:   makePreview(trimmed, 240),
		Hash:      textHash(text),
		Size:      len(text),
		SourceApp: foregroundAppName(),
	}
}

func buildHTMLCapture(plain, htmlFragment string) *Captured {
	return &Captured{
		Kind:      KindRichText,
		Text:      plain,
		HTML:      htmlFragment,
		Preview:   makePreview(strings.TrimSpace(plain), 240),
		Hash:      htmlHash(plain, htmlFragment),
		Size:      len(plain) + len(htmlFragment),
		SourceApp: foregroundAppName(),
	}
}

func buildRTFCapture(plain, rtf string) *Captured {
	return &Captured{
		Kind:      KindRichText,
		Text:      plain,
		RTF:       rtf,
		Preview:   makePreview(strings.TrimSpace(plain), 240),
		Hash:      rtfHash(plain, rtf),
		Size:      len(plain) + len(rtf),
		SourceApp: foregroundAppName(),
	}
}

func buildImageCapture(img image.Image) (*Captured, error) {
	var buf bytes.Buffer
	if err := png.Encode(&buf, img); err != nil {
		return nil, err
	}
	return buildPNGCapture(buf.Bytes())
}

// buildPNGCapture 收"已经编码好的图片字节"，尺寸从字节里解出来。
//
// 宿主侧平台拿到的就是 PNG/JPEG 字节（剪贴板 API 直接给），没有 image.Image 这一步，
// 所以两个入口最后必须汇到这里 —— 采集哈希算的是**编码后的字节**，口径只有一份。
func buildPNGCapture(data []byte) (*Captured, error) {
	img, _, err := image.Decode(bytes.NewReader(data))
	if err != nil {
		return nil, err
	}
	b := img.Bounds()
	sum := sha256.Sum256(data)
	return &Captured{
		Kind:      KindImage,
		PNG:       data,
		Width:     b.Dx(),
		Height:    b.Dy(),
		Preview:   fmt.Sprintf("%d × %d 图像", b.Dx(), b.Dy()),
		Hash:      hex.EncodeToString(sum[:16]),
		Size:      len(data),
		SourceApp: foregroundAppName(),
	}, nil
}

func buildFilesCapture(files []FileRef) *Captured {
	// 单张图片文件：把图本体存进条目（一行 `D:\…\DSC01.jpg` 对用户没意义）。
	// 其余情况（多文件、文件夹、解码不了的格式、超大文件）仍按引用记，见 FILE-STRATEGY。
	if img := imageFileCapture(files); img != nil {
		return img
	}
	names := make([]string, 0, len(files))
	paths := make([]string, 0, len(files))
	var total int64
	for _, f := range files {
		names = append(names, f.Name)
		paths = append(paths, f.Path)
		total += f.Size
	}
	preview := strings.Join(names, ", ")
	return &Captured{
		Kind:      KindFiles,
		Text:      strings.Join(paths, "\r\n"),
		Files:     files,
		Preview:   makePreview(preview, 240),
		Hash:      filesHash(paths),
		Size:      int(total),
		SourceApp: foregroundAppName(),
	}
}
