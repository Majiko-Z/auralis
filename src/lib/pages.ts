import { t } from "./i18n";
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
    title: t("概览"),
    shortTitle: t("概览"),
    milestone: "M0",
    description: t("当前状态、最近播放和常用入口。"),
    items: [],
    icon: "overview",
  },
  {
    id: "soundboard",
    title: t("音效播放"),
    shortTitle: t("音效播放"),
    milestone: "M1",
    description: t("像 Soundpad 一样点按播放音效/音乐，并选择输出设备；全局快捷键可后台触发。"),
    items: [t("16 个播放槽位"), t("选择输出设备"), t("自定义全局快捷键")],
    icon: "soundboard",
  },
  {
    id: "library",
    title: t("音乐库"),
    shortTitle: t("音乐库"),
    milestone: "M2",
    description: t("管理音频文件、分区和标签；选中后可预览，再分配到 Soundpad 的 16 个槽位。"),
    items: [t("导入与预览"), t("分区、标签、搜索"), t("批量整理与缺失文件")],
    icon: "library",
  },
  {
    id: "device-usage",
    title: t("设备占用"),
    shortTitle: t("设备占用"),
    milestone: "M3",
    description: t("查看哪些应用正在使用扬声器或麦克风，排查占用和静音。"),
    items: [t("Core Audio 会话枚举"), t("按应用 / 按设备查看"), t("未知应用与受限状态")],
    icon: "device",
    capabilityId: "device-usage",
  },
  {
    id: "capture",
    title: t("应用音频转发"),
    shortTitle: t("应用转发"),
    milestone: "M3",
    description: t("把应用 A 的声音通过虚拟麦克风送进应用 B；保存后自动恢复。"),
    items: [t("选择源应用 A"), t("路由到 CABLE Input"), t("保存配置并自动恢复")],
    icon: "capture",
    capabilityId: "per-application-capture",
  },
];

export function pageMeta(id: PageId): MilestonePage | undefined {
  return NAV_ITEMS.find((item) => item.id === id);
}
