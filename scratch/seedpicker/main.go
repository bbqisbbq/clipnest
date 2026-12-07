// seedpicker：给快速粘贴窗的 e2e 造一份可复现的数据（文本 + 图片，含大图）。
//
//	go run ./scratch/seedpicker <数据目录>
//
// 造出来的东西按插入顺序越来越新：
//
//	TEXT-1 → IMG-SMALL（64×48 纯色）→ TEXT-2 → IMG-BIG（1600×900 噪声，>512KB 落盘）→ TEXT-3
//
// 于是"最新在最上面"这条排序可以靠截图直接读出来；两张图的尺寸差也正好能看出
// 缩略图是不是真的在缩（大图不缩的话 base64 会有几 MB，弹窗会卡）。
package main

import (
	"fmt"
	"image"
	"image/color"
	"image/png"
	"math/rand"
	"os"
	"path/filepath"

	"github.com/bbqisbbq/clipnest/internal/clip"
)

func main() {
	if len(os.Args) < 2 {
		fmt.Fprintln(os.Stderr, "用法: go run ./scratch/seedpicker <数据目录>")
		os.Exit(2)
	}
	dir := os.Args[1]
	st, err := clip.Open(dir)
	if err != nil {
		panic(err)
	}
	defer st.Close()

	save := func(c clip.Captured) {
		e, created, err := st.SaveCapture(c)
		if err != nil {
			panic(err)
		}
		if !created {
			fmt.Printf("（已存在，跳过）%s\n", e.Content)
			return
		}
		fmt.Printf("saved %-9s %s\n", e.Kind, e.Preview())
	}

	text := func(s string) {
		save(clip.Captured{Kind: clip.KindText, Text: s, Hash: "seed-" + s})
	}

	img := func(name string, w, h int, fill func(x, y int) color.Color) {
		buf := filepath.Join(os.TempDir(), "seedpicker-"+name+".png")
		f, err := os.Create(buf)
		if err != nil {
			panic(err)
		}
		im := image.NewRGBA(image.Rect(0, 0, w, h))
		for y := 0; y < h; y++ {
			for x := 0; x < w; x++ {
				im.Set(x, y, fill(x, y))
			}
		}
		if err := png.Encode(f, im); err != nil {
			panic(err)
		}
		_ = f.Close()
		data, err := os.ReadFile(buf)
		if err != nil {
			panic(err)
		}
		_ = os.Remove(buf)
		fmt.Printf("  %s: %d×%d, %d 字节\n", name, w, h, len(data))
		save(clip.Captured{Kind: clip.KindImage, PNG: data, Width: w, Height: h, Hash: "seed-" + name})
	}

	text("TEXT-1 最早的一条")
	img("IMG-SMALL", 64, 48, func(x, y int) color.Color { return color.RGBA{0x2f, 0x8f, 0x6a, 0xff} })
	text("TEXT-2 中间的一条")
	rnd := rand.New(rand.NewSource(7))
	img("IMG-BIG", 1600, 900, func(x, y int) color.Color {
		return color.RGBA{uint8(rnd.Intn(256)), uint8(x % 256), uint8(y % 256), 0xff}
	})
	text("TEXT-3 最新的一条")
}
