import Picker from "./views/picker/picker";
import { mount } from "./boot";

// 快速粘贴窗入口：**不带 Markdown 引擎、不带 motion/sonner** —— 这是热路径，
// 冷建窗预算 190–210ms（验牌实测）。
mount("picker", <Picker />);