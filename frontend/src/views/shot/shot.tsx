import { useCallback, useEffect, useRef, useState } from "react";
import { Events } from "../../lib/runtime";
import { ClipService } from "../../lib/api";
import { cn } from "../../lib/utils";

// 框选截图的遮罩层（Ctrl+Shift+A）。
//
// 后端在按快捷键那一刻就把整屏拍成 PNG，窗口只负责"把冻结画面铺满 + 让人拉一个框"：
//   · 背景用 /shot/current（asset handler 直出 PNG，不走 JSON 传几 MB 的 base64）；
//   · 画面静止，拖框时后面不会有东西在动，截出来的与看到的一致；
//   · 裁切在前端做 —— 只有这里知道 CSS 像素与图片像素的比例
//     （naturalWidth / clientWidth）。后端按 DIP 算会差一圈，缩放屏尤其明显。
//
// 交互：按下拖动 → 松开即截图；Esc 取消；只点一下不拖（<8px）也当取消，
// 免得误触存一张 2×3 的图。

type Rect = { x: number; y: number; w: number; h: number };

const MIN_EDGE = 8;

export default function Shot() {
  const [sel, setSel] = useState<Rect | null>(null);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState("");
  const startRef = useRef<{ x: number; y: number } | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  // 每次唤起换一个 URL，否则 WebView 会拿上一次缓存的那一帧
  const [src, setSrc] = useState(() => `/shot/current?t=${Date.now()}`);

  // 这个窗口随应用一起创建、一直活着：**每次**唤起都要把上一轮状态清干净，
  // 并换一帧背景（后端在 Show 之前已经把新帧拍好了）
  useEffect(() => {
    const off = Events.On("shot:opened", () => {
      startRef.current = null;
      setSel(null);
      setDragging(false);
      setBusy(false);
      setFlash("");
      setSrc(`/shot/current?t=${Date.now()}`);
    });
    return () => off();
  }, []);

  const cancel = useCallback(() => {
    void ClipService.CancelShot();
  }, []);

  // Esc 取消。窗口是 SetWindowPos 抢来的焦点，按键能到页面里。
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        cancel();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [cancel]);

  const onMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0 || busy) return;
    startRef.current = { x: e.clientX, y: e.clientY };
    setSel({ x: e.clientX, y: e.clientY, w: 0, h: 0 });
    setDragging(true);
  };

  const onMouseMove = (e: React.MouseEvent) => {
    const start = startRef.current;
    if (!dragging || !start) return;
    setSel({
      x: Math.min(start.x, e.clientX),
      y: Math.min(start.y, e.clientY),
      w: Math.abs(e.clientX - start.x),
      h: Math.abs(e.clientY - start.y),
    });
  };

  const onMouseUp = useCallback(
    async (e: React.MouseEvent) => {
      if (!dragging) return;
      const start = startRef.current;
      startRef.current = null;
      setDragging(false);
      if (!start) return;
      const rect = {
        x: Math.min(start.x, e.clientX),
        y: Math.min(start.y, e.clientY),
        w: Math.abs(e.clientX - start.x),
        h: Math.abs(e.clientY - start.y),
      };
      setSel(rect);
      if (rect.w < MIN_EDGE || rect.h < MIN_EDGE) {
        cancel();
        return;
      }
      const img = imgRef.current;
      if (!img || !img.complete || img.naturalWidth === 0 || img.clientWidth === 0) {
        // 图还没解码完（或这张帧没拿到）：直接取消，不要拿 0 去做除法
        void ClipService.LogClient(
          `shot crop aborted: img=${img ? `${img.complete}/${img.naturalWidth}/${img.clientWidth}` : "none"}`,
        );
        cancel();
        return;
      }
      // CSS 像素 → 图片像素：用 naturalWidth/clientWidth 量出来，比问系统 DPI 更准
      const scaleX = img.naturalWidth / img.clientWidth;
      const scaleY = img.naturalHeight / img.clientHeight;
      const sx = Math.round(rect.x * scaleX);
      const sy = Math.round(rect.y * scaleY);
      const sw = Math.max(1, Math.round(rect.w * scaleX));
      const sh = Math.max(1, Math.round(rect.h * scaleY));

      const canvas = document.createElement("canvas");
      canvas.width = sw;
      canvas.height = sh;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        cancel();
        return;
      }
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
      const dataURL = canvas.toDataURL("image/png");
      // 换算比例最容易错（尤其缩放屏），四个数都记进日志
      void ClipService.LogClient(
        `shot crop: rect=${Math.round(rect.x)},${Math.round(rect.y)} ${Math.round(rect.w)}x${Math.round(rect.h)}` +
          ` natural=${img.naturalWidth}x${img.naturalHeight} client=${img.clientWidth}x${img.clientHeight}` +
          ` dpr=${window.devicePixelRatio} crop=${sw}x${sh} src=${img.src.split("?")[0]}`,
      );

      setBusy(true);
      setFlash("正在保存…");
      try {
        await ClipService.SaveShot(dataURL);
        // 后端已经把窗口藏起来了，这里不用再关
      } catch (err) {
        setBusy(false);
        setFlash(`保存失败：${String(err)}`);
      }
    },
    [busy, cancel, dragging],
  );

  const label = sel && sel.w >= MIN_EDGE && sel.h >= MIN_EDGE ? `${Math.round(sel.w)} × ${Math.round(sel.h)}` : "";
  const selecting = dragging || (sel && sel.w > 0);

  return (
    <div
      className="relative size-full cursor-crosshair select-none overflow-hidden bg-black"
      onMouseDown={onMouseDown}
      onMouseMove={onMouseMove}
      onMouseUp={(e) => void onMouseUp(e)}
      onContextMenu={(e) => {
        e.preventDefault();
        cancel();
      }}
      data-testid="shot"
    >
      {/* 冻结的那一帧就是背景：整屏铺满，看到的即截到的 */}
      <img ref={imgRef} src={src} alt="" draggable={false} className="pointer-events-none absolute inset-0 size-full" />

      {/* 未开始拖拽时压一层半透明黑，提示"这里可以框选"；开始选就撤掉（选框外由 box-shadow 压暗） */}
      <div
        className={cn(
          "pointer-events-none absolute inset-0 bg-black/38 transition-opacity",
          selecting && "opacity-0",
        )}
      />

      {sel && sel.w > 0 && sel.h > 0 ? (
        <div
          className="pointer-events-none absolute border border-accent shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]"
          style={{ left: sel.x, top: sel.y, width: sel.w, height: sel.h }}
        >
          {label ? (
            <span
              className={cn(
                "absolute left-0 rounded-xs bg-accent px-1.5 py-0.5 font-mono text-[11px] text-on-accent",
                sel.y < 26 ? "top-full mt-1" : "-top-6",
              )}
            >
              {label}
            </span>
          ) : null}
        </div>
      ) : null}

      {!dragging && !sel ? (
        <div className="pointer-events-none absolute inset-x-0 top-10 flex justify-center">
          <span className="rounded-full bg-black/65 px-3 py-1.5 text-[12px] text-white/90 backdrop-blur-sm">
            拖动鼠标框选要截的区域 · <kbd className="font-mono">Esc</kbd> 取消
          </span>
        </div>
      ) : null}

      {flash ? (
        <div className="pointer-events-none absolute inset-x-0 bottom-12 flex justify-center">
          <span className="rounded-full bg-black/75 px-3 py-1.5 text-[12px] text-white/90">{flash}</span>
        </div>
      ) : null}
    </div>
  );
}
