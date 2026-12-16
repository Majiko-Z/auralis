from pathlib import Path

from docx import Document
from docx.enum.section import WD_SECTION
from docx.enum.table import WD_ALIGN_VERTICAL, WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_BREAK
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor

ROOT = Path(r"F:\zhangyaohui\项目\auralis")
ASSETS = ROOT / "docs" / "guide" / "assets"
OUT = ROOT / "docs" / "manual" / "Auralis-使用手册.docx"

BLACK = RGBColor(0x11, 0x11, 0x11)
DARK = RGBColor(0x22, 0x22, 0x22)
GRAY = RGBColor(0x66, 0x66, 0x66)
MID = RGBColor(0x44, 0x44, 0x44)
FONT = "Microsoft YaHei"
MONO = "Consolas"


def set_run_font(run, name=FONT, size=None, bold=None, color=None, mono=False):
    run.font.name = MONO if mono else name
    run._element.get_or_add_rPr().rFonts.set(qn("w:eastAsia"), name)
    if size:
        run.font.size = Pt(size)
    if bold is not None:
        run.bold = bold
    if color is not None:
        run.font.color.rgb = color


def shade(cell, fill):
    tc_pr = cell._tc.get_or_add_tcPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:val"), "clear")
    shd.set(qn("w:color"), "auto")
    shd.set(qn("w:fill"), fill)
    tc_pr.append(shd)


def cell_margins(cell, top=90, bottom=90, left=120, right=120):
    tc = cell._tc
    tc_pr = tc.get_or_add_tcPr()
    mar = tc_pr.first_child_found_in("w:tcMar")
    if mar is None:
        mar = OxmlElement("w:tcMar")
        tc_pr.append(mar)
    for edge, value in (("top", top), ("bottom", bottom), ("left", left), ("right", right)):
        node = mar.find(qn(f"w:{edge}"))
        if node is None:
            node = OxmlElement(f"w:{edge}")
            mar.append(node)
        node.set(qn("w:w"), str(value))
        node.set(qn("w:type"), "dxa")


def set_cell_borders(cell, color="D9D9D9", size=4, left=None):
    tc_pr = cell._tc.get_or_add_tcPr()
    borders = tc_pr.first_child_found_in("w:tcBorders")
    if borders is None:
        borders = OxmlElement("w:tcBorders")
        tc_pr.append(borders)
    for edge in ("top", "left", "bottom", "right"):
        node = borders.find(qn(f"w:{edge}"))
        if node is None:
            node = OxmlElement(f"w:{edge}")
            borders.append(node)
        if edge == "left" and left:
            node.set(qn("w:val"), "single")
            node.set(qn("w:sz"), str(left))
            node.set(qn("w:color"), "111111")
        else:
            node.set(qn("w:val"), "single")
            node.set(qn("w:sz"), str(size))
            node.set(qn("w:color"), color)


def set_table_borders(table, color="D9D9D9", size=4):
    tbl_pr = table._tbl.tblPr
    borders = OxmlElement("w:tblBorders")
    for edge in ("top", "left", "bottom", "right", "insideH", "insideV"):
        node = OxmlElement(f"w:{edge}")
        node.set(qn("w:val"), "single")
        node.set(qn("w:sz"), str(size))
        node.set(qn("w:space"), "0")
        node.set(qn("w:color"), color)
        borders.append(node)
    tbl_pr.append(borders)


def keep_with_next(paragraph):
    paragraph.paragraph_format.keep_with_next = True


def add_page_number(paragraph):
    paragraph.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    run = paragraph.add_run()
    set_run_font(run, size=8, color=GRAY, mono=True)
    begin = OxmlElement("w:fldChar")
    begin.set(qn("w:fldCharType"), "begin")
    instr = OxmlElement("w:instrText")
    instr.set(qn("xml:space"), "preserve")
    instr.text = "PAGE"
    end = OxmlElement("w:fldChar")
    end.set(qn("w:fldCharType"), "end")
    run._r.append(begin)
    run._r.append(instr)
    run._r.append(end)


def add_header_footer(section):
    section.different_first_page_header_footer = True
    header = section.header
    p = header.paragraphs[0]
    p.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    run = p.add_run("聆境 AURALIS  /  使用手册  /  v0.49.0")
    set_run_font(run, size=7.5, color=GRAY, mono=True)
    p.paragraph_format.space_after = Pt(0)

    footer = section.footer
    fp = footer.paragraphs[0]
    left = fp.add_run("本地优先 · 无云同步 · Windows 10/11 x64")
    set_run_font(left, size=7.5, color=GRAY)
    fp.add_run("\t")
    add_page_number(fp)
    fp.paragraph_format.tab_stops.add_tab_stop(Cm(17))


def setup(doc):
    section = doc.sections[0]
    section.page_width = Cm(21)
    section.page_height = Cm(29.7)
    section.top_margin = Cm(2.0)
    section.bottom_margin = Cm(1.8)
    section.left_margin = Cm(2.0)
    section.right_margin = Cm(2.0)
    add_header_footer(section)

    normal = doc.styles["Normal"]
    normal.font.name = FONT
    normal._element.rPr.rFonts.set(qn("w:eastAsia"), FONT)
    normal.font.size = Pt(10.5)
    normal.font.color.rgb = DARK
    normal.paragraph_format.line_spacing = 1.45
    normal.paragraph_format.space_after = Pt(6)

    for name, size, before, after in (
        ("Heading 1", 19, 8, 8),
        ("Heading 2", 13.5, 14, 5),
        ("Heading 3", 11, 9, 3),
    ):
        style = doc.styles[name]
        style.font.name = FONT
        style._element.rPr.rFonts.set(qn("w:eastAsia"), FONT)
        style.font.size = Pt(size)
        style.font.bold = True
        style.font.color.rgb = BLACK
        style.paragraph_format.space_before = Pt(before)
        style.paragraph_format.space_after = Pt(after)
        style.paragraph_format.keep_with_next = True


def body(doc, text, size=10.5, color=DARK, bold=False, after=6, align=None):
    p = doc.add_paragraph()
    p.paragraph_format.space_after = Pt(after)
    if align is not None:
        p.alignment = align
    run = p.add_run(text)
    set_run_font(run, size=size, color=color, bold=bold)
    return p


def bullet(doc, text, level=0):
    p = doc.add_paragraph(style="List Bullet")
    p.paragraph_format.left_indent = Cm(0.65 + 0.5 * level)
    p.paragraph_format.first_line_indent = Cm(-0.4)
    p.paragraph_format.space_after = Pt(2)
    run = p.add_run(text)
    set_run_font(run, size=10, color=DARK)
    return p


def numbered(doc, number, text):
    p = doc.add_paragraph()
    p.paragraph_format.left_indent = Cm(0.85)
    p.paragraph_format.first_line_indent = Cm(-0.85)
    p.paragraph_format.space_after = Pt(4)
    run = p.add_run(f"{number:02d}  ")
    set_run_font(run, size=10, color=BLACK, bold=True, mono=True)
    run = p.add_run(text)
    set_run_font(run, size=10, color=DARK)
    return p


def heading(doc, text, level=1):
    return doc.add_heading(text, level=level)


def callout(doc, title, text, fill="F2F2F2", accent=10):
    table = doc.add_table(rows=1, cols=1)
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    table.autofit = False
    cell = table.cell(0, 0)
    cell.width = Cm(17)
    shade(cell, fill)
    set_cell_borders(cell, color=fill, left=accent)
    cell_margins(cell, top=110, bottom=110, left=180, right=160)
    p = cell.paragraphs[0]
    p.paragraph_format.space_after = Pt(3)
    run = p.add_run(title)
    set_run_font(run, size=9.5, bold=True, color=BLACK)
    p2 = cell.add_paragraph()
    p2.paragraph_format.space_after = Pt(0)
    run = p2.add_run(text)
    set_run_font(run, size=9.2, color=MID)
    doc.add_paragraph().paragraph_format.space_after = Pt(2)


def table(doc, headers, rows, widths=None, font_size=9.2):
    table_obj = doc.add_table(rows=1, cols=len(headers))
    table_obj.alignment = WD_TABLE_ALIGNMENT.CENTER
    table_obj.autofit = False
    set_table_borders(table_obj)
    header = table_obj.rows[0]
    for idx, text in enumerate(headers):
        cell = header.cells[idx]
        shade(cell, "151515")
        cell_margins(cell, top=90, bottom=90)
        p = cell.paragraphs[0]
        p.paragraph_format.space_after = Pt(0)
        run = p.add_run(text)
        set_run_font(run, size=8.6, bold=True, color=RGBColor(0xFF, 0xFF, 0xFF))
        cell.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
    for row_index, row in enumerate(rows):
        cells = table_obj.add_row().cells
        for idx, text in enumerate(row):
            cell = cells[idx]
            if row_index % 2 == 1:
                shade(cell, "F7F7F7")
            cell_margins(cell, top=80, bottom=80)
            cell.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
            p = cell.paragraphs[0]
            p.paragraph_format.space_after = Pt(0)
            run = p.add_run(text)
            set_run_font(run, size=font_size, color=DARK)
            if idx == 0:
                run.bold = True
    if widths:
        for row in table_obj.rows:
            for idx, width in enumerate(widths):
                row.cells[idx].width = Cm(width)
    doc.add_paragraph().paragraph_format.space_after = Pt(3)


def image(doc, path, caption, width=16.6):
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.space_after = Pt(3)
    run = p.add_run()
    run.add_picture(str(path), width=Cm(width))
    cap = doc.add_paragraph()
    cap.alignment = WD_ALIGN_PARAGRAPH.CENTER
    cap.paragraph_format.space_after = Pt(9)
    r = cap.add_run(caption)
    set_run_font(r, size=8, color=GRAY)


def page_break(doc):
    p = doc.add_paragraph()
    p.add_run().add_break(WD_BREAK.PAGE)


def section_label(doc, text):
    p = doc.add_paragraph()
    p.paragraph_format.space_after = Pt(2)
    run = p.add_run(text)
    set_run_font(run, size=8, color=GRAY, mono=True)
    run.font.letter_spacing = Pt(1) if hasattr(run.font, "letter_spacing") else None


# ── document ──────────────────────────────────────────────────────────────
doc = Document()
setup(doc)
doc.core_properties.title = "聆境 Auralis 使用手册"
doc.core_properties.author = "Auralis"
doc.core_properties.subject = "本地音效播放与音频路由"

# Cover
cover = doc.add_paragraph()
cover.alignment = WD_ALIGN_PARAGRAPH.CENTER
cover.paragraph_format.space_before = Pt(30)
run = cover.add_run()
run.add_picture(str(ROOT / "src-tauri" / "icons" / "128x128.png"), width=Cm(2.1))

p = doc.add_paragraph()
p.alignment = WD_ALIGN_PARAGRAPH.CENTER
p.paragraph_format.space_before = Pt(26)
p.paragraph_format.space_after = Pt(4)
run = p.add_run("聆境 · Auralis")
set_run_font(run, size=30, bold=True, color=BLACK)

p = doc.add_paragraph()
p.alignment = WD_ALIGN_PARAGRAPH.CENTER
p.paragraph_format.space_after = Pt(6)
run = p.add_run("使用手册")
set_run_font(run, size=20, color=MID)

p = doc.add_paragraph()
p.alignment = WD_ALIGN_PARAGRAPH.CENTER
p.paragraph_format.space_after = Pt(26)
run = p.add_run("本地音效播放 · 系统声音 · 应用音频路由")
set_run_font(run, size=10.5, color=GRAY)

# divider
p = doc.add_paragraph()
p.paragraph_format.space_after = Pt(24)
pPr = p._p.get_or_add_pPr()
pbdr = OxmlElement("w:pBdr")
bottom = OxmlElement("w:bottom")
bottom.set(qn("w:val"), "single")
bottom.set(qn("w:sz"), "12")
bottom.set(qn("w:space"), "1")
bottom.set(qn("w:color"), "111111")
pbdr.append(bottom)
pPr.append(pbdr)

callout(
    doc,
    "先记住一句话",
    "Auralis 不直接“注入”到某个应用。它把声音送到虚拟音频设备（推荐 VB-CABLE）的播放端；"
    "目标应用从该设备的录音端读取，就把声音当成了麦克风输入。",
    fill="F4F4F4",
    accent=14,
)

p = doc.add_paragraph()
p.alignment = WD_ALIGN_PARAGRAPH.CENTER
p.paragraph_format.space_before = Pt(36)
run = p.add_run("适用于 Windows 11 22H2+ / Windows 10 22H2 x64")
set_run_font(run, size=8.5, color=GRAY, mono=True)

p = doc.add_paragraph()
p.alignment = WD_ALIGN_PARAGRAPH.CENTER
run = p.add_run("版本 0.49.0  ·  2026-12-16")
set_run_font(run, size=8.5, color=GRAY, mono=True)

page_break(doc)

# Page 2: direct answers
heading(doc, "先读这一页：能做到吗？", 1)
body(
    doc,
    "你问的两件事，答案是“可以，但中间需要一块虚拟音频设备”。Auralis 负责播放、采集和混音；"
    "VB-CABLE 负责把播放端和录音端连起来。",
    size=10.5,
)

table(
    doc,
    ["你想做什么", "是否支持", "前提"],
    [
        ("音效播放 / 系统声 / 应用 A 的声音 → 应用 B", "✅ 可以", "设置页一键安装 VB-CABLE；Auralis 语音输出选 CABLE Input；应用 B 麦克风选 CABLE Output"),
        ("在 Auralis 里直接选择“目标应用”作为输出", "❌ 不可以", "Auralis 只输出到音频设备，不向进程注入"),
        ("应用 A → 应用 B，且不使用虚拟音频设备", "❌ 不可以", "Windows 没有通用的进程间音频直连；必须经过虚拟设备"),
        ("应用 A 正常播放，同时复制一份给应用 B", "✅ 可以", "应用 A 继续播放；Auralis 采集 A 并路由到语音输出"),
        ("把不同应用送到不同目标应用", "❌ 当前不支持", "只有一个语音输出；需要 VoiceMeeter / 多块虚拟声卡，属于 1.x"),
        ("只把音效播放放给自己听", "✅ 可以", "不需要虚拟声卡；主输出选耳机/扬声器即可"),
        ("Windows 10 上采集单个应用", "❌ 受系统门控", "应用级回环需要 Windows 11 22H2+；Windows 10 可用系统声音与音效播放"),
    ],
    widths=[6.2, 3.0, 7.8],
)

callout(
    doc,
    "最容易搞反的一步",
    "Auralis 的“语音输出”要选 CABLE Input（播放端）；目标应用的“麦克风”要选 CABLE Output（录音端）。"
    "把语音输出选成 CABLE Output，目标应用将听不到任何声音。",
    fill="EEEEEE",
    accent=14,
)

page_break(doc)

# Page 3: quick start
heading(doc, "10 分钟快速开始", 1)
body(
    doc,
    "第一次使用按下面 5 步走。先只验证“音效播放 → 目标应用”，成功后再尝试应用音频转发。",
)

numbered(doc, 1, "安装 Auralis：双击 MSI 或 setup.exe，当前用户安装，不需要管理员权限，不安装驱动或服务。")
numbered(doc, 2, "设置 → 虚拟音频设备 → 安装 VB-CABLE；在 UAC 中允许，安装完成后重启电脑。安装包已内置官方 VB-CABLE。")
numbered(doc, 3, "打开 Auralis → 设置 → 音频输出：主输出选你的耳机/扬声器；“语音输出”选 CABLE Input。")
numbered(doc, 4, "打开“启用语音输出”，并确认“音效播放发送到语音输出”为开启。建议语音延迟先设 80 ms。")
numbered(doc, 5, "打开目标应用（Discord / OBS / Zoom / 游戏语音）→ 麦克风选 CABLE Output；播放一个音效，观察目标应用麦克风电平。")

image(doc, ASSETS / "flow-main-vs-voice.png", "图 1  主输出与语音输出是两条独立总线")

callout(
    doc,
    "先别做这一步",
    "不要把“系统声音发送到语音输出”和“音效播放发送到语音输出”同时打开后再用扬声器外放。"
    "系统回环会再次采到扬声器里的声音，容易形成回授。第一次调试请戴耳机，并先只用音效播放。",
    fill="F7F7F7",
)

page_break(doc)

# Page 4: UI
heading(doc, "认识主界面", 1)
image(doc, ROOT / "artifacts" / "ui" / "light-1440-overview.png", "图 2  概览：版本、音频状态、能力门控与快速入口", width=16.8)

table(
    doc,
    ["页面", "用途"],
    [
        ("概览", "查看版本、输出状态、能力门控和当前配置摘要"),
        ("音效播放", "16 个槽位；导入、播放、停止、音量与快捷键"),
        ("音乐库", "搜索/分区/标签/批量整理；把素材分配到槽位"),
        ("设备占用", "只读查看 Windows 输出/输入音频会话与应用 PID"),
        ("应用音频转发", "系统整体回环 + 多应用进程回环；每应用增益/延迟/静音/路由"),
        ("设置", "主题、输出设备、语音输出、系统声音、安装与数据"),
    ],
    widths=[3.2, 13.8],
)
body(
    doc,
    "首次启动会看到三步引导：导入、输出、快捷键。可以跳过，之后在设置页“重看首启引导”。",
    size=9.5,
    color=GRAY,
)

page_break(doc)

# Page 5: library and hotkeys
heading(doc, "导入素材、分配槽位、设置热键", 1)
image(doc, ROOT / "artifacts" / "ui" / "light-1440-library.png", "图 3  音乐库空库状态：从“导入音频”或拖入文件开始", width=16.4)

heading(doc, "导入", 2)
numbered(doc, 1, "音乐库 → 导入音频，或把 WAV / MP3 / FLAC / OGG / M4A 文件拖进窗口。")
numbered(doc, 2, "导入只登记文件路径，不复制原始音频；移动或删除原文件后，条目会变成“缺失”。")
numbered(doc, 3, "在右侧检查器里可以预览、分配到槽位、移动分区、加标签。")

heading(doc, "分配与热键", 2)
numbered(doc, 1, "选中素材 → 选择槽位 01–16 → 分配。一个槽位只放一个素材。")
numbered(doc, 2, "默认全局热键为 Ctrl+Alt+槽位键；在“设置 → 全局快捷键”可以为每个槽位录制自己的组合键。")
numbered(doc, 3, "窗口最小化后仍在后台运行，音频和全局热键继续工作；关闭窗口/Alt+F4 会退出。热键被占用时，设置页会显示冲突项。")
numbered(doc, 4, "同一时间可叠加播放多个槽位；需要停止时用音效播放的“停止全部”。")

image(doc, ROOT / "artifacts" / "ui" / "light-1440-soundboard.png", "图 4  音效播放：槽位、播放状态、主音量与传输控制", width=16.4)

heading(doc, "播放控制", 2)
bullet(doc, "点击槽位立即播放；再次点击同一槽位会重新触发，不会等待上一次结束。")
bullet(doc, "音效播放页顶部的“播放到”用于选择扬声器/耳机；音乐库预览也使用这个输出设备。")
bullet(doc, "槽位右下角显示素材时长与占用状态；缺失文件会标为“缺失”，不能播放。")
bullet(doc, "主音量控制所有槽位；单个槽位的播放不受其他槽位影响，可叠加。")
bullet(doc, "“停止全部”立即清空当前播放；退出应用也会停止所有声音。")
bullet(doc, "音效播放新增 NOW PLAYING：拖动进度、暂停/继续、上一首/下一首；队列按槽位顺序。")
bullet(doc, "“连续播放”默认关闭；开启后当前曲目结束会自动播放下一个占用槽位。")
bullet(doc, "单曲不再限制 5 分钟；解码内存上限 512 MB（约 20–25 分钟立体声）。")

page_break(doc)

# Page 6: soundboard to app
heading(doc, "把音效播放送到目标应用", 1)
body(
    doc,
    "这是最常用的链路：你按热键，目标应用把音效当成麦克风输入。",
)
image(doc, ASSETS / "flow-soundboard-to-app.png", "图 5  音效播放 → 语音输出 → CABLE → 目标应用")

image(doc, ROOT / "artifacts" / "ui" / "light-1440-settings.png", "图 6  设置页：主输出、语音输出、增益、静音、延迟与系统声音", width=16.4)

page_break(doc)
heading(doc, "操作步骤", 2)
numbered(doc, 1, "设置 → 音频输出 → 主输出：选择你实际听声音的耳机/扬声器。")
numbered(doc, 2, "语音输出：选择 CABLE Input (VB-Audio Virtual Cable)，打开“启用语音输出”。")
numbered(doc, 3, "打开“音效播放发送到语音输出”；语音延迟建议 80 ms，若目标应用有明显回声再微调。")
numbered(doc, 4, "Windows 声音设置 → 录制 → CABLE Output → 属性 → 级别：确认未被静音，音量 100。")
numbered(doc, 5, "目标应用 → 语音/麦克风设置 → 输入设备选 CABLE Output。")
numbered(doc, 6, "回到音效播放按 Ctrl+Alt+1 或点击槽位；目标应用的麦克风电平应跳动。")

table(
    doc,
    ["目标应用", "设置位置", "建议"],
    [
        ("Discord", "用户设置 → 语音和视频 → 输入设备", "选 CABLE Output；音乐场景关闭降噪/AGC/回声消除"),
        ("OBS", "来源 → 音频输入采集 → 设备", "选 CABLE Output；与桌面音频分开控制"),
        ("Zoom / Teams", "设置 → 音频 → 麦克风", "选 CABLE Output；关闭自动调整麦克风音量"),
        ("游戏语音", "音频/语音 → 输入设备", "选 CABLE Output；部分游戏会压缩音乐，属正常"),
    ],
    widths=[3.0, 7.0, 7.0],
)

page_break(doc)

# Page 7: app A to app B
heading(doc, "把应用 A 的声音送到应用 B", 1)
body(
    doc,
    "这条链路比音效播放多一步采集：Auralis 先“听”应用 A，再把采集结果送到语音输出；"
    "应用 B 从 CABLE Output 读取。应用 A 本身继续正常播放。",
)
image(doc, ASSETS / "flow-app-to-app.png", "图 7  应用 A → 聆境采集 → 语音输出 → CABLE → 应用 B")

heading(doc, "操作步骤", 2)
numbered(doc, 1, "让应用 A 持续播放声音（视频、音乐、游戏都行）；静音应用 A 会导致采集到静音。")
numbered(doc, 2, "打开 Auralis → 应用音频转发；在“源应用 A”下拉里选择应用 A（显示进程名 + PID）。")
numbered(doc, 3, "设置增益（建议 70–85%）、延迟（先 0–80 ms）、路由选“语音输出”，点“添加应用”。")
numbered(doc, 4, "观察列表：状态应为运行中，帧数持续增长，峰值有跳动。")
numbered(doc, 5, "应用 B 的麦克风选 CABLE Output；让应用 B 进入语音频道/录音/监听状态。")
numbered(doc, 6, "如果应用 B 听不到，先检查 Auralis 语音输出是否为 CABLE Input，再检查应用 B 是否选错成 CABLE Input。")
numbered(doc, 7, "配置会保存；Auralis 重启后，只要应用 A 还在运行，会自动恢复。需要彻底停用某条转发时，在列表点停止（会删除保存配置）。")

image(doc, ROOT / "artifacts" / "desktop" / "desktop-capture.png", "图 8  应用音频转发页（空列表）：系统回环、应用选择、增益/延迟/路由", width=16.4)

callout(
    doc,
    "应用 A 必须“正在出声”",
    "进程回环采集的是应用当前播放的音频流。应用 A 暂停、静音、独占输出或被系统保护时，"
    "可能没有可采集的音频。先让 A 正常播放，再在 Auralis 里刷新应用列表。",
    fill="F4F4F4",
)

field_heading = heading(doc, "应用音频转发字段", 2)
field_heading.paragraph_format.page_break_before = True
table(
    doc,
    ["字段", "含义", "建议"],
    [
        ("目标应用", "进程名 + PID；按进程树包含子进程", "选正在播放的那一个，注意同名多开"),
        ("增益", "采集后写入语音输出的音量", "70–85%；不要用 100% 硬顶"),
        ("延迟", "该应用独立延迟，0–500 ms", "先 0–80 ms；与画面不同步时再调"),
        ("路由", "主输出 / 语音输出 / 双路", "送应用选语音；自听选主输出；双路会两边都响"),
        ("静音", "只静音该应用音频转发，不影响应用本身", "临时掐掉某一路时用"),
        ("帧数 / 峰值", "采集是否在推进、是否有信号", "帧数不涨=没采到；峰值为 0=应用没出声"),
    ],
    widths=[3.2, 7.4, 6.4],
)

heading(doc, "怎么验证采集真的成功", 2)
bullet(doc, "让应用 A 播放一段有持续声音的内容，不要只播放一个瞬间提示音。")
bullet(doc, "列表帧数应持续增长；峰值应随声音起伏，而不是长期为 0。")
bullet(doc, "把目标应用麦克风电平与 Auralis 峰值对照：两边应同时有信号。")
bullet(doc, "如果帧数增长但目标应用没声音，优先检查路由和目标应用麦克风设备。")

page_break(doc)

# Page 8: system audio
heading(doc, "把系统声音送到应用", 1)
body(
    doc,
    "系统整体回环会采集 Windows 默认输出设备上的所有声音。它适合“把整个电脑的声音送进会议/直播”，"
    "但如果 Auralis 主输出也走这个默认设备，就会把 Auralis 自己的声音再次采回来。",
)

heading(doc, "步骤", 2)
numbered(doc, 1, "设置 → 语音输出选 CABLE Input，启用语音输出。")
numbered(doc, 2, "设置 → 系统声音 → 打开“系统声音发送到语音输出”；设置系统音量、静音和延迟。")
numbered(doc, 3, "应用音频转发页 → 系统整体回环 → 开始系统采集；确认 48 kHz / 2 ch 和峰值。")
numbered(doc, 4, "目标应用麦克风选 CABLE Output。")

heading(doc, "避免回授", 2)
bullet(doc, "第一次调试戴耳机，不要用扬声器外放。")
bullet(doc, "不要让 Auralis 的主输出与系统回环的默认输出形成“自己采自己”的闭环。")
bullet(doc, "如果必须同时使用音效播放和系统回环，优先用“应用音频转发”只采目标应用，而不是系统整体回环。")
bullet(doc, "听到重复/啸叫时，立即关闭系统声音路由或静音系统源，再排查。")

callout(
    doc,
    "推荐做法",
    "系统回环采集的是 Windows 默认输出。如果 Auralis 主输出也走同一设备，它会把自己的声音再采回来。"
    "把 Auralis 主输出切到另一副耳机/设备，或此时不要同时开音效播放；最稳妥是改用应用音频转发。"
    "目标应用只从 CABLE Output 取声音，不要再打开“监听此设备”。",
    fill="F7F7F7",
)

# Page 9: routing matrix
# Remove the spacer paragraph emitted after the previous table; otherwise it
# becomes an empty page before the forced page break.
if doc.paragraphs and not doc.paragraphs[-1].text.strip():
    element = doc.paragraphs[-1]._element
    element.getparent().remove(element)
routing_heading = heading(doc, "路由速查表", 1)
routing_heading.paragraph_format.page_break_before = True
table(
    doc,
    ["声音来源", "主输出（自己听）", "语音输出（送给应用）", "怎么开"],
    [
        ("音效播放", "✅ 始终", "✅ 可选", "设置 → 音效播放发送到语音输出"),
        ("系统整体声音", "—", "✅ 可选", "设置 → 系统声音发送到语音输出 + 系统采集"),
        ("应用 A", "✅ 可选", "✅ 可选", "应用音频转发 → 路由 = 主输出 / 语音 / 双路"),
        ("麦克风", "❌ 不支持", "❌ 不支持", "Auralis 不做麦克风直通"),
        ("录音到文件", "❌ 当前不支持", "❌ 当前不支持", "请用 OBS 等录音工具"),
    ],
    widths=[4.0, 4.2, 4.8, 4.0],
)

heading(doc, "三种典型配置", 2)
table(
    doc,
    ["场景", "主输出", "语音输出", "音效播放发送", "系统声音发送"],
    [
        ("自己听音效", "耳机", "不使用", "关", "关"),
        ("音效播放进 Discord", "耳机", "CABLE Input", "开", "关"),
        ("应用 A 进应用 B", "耳机", "CABLE Input", "按需", "关"),
        ("整台电脑进会议", "耳机", "CABLE Input", "按需", "开（注意回授）"),
    ],
    widths=[4.2, 3.4, 3.6, 3.0, 3.2],
)

heading(doc, "三个音量不要混淆", 2)
bullet(doc, "主输出音量：你自己听到的总音量。")
bullet(doc, "语音输出音量：送给虚拟设备/目标应用的音量。")
bullet(doc, "应用音频转发增益：单个被采集应用的增益，不影响该应用原本的主输出。")

page_break(doc)

# Page 10: troubleshooting
heading(doc, "常见问题排查", 1)
table(
    doc,
    ["现象", "最可能原因", "处理"],
    [
        ("目标应用完全没有声音", "语音输出选成 CABLE Output；或未启用语音输出", "改成 CABLE Input；打开启用语音输出"),
        ("目标应用有电流声/断续", "采样率/缓冲不匹配；CABLE 格式不对", "Windows 声音 → CABLE Input/Output 都设为 48 kHz；延迟加到 120–200 ms"),
        ("声音重复/回声", "同时开了主输出+语音输出，或目标应用开了监听", "只保留语音输出；关闭“监听此设备”"),
        ("啸叫/回授", "系统回环采到了 Auralis 自己的输出", "关闭系统声音路由；改用应用音频转发；戴耳机"),
        ("应用音频转发列表没有目标", "应用没在播放；列表未刷新；Win10", "先播放声音；等 2–3 秒刷新；确认 Win11 22H2+"),
        ("应用音频转发有帧但没声音", "应用 A 静音/独占；路由选错", "恢复 A 音量；路由改语音；检查峰值"),
        ("热键没反应", "被其他软件占用/尚未录制", "设置页查看冲突与绑定；改成其他组合或点击槽位"),
        ("目标应用麦克风电平不动", "应用内选错设备/被静音", "输入选 CABLE Output；检查 Windows 录音级别"),
        ("Discord 音乐被压扁", "降噪/AGC/回声消除", "关闭三项处理；使用“音乐”场景"),
        ("卸载后想保留素材库", "默认清理会删数据", "卸载前在设置里开启“卸载时保留数据”"),
    ],
    widths=[5.2, 6.0, 5.8],
    font_size=8.8,
)

callout(
    doc,
    "先做最小闭环",
    "只开一个音效、一个目标应用、一个 CABLE。确认能听到后，再逐项加系统声音、应用音频转发和第二个应用。"
    "一次改太多项，很难判断是哪一段断了。",
    fill="F2F2F2",
)

page_break(doc)

# Page 11: data/privacy
heading(doc, "数据、隐私与卸载", 1)
table(
    doc,
    ["项目", "说明"],
    [
        ("数据位置", "%LOCALAPPDATA%\\Auralis"),
        ("媒体文件", "只保存路径引用，不复制原始音频"),
        ("网络", "不上传音频；无云同步；无账号"),
        ("日志", "本地日志，仅用于诊断"),
        ("卸载默认", "删除数据/缓存/日志/WebView2，只留 uninstall-meta.json"),
        ("卸载保留", "设置中开启“卸载时保留数据”，保留音乐库/分区/标签/设置"),
        ("诊断包", "设置 → 导出诊断包；不含音频，日志仅尾部 32 KB"),
    ],
    widths=[4.0, 13.0],
)

heading(doc, "建议的日常备份", 2)
numbered(doc, 1, "音乐库本身只引用原文件；先备份你的音频文件夹。")
numbered(doc, 2, "需要保留分区/标签/槽位时，卸载前开启“卸载时保留数据”，或复制整个 %LOCALAPPDATA%\\Auralis。")
numbered(doc, 3, "重装后如果继承了旧数据，先打开音乐库检查“缺失”条目，再重新定位路径。")

heading(doc, "诊断信息", 2)
body(
    doc,
    "遇到问题时，设置 → 版本与诊断 → 导出诊断包，把 JSON 发给支持。它包含版本、系统、能力、路径、音频状态和日志尾部；"
    "不包含音频内容，但日志可能含本地路径，发送前请先检查。",
    size=9.5,
)

page_break(doc)

# Page 12: limitations & checklist
heading(doc, "能力边界与最后检查清单", 1)
heading(doc, "当前不提供", 2)
bullet(doc, "内置官方 VB-CABLE 安装器，但驱动安装需要 UAC 与重启；专业部署需 VB-Audio 许可。")
bullet(doc, "不能直接选择“目标应用”作为输出，也不能绕过虚拟设备做进程间注入。")
bullet(doc, "只有一个语音输出；不能把不同应用同时送到不同目标。")
bullet(doc, "不提供麦克风直通、录音到文件、变声、AI 降噪。")
bullet(doc, "应用级采集仅 Windows 11 22H2+；Windows 10 使用系统声音/音效播放。")
bullet(doc, "受保护内容、独占模式、反作弊环境可能采集不到。")
bullet(doc, "当前版本未做 Authenticode 签名；公开下载可能触发 SmartScreen。")

heading(doc, "发布前检查清单", 2)
for item in [
    "主输出能听到音效播放",
    "语音输出 = CABLE Input",
    "目标应用麦克风 = CABLE Output",
    "Windows 录音级别未静音",
    "只开一个音效、一个目标应用验证",
    "确认没有“监听此设备”",
    "应用 A 正在播放且未静音",
    "应用音频转发路由 = 语音输出",
    "系统声音路由按需开启，注意回授",
    "卸载前决定是否保留数据",
]:
    p = doc.add_paragraph()
    p.paragraph_format.left_indent = Cm(0.4)
    p.paragraph_format.space_after = Pt(3)
    run = p.add_run("□  ")
    set_run_font(run, size=11, color=BLACK, mono=True)
    run = p.add_run(item)
    set_run_font(run, size=10, color=DARK)

callout(
    doc,
    "一句话总结",
    "音效播放/系统声/应用 A → Auralis 混音 → 语音输出（CABLE Input）→ CABLE Output → 应用 B 麦克风。"
    "Auralis 负责“送”，虚拟声卡负责“连”，目标应用负责“收”。",
    fill="F2F2F2",
    accent=14,
)


# ── Detailed manual chapters ──────────────────────────────────────────────
heading(doc, "音效播放：完整说明", 1)
image(doc, ROOT / "artifacts" / "ui" / "light-1440-soundboard.png", "图 13  音效播放页：顶部“播放到”、NOW PLAYING 与 16 个槽位")
body(doc, "音效播放页就是 Auralis 的 Soundpad：把常用音效放在 16 个槽位，点一下或按快捷键就播放。")
heading(doc, "播放到哪个设备", 2)
bullet(doc, "工具栏“播放到”选择的是主输出设备：耳机、扬声器或 CABLE Input。")
bullet(doc, "选 CABLE Input 时，目标应用从 CABLE Output 读取，适合把音效直接送进游戏语音。")
bullet(doc, "选耳机/扬声器时只在本机播放，不需要虚拟声卡。")
bullet(doc, "语音输出是独立的第二路，在设置 → 音频设备中配置；它不会因为改主输出而自动改变。")
bullet(doc, "音乐库的播放预览也使用这个主输出设备。")
heading(doc, "16 个槽位与快捷键", 2)
numbered(doc, 1, "点击空槽位导入音频，或从音乐库分配到槽位。")
numbered(doc, 2, "页面快捷键：1–4、Q–R、A–F、Z–V 对应 16 个槽位。")
numbered(doc, 3, "全局快捷键可在设置 → 全局快捷键中按槽位录制，默认是 Ctrl+Alt+槽位键。")
numbered(doc, 4, "窗口最小化后仍会触发全局快捷键；关闭窗口或 Alt+F4 会退出程序。")
heading(doc, "NOW PLAYING 传输控制", 2)
table(doc, ["控件", "行为", "适用范围"], [
    ("播放/暂停", "暂停当前曲目，继续时从原位置开始", "主输出和语音输出"),
    ("进度条", "拖动跳转到指定位置", "主输出和语音输出"),
    ("上一首/下一首", "按槽位顺序切换占用槽位", "当前曲目"),
    ("停止当前", "只停当前曲目，其他叠加音效继续", "当前曲目"),
    ("连续播放", "当前曲目结束后播放下一个占用槽位，默认关闭", "当前曲目"),
], widths=[3.4, 9.0, 4.2])
body(doc, "多路叠加播放仍然可用；传输控制只作用于当前曲目，不会停止其他正在播放的音效。")
callout(doc, "容量提醒", "单曲解码内存上限 512 MB，48 kHz 立体声约 20–25 分钟；更长音频请使用外部播放器或分轨处理。", fill="F5F5F5")

heading(doc, "音乐库：导入、整理、预览", 1)
image(doc, ROOT / "artifacts" / "ui" / "light-1440-library.png", "图 14  音乐库：搜索、筛选、分区、标签和列表视图")
body(doc, "音乐库负责管理音频素材；音效播放负责把素材送进 16 个槽位并播放。两者引用同一个索引，不会复制原始音频。")
heading(doc, "常用流程", 2)
numbered(doc, 1, "导入：点击“导入音频”选择文件，或把音频拖入窗口；支持批量导入文件夹。")
numbered(doc, 2, "查找：搜索标题/路径，按已分配、未分配、缺失、重复项筛选。")
numbered(doc, 3, "整理：建立分区、添加标签，批量移动或打标签。")
numbered(doc, 4, "预览：选中素材后点击“播放预览”，使用当前输出设备。")
numbered(doc, 5, "分配：选择槽位 01–16，把素材分配到音效播放。")
numbered(doc, 6, "队列：音乐库顶部“播放全部”按当前筛选结果建立队列，支持上一首/暂停/下一首/停止/连续播放，不占用 16 个槽位。")
numbered(doc, 7, "跨页面：队列在音乐库以外的页面继续播放；播放控制默认 Ctrl+Alt+F5/F6/F7/F8，可在设置中修改。")
numbered(doc, 8, "清理：移除索引不会删除原始文件；重新定位用于文件被移动后的恢复。")
heading(doc, "筛选与批量操作", 2)
table(doc, ["功能", "说明"], [
    ("分区", "扁平分区，可批量移动；不是多级目录树"),
    ("标签", "可多选过滤；与分区过滤组合使用"),
    ("搜索", "标题和路径；短词/无 FTS 时回退普通搜索"),
    ("重复项", "按 SHA-256 内容指纹识别；保留一个索引，其余可移除"),
    ("缺失文件", "重新定位后重新解码并保留分区、标签、槽位"),
    ("视图", "列表、表格、卡片；表格用于大量素材"),
], widths=[3.4, 13.2])
body(doc, "批量移除只删除 Auralis 的索引和槽位引用，不会删除或移动你的原始音频文件。")

heading(doc, "全局快捷键：在后台按一下播放", 1)
image(doc, ROOT / "artifacts" / "desktop" / "desktop-hotkeys.png", "图 15  设置 → 全局快捷键：每个槽位独立录制")
body(doc, "这页解决的是“窗口在后台，按一下键就播放指定音乐/音效”。快捷键绑定按槽位保存，和音效播放里的 16 个槽位一一对应。")
heading(doc, "设置步骤", 2)
numbered(doc, 1, "打开 设置 → 全局快捷键。")
numbered(doc, 2, "找到目标槽位，点击“录制”。")
numbered(doc, 3, "按下 Ctrl/Alt/Meta 加字母、数字或 F1–F12；可额外加 Shift。")
numbered(doc, 4, "看到组合键写入当前行后，打开右上角开关。")
numbered(doc, 5, "最小化 Auralis；按刚录制的组合键，对应槽位会播放。")
heading(doc, "约定与限制", 2)
bullet(doc, "默认仍是 Ctrl+Alt+1 … Ctrl+Alt+V；切换槽位会沿用默认。")
bullet(doc, "重复绑定会被拒绝；被其他应用占用时，设置页显示冲突项。")
bullet(doc, "录制只接受字母/数字/F1–F12；Escape 取消，不录制鼠标键。")
bullet(doc, "修改后立即重新注册；正在播放的音频不会被重新加载。")
bullet(doc, "程序运行期间托盘有图标，可显示主窗口或退出；关闭窗口/Alt+F4 会退出。")
bullet(doc, "最小化窗口后 WebView 仍然运行，音频和全局快捷键继续工作。")

heading(doc, "应用音频转发：A → B 的完整流程", 1)
image(doc, ROOT / "artifacts" / "desktop" / "desktop-capture.png", "图 16  应用音频转发：源应用 A、路由、CABLE 与目标应用 B")
body(doc, "独立“应用转发”页用于把应用 A 正在播放的声音送到应用 B。A 本身继续正常播放，Auralis 只读取一份副本。")
heading(doc, "操作步骤", 2)
numbered(doc, 1, "让应用 A 持续播放声音；暂停、静音或独占会采不到。")
numbered(doc, 2, "设置 → 音频设备：语音输出选 CABLE Input，启用语音输出。")
numbered(doc, 3, "应用转发 → 源应用 A 下拉框选择 A（进程名 + PID）。")
numbered(doc, 4, "设置增益（建议 70–85%）、延迟、路由；送应用 B 选“语音输出”。")
numbered(doc, 5, "点击“添加应用”，确认列表帧数增长、峰值有跳动。")
numbered(doc, 6, "应用 B 的麦克风选 CABLE Output，进入语音/录音状态。")
numbered(doc, 7, "配置按进程名保存；Auralis 重启或 A 稍后启动时，循环检查并恢复。")
heading(doc, "字段说明", 2)
table(doc, ["字段", "含义", "建议"], [
    ("源应用 A", "要转发哪个应用的声音", "选择正在播放音频的应用"),
    ("增益", "该应用的独立输出增益", "先 70–85%，再按需调整"),
    ("延迟", "该应用独立延迟补偿", "先 0–80 ms；音画不同步再调"),
    ("路由", "主输出/语音输出/双路", "送应用 B 选语音输出"),
    ("静音", "只静音该应用采集", "临时掐掉这一路时用"),
    ("帧数/峰值", "是否采到并推进", "帧数不涨=没采到；峰值 0=应用没出声"),
    ("已保存", "按进程名持久化的配置", "“全部停止并清除”会删除保存"),
], widths=[3.0, 7.4, 6.2])
callout(doc, "固化规则", "停止单个转发会删除对应保存；全部停止并清除会删除全部保存。源应用没有运行时配置仍保留，下次运行时自动恢复尝试。Windows 10 没有应用级回环，只能使用系统回环或音效播放。", fill="F5F5F5")

heading(doc, "设置页：每一项负责什么", 1)
image(doc, ROOT / "artifacts" / "desktop" / "desktop-devices.png", "图 17  设置页：音频设备、输出设备与虚拟音频线")
body(doc, "设置页不是一次性向导，所有影响发送方向的选项都集中在这里。")
table(doc, ["区域", "做什么", "常见操作"], [
    ("界面主题", "白底黑字/黑底白字/跟随系统", "换主题；立即生效并持久化"),
    ("音频设备", "主输出、语音输出、系统声音", "选择播放到哪；设置语音输出"),
    ("虚拟音频线", "检测/安装 VB-CABLE", "装驱动；查看 CABLE 状态"),
    ("Windows 兼容性", "系统版本与功能可用性", "确认 Win11 22H2 才能应用级采集"),
    ("安装与卸载", "安装包信息、卸载保留数据", "决定是否保留音乐库和设置"),
    ("启动与后台", "开机启动、最小化到托盘", "当前用户启动项；卸载自动移除"),
    ("界面语言", "简体中文 / English", "切换后重新载入界面"),
    ("本地数据", "数据、数据库、卸载元信息路径", "备份或迁移前查看"),
    ("版本与诊断", "版本、诊断、新手指南", "导出诊断包；打开 PDF 手册"),
], widths=[3.4, 7.0, 6.2])
heading(doc, "卸载保留数据", 2)
bullet(doc, "默认关闭：卸载会清理应用数据，只保留一个 uninstall-meta.json。")
bullet(doc, "开启后：音乐库、分区、标签与设置保留，重装可继承。")
bullet(doc, "无论哪种方式，原始音频文件都不会被删除。")
bullet(doc, "VB-CABLE 是独立驱动，Auralis 卸载默认不会删除它。")

heading(doc, "设备占用与排障", 1)
image(doc, ROOT / "artifacts" / "desktop" / "desktop-device-usage.png", "图 18  设备占用：Windows 音频会话、PID 与状态")
body(doc, "“对方听不到”通常不是音量问题，而是设备链路选错。先看设备占用，再检查 Auralis 输出和目标应用输入。")
heading(doc, "排查顺序", 2)
numbered(doc, 1, "看设备占用：目标应用是否正在使用麦克风；Auralis 是否占用输出。")
numbered(doc, 2, "看音效播放：是否启用语音输出；是否误关了“发送到语音输出”。")
numbered(doc, 3, "看虚拟线：Auralis 语音输出必须是 CABLE Input；应用 B 麦克风必须是 CABLE Output。")
numbered(doc, 4, "看应用转发：帧数持续增长、峰值有波动；源应用没有播放就没有数据。")
numbered(doc, 5, "看系统声音：如果主输出和系统回环默认输出相同，可能采到 Auralis 自己。")
numbered(doc, 6, "看 Windows 隐私：麦克风权限被关闭时，应用读不到 CABLE Output。")
numbered(doc, 7, "看诊断包：设置 → 版本与诊断 → 导出诊断包，包含设备与路径，不包含音频。")
heading(doc, "快速判断表", 2)
table(doc, ["现象", "优先检查", "处理"], [
    ("扬声器有声音，目标应用没有", "语音输出/CABLE", "语音输出=CABLE Input；目标麦克风=CABLE Output"),
    ("只有目标应用有，自己听不到", "主输出", "主输出选耳机；或同时启用两路"),
    ("有回声/重复", "监听/回环", "关闭应用内监听；主输出不要与回环同设备"),
    ("应用转发没有帧", "源应用/系统", "让 A 播放；确认 Win11 22H2+"),
    ("热键没反应", "快捷键冲突", "设置页看冲突；换组合或改用点击"),
    ("文件标红缺失", "原文件路径", "音乐库 → 重新定位；保留标签/分区"),
], widths=[4.4, 4.8, 7.4])

heading(doc, "常见场景操作卡", 1)
heading(doc, "开黑 / 游戏语音", 2)
numbered(doc, 1, "VB-CABLE 安装完成，语音输出 = CABLE Input。")
numbered(doc, 2, "游戏/语音软件麦克风 = CABLE Output。")
numbered(doc, 3, "音效播放 → 导入音效/音乐 → 点槽位或按全局快捷键。")
numbered(doc, 4, "团队声音有重叠时，关闭系统声音路由，避免回授。")
heading(doc, "直播 / 会议", 2)
numbered(doc, 1, "OBS 音频输入采集选 CABLE Output，或只抓 Auralis 的音效播放。")
numbered(doc, 2, "会议软件麦克风选 CABLE Output。")
numbered(doc, 3, "需要整机系统声时打开系统声音路由；先把主输出切到另一副耳机。")
heading(doc, "本机听音 / 排练", 2)
numbered(doc, 1, "主输出选耳机/扬声器。")
numbered(doc, 2, "关闭语音输出，不需要 VB-CABLE。")
numbered(doc, 3, "音乐库预览/音效播放都走这个输出；不影响系统其他声音。")
heading(doc, "应用 A → 应用 B", 2)
numbered(doc, 1, "应用转发 → 选择 A → 增益/延迟/路由 → 添加。")
numbered(doc, 2, "应用 B 麦克风选 CABLE Output。")
numbered(doc, 3, "配置自动保存；重启后源应用在运行时会恢复。")
callout(doc, "统一原则", "先把链路缩到最小：一条音效、一个目标应用、一块 CABLE；确认能听到后再叠加系统声音、第二路或第二个应用。", fill="F5F5F5")

heading(doc, "文件格式、性能与容量", 1)
body(doc, "Auralis 以本地文件路径为基础工作。导入时解码一次生成播放缓冲和峰值；后续播放不依赖原文件仍在原路径时才可播放。")
table(doc, ["项目", "当前值", "说明"], [
    ("支持格式", "WAV / MP3 / FLAC / OGG / M4A(AAC) / MP4 / MOV / MKV / WebM", "视频只取音频轨"),
    ("音效槽位", "16 个", "全局快捷键按槽位绑定"),
    ("并发播放", "32 路混音", "同一音效可叠加触发"),
    ("长音频", "解码内存 512 MB", "48 kHz 立体声约 20–25 分钟"),
    ("应用级采集", "Windows 11 22H2+", "Win10 可用系统回环/音效播放"),
    ("素材存储", "只引用路径", "不会复制原音频到数据目录"),
    ("标签与封面", "MP3/FLAC 内嵌标题/艺术家/专辑/封面", "封面显示在检查器"),
    ("文件变化", "后台约 8 秒检查已入库文件", "新文件仍须手动导入"),
    ("文件指纹", "SHA-256", "用于重复项识别"),
], widths=[3.6, 7.2, 5.8])
body(doc, "如果一首歌接近 20–25 分钟，建议检查采样率和声道；更长的整场录音需要后续流式解码版本。")
heading(doc, "资源占用建议", 2)
bullet(doc, "大量导入时使用音乐库的批量导入和进度显示，不要一次拖入过多超大文件。")
bullet(doc, "同时播放超过 16 路会按设计淘汰最旧 voice；演出/直播建议控制在 8 路以内。")
bullet(doc, "实时转发时延迟从 0–80 ms 开始，出现断续再增加到 120–200 ms。")
bullet(doc, "Windows 独占模式、受保护内容、反作弊环境可能阻止采集；先切回共享模式。")

heading(doc, "安装、卸载、数据与备份", 1)
table(doc, ["项目", "位置/行为"], [
    ("安装程序", "MSI 或 NSIS；当前用户安装，不需要管理员权限"),
    ("安装目录", "%LOCALAPPDATA%\Programs\Auralis"),
    ("数据目录", "%LOCALAPPDATA%\Auralis"),
    ("媒体文件", "只保存路径引用，不复制原始音频"),
    ("卸载默认", "删除应用数据；只保留 uninstall-meta.json"),
    ("卸载保留", "设置中可开启保留音乐库/分区/标签/设置"),
    ("VB-CABLE", "独立驱动；卸载 Auralis 不删除"),
], widths=[3.4, 13.2])
heading(doc, "备份", 2)
numbered(doc, 1, "关闭 Auralis，复制整个 %LOCALAPPDATA%\Auralis 目录。")
numbered(doc, 2, "同时记录原始音频所在位置；本应用不复制原文件。")
numbered(doc, 3, "需要迁移到另一台电脑时，目标路径若不同，导入后使用“重新定位”。")
heading(doc, "重装", 2)
bullet(doc, "默认卸载清理数据；如希望保留，卸载前在设置中打开“卸载时保留数据”。")
bullet(doc, "同一用户重复安装不会叠加系统服务；VB-CABLE 已安装时不会重复安装驱动。")
bullet(doc, "升级不会删除媒体库；原始文件缺失会在音乐库中标记为缺失。")

heading(doc, "常见问题", 1)
table(doc, ["问题", "处理"], [
    ("SmartScreen 提示未知发布者", "当前构建未做 Authenticode 签名；确认下载来源是 GitHub Release 后继续"),
    ("为什么语音软件没有声音", "语音输出=CABLE Input，目标应用麦克风=CABLE Output；确认未静音"),
    ("游戏里听到自己回声", "关闭目标应用“监听此设备”；主输出不要和系统回环同设备"),
    ("只放音效需要虚拟声卡吗", "不需要；主输出选耳机/扬声器，关闭语音输出"),
    ("Win10 为什么没有应用级采集", "应用级回环需要 Win11 22H2+；Win10 用系统回环/音效播放"),
    ("音效播放能否拖进度", "可以；NOW PLAYING 支持暂停、seek、上一首/下一首、连续播放"),
    ("如何处理 5 分钟限制", "已移除 5 分钟硬上限；改为 512 MB 解码内存上限"),
    ("热键被占用怎么办", "设置 → 全局快捷键，换一个组合；冲突项会显示"),
    ("应用 A 重启后要重新添加吗", "不需要；按进程名保存，应用运行时自动恢复"),
    ("卸载后素材会删除吗", "不会；只删除索引和槽位引用，原始文件不动"),
], widths=[5.4, 11.2])
heading(doc, "能力边界（不承诺）", 2)
bullet(doc, "不能直接向任意进程注入音频，必须通过虚拟音频设备。")
bullet(doc, "只有一个语音输出；不同应用分别送不同目标需要 VoiceMeeter/多块虚拟线。")
bullet(doc, "不提供麦克风直通、变声、AI 降噪、录音到文件。")
bullet(doc, "当前没有 Authenticode 签名、自动更新/回滚、英文界面、完整读屏走查。")
bullet(doc, "Windows 10 真机、驱动失败回滚仍需干净 VM 验证。")

heading(doc, "快捷键与路由索引", 1)
heading(doc, "页面快捷键", 2)
table(doc, ["槽位", "页面键", "槽位", "页面键"], [
    ("01–04", "1 2 3 4", "05–08", "Q W E R"),
    ("09–12", "A S D F", "13–16", "Z X C V"),
], widths=[3.4, 4.8, 3.4, 4.0])
body(doc, "全局快捷键默认是 Ctrl+Alt+槽位键；可在设置 → 全局快捷键逐项录制或清除。")
heading(doc, "路由速查", 2)
table(doc, ["目标", "主输出", "语音输出", "目标应用麦克风"], [
    ("自己听", "耳机/扬声器", "关闭", "—"),
    ("游戏/语音送音效", "耳机或 CABLE Input", "可选", "CABLE Output"),
    ("直播给 OBS", "任意", "CABLE Input", "OBS 音频输入 CABLE Output"),
    ("应用 A → 应用 B", "任意", "CABLE Input", "应用 B 的 CABLE Output"),
    ("系统声进会议", "另一副耳机", "CABLE Input", "会议软件的 CABLE Output"),
], widths=[4.2, 4.2, 3.8, 4.6])
heading(doc, "最后检查", 2)
for item in [
    "只保留一个音效、一个目标应用、一条 CABLE 进行最小验证",
    "确认 Auralis 语音输出为 CABLE Input",
    "确认目标应用麦克风为 CABLE Output",
    "确认没有打开“监听此设备”",
]:
    p = doc.add_paragraph()
    p.paragraph_format.left_indent = Cm(0.4)
    p.paragraph_format.space_after = Pt(3)
    run = p.add_run("□  ")
    set_run_font(run, size=11, color=BLACK, mono=True)
    run = p.add_run(item)
    set_run_font(run, size=10, color=DARK)

OUT.parent.mkdir(parents=True, exist_ok=True)
doc.save(OUT)
print(f"saved {OUT}")
