import type { IconName } from "../components/Icon";
import type { PageId } from "../types";

export interface MilestonePage {
  id: PageId;
  title: string;
  shortTitle: string;
  milestone: string;
  description: string;
  items: string[];
  icon: IconName;
  capabilityId?: string;
}

export const NAV_ITEMS: MilestonePage[] = [
  {
    id: "overview",
    title: "概览",
    shortTitle: "概览",
    milestone: "M0",
    description: "工程基座、双主题、版本与安装卸载能力。",
    items: [],
    icon: "overview",
  },
  {
    id: "soundboard",
    title: "音效板",
    shortTitle: "音效板",
    milestone: "M1",
    description: "导入本地音频，点击或按键触发；素材只被路径引用。",
    items: ["16 槽位与本地导入", "多音效并发播放", "主音量与页面快捷键"],
    icon: "soundboard",
  },
  {
    id: "library",
    title: "媒体库",
    shortTitle: "媒体库",
    milestone: "M2",
    description: "分区、标签、搜索与批量整理将在这里形成完整媒体工作流。",
    items: ["层级分区与标签", "波形与元数据", "去重、缺失文件与批量操作"],
    icon: "library",
  },
  {
    id: "routing",
    title: "路由台",
    shortTitle: "路由台",
    milestone: "M3",
    description: "把声音送到扬声器、虚拟音频线与不同应用的路由矩阵。",
    items: ["主输出与虚拟麦克风", "来源发送矩阵", "设备热插拔与漂移补偿"],
    icon: "routing",
  },
  {
    id: "device-usage",
    title: "设备占用",
    shortTitle: "设备占用",
    milestone: "M3",
    description: "查看哪些应用正在占用哪个扬声器或麦克风。",
    items: ["Core Audio 会话枚举", "按应用 / 按设备查看", "未知应用与受限状态"],
    icon: "device",
    capabilityId: "device-usage",
  },
  {
    id: "capture",
    title: "应用采集",
    shortTitle: "应用采集",
    milestone: "M3",
    description: "在 Windows 11 上按进程树捕获其他应用的声音。",
    items: ["应用会话枚举", "进程树采集", "应用重启后重新绑定"],
    icon: "capture",
    capabilityId: "per-application-capture",
  },
];

export function pageMeta(id: PageId): MilestonePage | undefined {
  return NAV_ITEMS.find((item) => item.id === id);
}
