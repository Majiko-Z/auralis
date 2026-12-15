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
    description: "当前状态、最近播放和常用入口。",
    items: [],
    icon: "overview",
  },
  {
    id: "soundboard",
    title: "音效播放",
    shortTitle: "音效播放",
    milestone: "M1",
    description: "像 Soundpad 一样点按播放音效/音乐，并选择输出设备；全局快捷键可后台触发。",
    items: ["16 个播放槽位", "选择输出设备", "自定义全局快捷键"],
    icon: "soundboard",
  },
  {
    id: "library",
    title: "音乐库",
    shortTitle: "音乐库",
    milestone: "M2",
    description: "管理音频文件、分区和标签；选中后可预览，再分配到 Soundpad 的 16 个槽位。",
    items: ["导入与预览", "分区、标签、搜索", "批量整理与缺失文件"],
    icon: "library",
  },
  {
    id: "device-usage",
    title: "设备占用",
    shortTitle: "设备占用",
    milestone: "M3",
    description: "查看哪些应用正在使用扬声器或麦克风，排查占用和静音。",
    items: ["Core Audio 会话枚举", "按应用 / 按设备查看", "未知应用与受限状态"],
    icon: "device",
    capabilityId: "device-usage",
  },
  {
    id: "capture",
    title: "应用音频转发",
    shortTitle: "应用转发",
    milestone: "M3",
    description: "把应用 A 的声音通过虚拟麦克风送进应用 B；保存后自动恢复。",
    items: ["选择源应用 A", "路由到 CABLE Input", "保存配置并自动恢复"],
    icon: "capture",
    capabilityId: "per-application-capture",
  },
];

export function pageMeta(id: PageId): MilestonePage | undefined {
  return NAV_ITEMS.find((item) => item.id === id);
}
