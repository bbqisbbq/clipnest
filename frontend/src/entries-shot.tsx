import Shot from "./views/shot/shot";
import { mount } from "./boot";

// 截图遮罩入口：最小 bundle（只要 canvas 裁切 + 一次绑定调用）。
mount("shot", <Shot />);