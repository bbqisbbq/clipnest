import Capture from "./views/capture/capture";
import { mount } from "./boot";

// 「记一笔」入口：需要 Vditor（写入用），但不需要主窗那套视图。
mount("capture", <Capture />);