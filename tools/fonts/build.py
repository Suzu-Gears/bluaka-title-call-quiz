# 画面のフォントを作る。npm run build の中で、生徒データをそろえた後に動く。
#
# 本文は Kosugi Maru。ゲームの字に寄せて、次のように直す。
#   - 全部の字の線を、少し太くする
#   - かなを少し大きくする（送り幅は変えないので、字の間が詰まる）
#   - 縦向きの濁点を、斜めにする
# 英数字は aomaru が先に使われる。
#
# 2 種類に分ける。
#   core   かな・英数・記号と、今のデータと UI で使う漢字。最初に読む。
#   blocks 全部の字を、Unicode の順に 512 字分ずつ区切ったもの。core に無い字が
#          画面に出たときだけ読む。core と重なる字も入れる。新しい生徒が増えても
#          中身が変わらず、端末が取り直さずに済む。
#
# できたファイルは Git に入れない。
import hashlib
import io
import json
import math
import re
import shutil
import unicodedata
from pathlib import Path
from typing import Iterable, Tuple

from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPointPen
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parent.parent.parent
PACKAGE = ROOT / 'node_modules/@fontsource/kosugi-maru'
CORE_DIR = ROOT / 'src/ui/fonts'
BLOCKS_DIR = ROOT / 'public/fonts'
BLOCK = 512
FAMILY = 'Kosugi Maru'
# 元のフォントから引き継ぐ、著作権とライセンスの表示
NAMES = (
    ('copyright', 0),
    ('version', 5),
    ('trademark', 7),
    ('licenseDescription', 13),
    ('licenseInfoURL', 14),
)

# 長さはすべて、1 文字の幅を 1 とした比
GROW = 0.0042  # 線の片側に足す太さ
KANA_SCALE = 1.06
KANA_CENTER = (0.5, 0.38)
SMALL_KANA = set('ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮヵヶ')
SMALL_KANA_RISE = 0.0025  # 下端を揃えて大きくし、太らせた分だけ上げる
DAKUTEN_SCALE = 0.95  # かなと一緒に大きくなる分を戻す
DAKUTEN_TILT = math.radians(20)
# 斜めにすると字の本体に触れるものは、(右, 上) へずらす
DAKUTEN_SHIFT = {
    **dict.fromkeys('げヂ', (0.012, 0.0)),
    **dict.fromkeys('ぎずグブ', (0.0, 0.008)),
}

# 日本語の画面にいつ出てもおかしくない字。漢字は使っているものだけを足す
BASIC = [
    (0x0020, 0x00FF),  # 英数字と記号
    (0x2010, 0x203B),  # ダッシュ、引用符、…、※
    (0x2190, 0x2193),  # 矢印
    (0x25A0, 0x266F),  # ■●★♪
    (0x3000, 0x30FF),  # 句読点、括弧、かな
    (0xFF01, 0xFF9F),  # 全角の英数字、半角カナ
]

# 直したことを、フォントの中にも書いておく（Apache License 2.0 の 4 条）
NOTE = (
    'Modified from Kosugi Maru: heavier strokes, larger kana, slanted voicing marks.'
)

FIXED_TIME = 3_850_070_400  # 2026-01-01。フォントの時刻は 1904 年から数える

Point = Tuple[float, float]


class Contour:
    """字の輪郭 1 本。flags は、曲線が通る点なら 1、曲げるための点なら 0。"""

    def __init__(self, points: list[Point], flags: list[int]):
        self.points = points
        self.flags = flags

    def box(self) -> tuple[float, float, float, float]:
        xs, ys = zip(*self.points)
        return min(xs), min(ys), max(xs), max(ys)

    def area(self) -> float:
        shifted = self.points[1:] + self.points[:1]
        return abs(sum(a * d - b * c for (a, b), (c, d) in zip(self.points, shifted))) / 2

    def turned(self, center: Point, scale: float, angle: float = 0.0, dx=0.0, dy=0.0):
        cos, sin = math.cos(angle) * scale, math.sin(angle) * scale
        cx, cy = center
        points = [
            (
                cx + (x - cx) * cos - (y - cy) * sin + dx,
                cy + (x - cx) * sin + (y - cy) * cos + dy,
            )
            for x, y in self.points
        ]
        return Contour(points, self.flags)

    def grown(self, size: float):
        """外側へ size だけ広げる。穴は逆回りなので、同じ式で狭くなる。"""
        kept = [
            i for i, point in enumerate(self.points) if point != self.points[i - 1]
        ]
        points = [self.points[i] for i in kept]
        sides = []
        for (x0, y0), (x1, y1) in zip(points, points[1:] + points[:1]):
            length = math.hypot(x1 - x0, y1 - y0)
            sides.append(((x1 - x0) / length, (y1 - y0) / length))
        out = []
        for i, (x, y) in enumerate(points):
            (ax, ay), (bx, by) = sides[i - 1], sides[i]
            # 鋭い角で遠くへ飛び出さないように、伸びる長さを抑える
            reach = size / max(1 + ax * bx + ay * by, 0.5)
            out.append((x - (ay + by) * reach, y + (ax + bx) * reach))
        return Contour(out, [self.flags[i] for i in kept])


class Glyph:
    def __init__(self, contours: list[Contour], width: int):
        self.contours = contours
        self.width = width


class Source:
    """元のフォント。1 em の大きさと、字ごとの輪郭を持つ。"""

    def __init__(self):
        self.glyphs: dict[int, Glyph] = {}
        # 「japanese」のファイルには一部の字しか無い。番号の付いたファイルも全部読む
        for path in sorted((PACKAGE / 'files').glob('*-400-normal.woff2')):
            font = TTFont(str(path))
            self.em = font['head'].unitsPerEm
            self.names = {
                key: font['name'].getDebugName(number) or ''
                for key, number in NAMES
            }
            table = font['glyf']
            for code, name in font.getBestCmap().items():
                if code in self.glyphs:
                    continue
                points, ends, flags = table[name].getCoordinates(table)
                contours, start = [], 0
                for end in ends:
                    contours.append(
                        Contour(
                            list(points[start : end + 1]),
                            [flag & 1 for flag in flags[start : end + 1]],
                        )
                    )
                    start = end + 1
                self.glyphs[code] = Glyph(contours, font['hmtx'][name][0])
        if not self.glyphs:
            raise SystemExit(f'{PACKAGE} にフォントがありません。npm ci を実行してください')


def tilt_dakuten(char: str, contours: list[Contour], em: int) -> list[Contour]:
    """縦向きの濁点を、斜めにする。"""
    if unicodedata.normalize('NFD', char)[1:] != '\u3099':
        return contours

    # 濁点は、小さい輪郭のうち、一番右上にある 2 本
    def corner(contour: Contour) -> float:
        x0, y0, x1, y1 = contour.box()
        return x0 + x1 + y0 + y1

    small = [c for c in contours if c.area() < (em * 0.17) ** 2]
    marks = sorted(sorted(small, key=corner)[-2:], key=lambda c: c.box()[0])
    if len(marks) < 2:
        raise SystemExit(f'「{char}」の濁点が見つかりません')
    rest = [c for c in contours if c not in marks]
    dx, dy = DAKUTEN_SHIFT.get(char, (0.0, 0.0))
    for mark in marks:
        x0, y0, x1, y1 = mark.box()
        center = ((x0 + x1) / 2, (y0 + y1) / 2)
        rest.append(
            mark.turned(center, DAKUTEN_SCALE, DAKUTEN_TILT, dx=dx * em, dy=dy * em)
        )
    return rest


def adjust(code: int, glyph: Glyph, em: int) -> Glyph:
    char, contours = chr(code), glyph.contours
    if contours and 0x3041 <= code <= 0x30FE and char != '・':
        contours = tilt_dakuten(char, contours, em)
        center, rise = (KANA_CENTER[0] * em, KANA_CENTER[1] * em), 0.0
        if char in SMALL_KANA:
            boxes = [contour.box() for contour in contours]
            left, right = min(b[0] for b in boxes), max(b[2] for b in boxes)
            center = ((left + right) / 2, min(b[1] for b in boxes))
            rise = SMALL_KANA_RISE * em
        contours = [c.turned(center, KANA_SCALE, dy=rise) for c in contours]
    return Glyph([contour.grown(GROW * em) for contour in contours], glyph.width)


def draw(glyph: Glyph):
    pen = TTGlyphPointPen(None)
    for contour in glyph.contours:
        pen.beginPath()
        for (x, y), on_curve in zip(contour.points, contour.flags):
            pen.addPoint((round(x), round(y)), 'line' if on_curve else None)
        pen.endPath()
    return pen.glyph()


def make_font(em: int, names: dict[str, str], glyphs: dict[int, Glyph]) -> bytes:
    glyph_names = {code: f'u{code:04X}' for code in sorted(glyphs)}
    outlines = {'.notdef': TTGlyphPointPen(None).glyph()}
    outlines.update((glyph_names[code], draw(glyphs[code])) for code in glyph_names)
    builder = FontBuilder(em, isTTF=True)
    builder.setupGlyphOrder(list(outlines))
    builder.setupCharacterMap(glyph_names)
    builder.setupGlyf(outlines)
    builder.setupHorizontalMetrics(
        {
            '.notdef': (em, 0),
            **{
                name: (glyphs[code].width, getattr(outlines[name], 'xMin', 0))
                for code, name in glyph_names.items()
            },
        }
    )
    # 字の上下の余白を aomaru と揃える。違うと、混ざった行だけ高さが変わり、
    # 字の背景に引く線の位置もずれる
    ascent, descent = round(em * 0.88), round(em * 0.12)
    builder.setupHorizontalHeader(ascent=ascent, descent=-descent)
    builder.setupOS2(
        sTypoAscender=ascent,
        sTypoDescender=-descent,
        sTypoLineGap=0,
        usWinAscent=ascent,
        usWinDescent=descent,
    )
    builder.setupNameTable(
        {**names, 'familyName': FAMILY, 'styleName': 'Regular'}
    )
    builder.setupPost(keepGlyphNames=False)
    # 作った時刻は入れず、いつも同じにする。入れると、字が同じでもビルドのたびに中身が変わる
    builder.updateHead(created=FIXED_TIME, modified=FIXED_TIME)
    builder.font.recalcTimestamp = False
    builder.font.flavor = 'woff2'
    out = io.BytesIO()
    builder.save(out)
    return out.getvalue()


def strings_in(node) -> list[str]:
    if isinstance(node, str):
        return [node]
    if isinstance(node, dict):
        node = list(node.values())
    if isinstance(node, list):
        return [text for item in node for text in strings_in(item)]
    return []


def data_strings() -> list[str]:
    path = ROOT / 'public/data/catalog.json'
    if not path.exists():
        raise SystemExit(f'{path} がありません。先に npm run data:build を実行してください')
    return strings_in(json.loads(path.read_text(encoding='utf-8')))


def screen_text() -> str:
    """画面のコードから、コメントと試験を除いた文字列。"""
    text = (ROOT / 'index.html').read_text(encoding='utf-8')
    # src/parts は開発用の部品一覧で、公開する画面には出ない
    for path in sorted((ROOT / 'src').rglob('*')):
        if 'parts' in path.parts:
            continue
        if path.suffix in {'.ts', '.tsx'} and '.test.' not in path.name:
            source = path.read_text(encoding='utf-8')
            source = re.sub(r'/\*.*?\*/', '', source, flags=re.S)
            text += re.sub(r'(?m)(^|\s)//.*$', '', source)
    return text


def report_missing(strings: list[str], known: set[int]) -> None:
    """フォントに無い字を知らせる。端末のフォントで出るので、止めない。"""
    found: dict[str, set[str]] = {}
    for text in strings:
        for char in text:
            if ord(char) not in known and unicodedata.category(char)[0] == 'L':
                found.setdefault(char, set()).add(text)
    if not found:
        print('生徒データの字は、すべてフォントにあります')
    for char, texts in sorted(found.items()):
        print(f'フォントに無い字「{char}」: {"、".join(sorted(texts))}（端末のフォントで出ます）')


def unicode_range(codes: Iterable[int]) -> str:
    ranges: list[list[int]] = []
    for code in sorted(codes):
        if ranges and code == ranges[-1][1] + 1:
            ranges[-1][1] = code
        else:
            ranges.append([code, code])
    return ', '.join(f'U+{a:X}' if a == b else f'U+{a:X}-{b:X}' for a, b in ranges)


def font_face(url: str, codes: Iterable[int]) -> str:
    return (
        '@font-face {\n'
        f"  font-family: '{FAMILY}';\n"
        '  font-display: swap;\n'
        f"  src: url('{url}') format('woff2');\n"
        f'  unicode-range: {unicode_range(codes)};\n'
        '}\n'
    )


def main() -> None:
    kosugi = Source()
    body = {code: adjust(code, glyph, kosugi.em) for code, glyph in kosugi.glyphs.items()}

    data = data_strings()
    report_missing(data, body.keys())
    used = set(map(ord, ''.join(data) + screen_text()))
    basic = {code for first, last in BASIC for code in range(first, last + 1)}
    core = (basic | used) & body.keys()

    shutil.rmtree(CORE_DIR, ignore_errors=True)
    shutil.rmtree(BLOCKS_DIR, ignore_errors=True)
    CORE_DIR.mkdir(parents=True)
    BLOCKS_DIR.mkdir(parents=True)
    shutil.copy(PACKAGE / 'LICENSE', BLOCKS_DIR / 'kosugi-maru-LICENSE.txt')

    css = ['/* tools/fonts/build.py が作る。手で直さない。 */\n']
    names = {**kosugi.names, 'description': NOTE}
    total = 0
    starts = sorted({code // BLOCK * BLOCK for code in body})
    for start in starts:
        codes = range(start, start + BLOCK)
        block = {code: body[code] for code in codes if code in body}
        font = make_font(kosugi.em, names, block)
        total += len(font)
        # 端末は一度保存したものを取り直さないので、中身が変われば名前も変える
        file = f'kosugi-maru-{start:x}-{hashlib.sha256(font).hexdigest()[:8]}.woff2'
        (BLOCKS_DIR / file).write_bytes(font)
        # 範囲は広く取る。画面で使うのにフォントに無い字だけは、読みに行かないように除く
        css.append(font_face(f'/fonts/{file}', set(codes) - (used - body.keys())))
    print(f'残りの字: {len(body)} 字, {len(starts)} 個, 計 {total:,} bytes')

    # 範囲が重なる字は、後に書いた方が使われる。最初に読む分を必ず最後に置く
    font = make_font(kosugi.em, names, {code: body[code] for code in core})
    (CORE_DIR / 'kosugi-maru.woff2').write_bytes(font)
    css.append(font_face('./kosugi-maru.woff2', core))
    print(f'最初に読む分: {len(core)} 字, {len(font):,} bytes')
    (CORE_DIR / 'fonts.css').write_text('\n'.join(css), encoding='utf-8')

    # 2.x の画面が読む。まだ更新していない端末のために配る
    old = {code: kosugi.glyphs[code] for code in core}
    (BLOCKS_DIR / 'kosugi-maru-core.woff2').write_bytes(
        make_font(kosugi.em, kosugi.names, old)
    )


if __name__ == '__main__':
    main()
