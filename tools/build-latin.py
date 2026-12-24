"""作り直し版(src/ui)の英数字のフォントを作る。

ゲームの画面の字は、モリサワの新丸ゴ M とみられる。Web で配るには契約が要るので、
英数字だけを、Helvetica 系の TeX Gyre Heros (GUST Font License。改変と配布ができる) から
作る。幅を詰め、線を太らせ、角を丸める。漢字とかなは入れない (M PLUS が受け持つ)。

元は、周回数計算 (bluaka_event_solver2) の同じ名前の道具。あちらは Kosugi Maru と並べる
ので線が細い (0.096)。こちらは、ゲームの数字と M PLUS Medium に合わせて 0.107 にする。

実行:
  pip install fonttools brotli shapely
  # https://ctan.org/pkg/tex-gyre-heros から texgyreheros-regular.otf を取ってくる
  python tools/build-latin.py texgyreheros-regular.otf
"""

import sys
from pathlib import Path

from fontTools.fontBuilder import FontBuilder
from fontTools.pens.basePen import BasePen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont
from shapely import affinity
from shapely.geometry import LineString, Point, Polygon
from shapely.geometry.polygon import orient
from shapely.ops import unary_union

ROOT = Path(__file__).resolve().parent.parent
# フォントの中に書く名前。CSS では「latin」と呼ぶので、変えるのはここだけでよい
FAMILY = 'Solver Round'
STYLE = 'Medium'
UPM = 2048

# 1000 を 1 文字の高さとした寸法。ゲームの画面の数字に重ねて決めた
BOLD = 10.5  # 線の両側を太らせる量。縦の線が STEM と同じ太さになる
ROUND = (48, 41)  # 角の丸み。つなぎ目が切れない範囲で大きい方から選ぶ。線の太さの半分に近いほど端が半円になる
ROUND_DIGIT = 39  # 数字の丸み。3 や 5 の細いつなぎ目に段ができない大きさ
SMOOTH = 28  # つなぎ目の段をならす大きさ。大きすぎると、a や e の端の丸みまで埋まる
STEM = 107  # 直線の大文字を組む線の太さ。ゲームの数字の線と同じ
WIDTH = 0.93  # 幅
DIGIT = 510  # 数字の字送り
COMMA = 225  # コンマなど点の字送り
DOT = 69  # 点の半径
SLASH = 390  # 「/」の字送り。ゲームの 34/240 で測った。元の字より寝ていて、線は細い
SLASH_STEM = 68

CHARS = [*range(0x20, 0x7F), 0xD7, 0xF7, 0xB1, 0x2212, 0x2013, 0x2018, 0x2019, 0x201C, 0x201D]


def parts(shape):
    if shape.is_empty:
        return []
    return [shape] if shape.geom_type == 'Polygon' else list(shape.geoms)


def form(shape):
    """部分の数と穴の数。丸めたあとも変わらないはず"""
    return len(parts(shape)), sum(len(p.interiors) for p in parts(shape))


def rounded(shape, erode):
    """角を丸める。細いつなぎ目 (n の肩、a の丸など) が切れたら、そこだけ削る量を減らしてつなぐ"""

    def opened(r):
        return shape.buffer(-r, quad_segs=24).buffer(r, quad_segs=24)

    want = form(shape)
    result = opened(erode)
    for r in range(erode - 1, 0, -1):
        if form(result) == want:
            break
        for piece in parts(opened(r).difference(result)):
            joined = result.union(piece.buffer(0.5))
            now, then = form(result), form(joined)
            # 部分がつながるか、開いた丸が閉じる切れ端だけを戻す
            if then[0] < now[0] or (then[0] == now[0] and now[1] < then[1] <= want[1]):
                result = joined
    # 戻した切れ端との境目に残る段を、元の形からはみ出さない範囲で埋める
    filled = result.buffer(SMOOTH, quad_segs=24).buffer(-SMOOTH, quad_segs=24)
    return filled.intersection(shape).union(result)


def soften(shape, most, least):
    """つなぎ目が切れない、いちばん大きな丸みで角を丸める。細い線 (/ や %) は、消えない所まで丸みを減らす"""
    for r in range(most, 0, -1):
        kept = shape.buffer(-r, quad_segs=24).buffer(r, quad_segs=24)
        lost = shape.difference(kept.buffer(1)).area / shape.area
        if lost < 0.05 and (form(kept) == form(shape) or r <= least):
            return rounded(shape, r)
    return shape


def strokes(char, box):
    """直線だけの大文字は、端も角も丸い線で組む (ゲームの MIN / MAX の角は、削って丸めるより丸い)"""
    half = STEM / 2
    l, b, r, t = box[0] + half, box[1] + half, box[2] - half, box[3] - half
    m, h = (l + r) / 2, t - b
    y = lambda k: b + h * k
    lines = {
        'A': [[(l, b), (m - 9, t), (m + 9, t), (r, b)], [(l + (m - l) * 0.3, y(0.3)), (r - (r - m) * 0.3, y(0.3))]],
        'E': [[(r, t), (l, t), (l, b), (r, b)], [(l, y(0.53)), (r - 18, y(0.53))]],
        'F': [[(r, t), (l, t), (l, b)], [(l, y(0.5)), (r - 30, y(0.5))]],
        'H': [[(l, b), (l, t)], [(r, b), (r, t)], [(l, y(0.52)), (r, y(0.52))]],
        'I': [[(m, b), (m, t)]],
        'K': [[(l, b), (l, t)], [(r - 8, t), (l, y(0.36))], [(l + (r - 8 - l) * 0.34, y(0.36 + 0.64 * 0.34)), (r, b)]],
        'L': [[(l, t), (l, b), (r, b)]],
        'M': [[(l, b), (l, t), (l + 22, t), (m - 11, b), (m + 11, b), (r - 22, t), (r, t), (r, b)]],
        'N': [[(l, b), (l, t), (l + 24, t), (r - 24, b), (r, b), (r, t)]],
        'T': [[(l, t), (r, t)], [(m, t), (m, b)]],
        'V': [[(l, t), (m - 9, b), (m + 9, b), (r, t)]],
        'W': [[(l, t), (l + (r - l) * 0.255, b), (m, t), (r - (r - l) * 0.255, b), (r, t)]],
        'X': [[(l, b), (r, t)], [(l, t), (r, b)]],
        'Y': [[(l, t), (m, y(0.42)), (r, t)], [(m, y(0.42)), (m, b)]],
        'Z': [[(l, t), (r, t), (l, b), (r, b)]],
    }.get(char)
    return lines and unary_union([LineString(line).buffer(half, quad_segs=24) for line in lines])


def dot(x, y):
    return Point(x, y).buffer(DOT, quad_segs=24)


def tail(x):
    """コンマの尾。ゲームのコンマは丸い点から左下へ短く払う"""
    curve = [(x + 32, 48), (x + 28, -8), (x + 8, -44), (x - 16, -64)]
    return unary_union([LineString(curve[i : i + 2]).buffer(32 - 3 * i, quad_segs=12) for i in range(3)])


def mark(char):
    """点は丸で描く"""
    x = COMMA / 2
    return {
        '.': lambda: dot(x, 62),
        ',': lambda: unary_union([dot(x, 62), tail(x)]),
        ':': lambda: unary_union([dot(x, 62), dot(x, 440)]),
        ';': lambda: unary_union([dot(x, 62), tail(x), dot(x, 440)]),
    }.get(char)


def slash():
    """「/」は、数字と同じ高さで斜めに引く"""
    half = SLASH_STEM / 2
    ends = [(8 + half, half - 20), (SLASH - 8 - half, 714 - half)]
    return LineString(ends).buffer(half, quad_segs=24)


class Flatten(BasePen):
    """曲線を細かい折れ線にする"""

    STEPS = 24

    def __init__(self, glyphs):
        super().__init__(glyphs)
        self.contours = []

    def _moveTo(self, p):
        self.contours.append([p])

    def _lineTo(self, p):
        self.contours[-1].append(p)

    def _curveToOne(self, a, b, c):
        p = self._getCurrentPoint()
        for i in range(1, self.STEPS + 1):
            t = i / self.STEPS
            u = 1 - t
            self.contours[-1].append(
                tuple(
                    u**3 * p[k] + 3 * u * u * t * a[k] + 3 * u * t * t * b[k] + t**3 * c[k]
                    for k in (0, 1)
                )
            )

    def _closePath(self):
        pass


def shape_of(contours):
    """外と穴を、囲む向きで分けて 1 つの図形にする"""
    polys = [Polygon(c).buffer(0) for c in contours if len(c) > 2]
    signs = [Polygon(c).exterior.is_ccw for c in contours if len(c) > 2]
    if not polys:
        return Polygon()
    outer = signs[max(range(len(polys)), key=lambda i: polys[i].area)]
    solid = unary_union([p for p, s in zip(polys, signs) if s == outer])
    holes = [p for p, s in zip(polys, signs) if s != outer]
    return solid.difference(unary_union(holes)) if holes else solid


def draw(shape, pen):
    for part in parts(shape):
        part = orient(part, sign=-1.0)
        for ring in [part.exterior, *part.interiors]:
            points = [(round(x), round(y)) for x, y in ring.coords[:-1]]
            pen.moveTo(points[0])
            for point in points[1:]:
                pen.lineTo(point)
            pen.closePath()


def build(source: Path, out: Path) -> None:
    src = TTFont(source)
    glyphs = src.getGlyphSet()
    cmap = src.getBestCmap()
    k = UPM / 1000
    order, table, metrics, chars = ['.notdef'], {'.notdef': TTGlyphPen(None).glyph()}, {'.notdef': (UPM // 2, 0)}, {}
    for code in CHARS:
        if code not in cmap:
            raise SystemExit(f'元のフォントに無い字: U+{code:04X}')
        name = cmap[code]
        pen = Flatten(glyphs)
        glyphs[name].draw(pen)
        # 先に幅を詰めてから丸める (丸みがつぶれないように)
        shape = affinity.scale(shape_of(pen.contours), WIDTH, 1, origin=(0, 0))
        before = form(shape)
        shape = shape.buffer(BOLD, join_style='mitre', mitre_limit=3)
        if not shape.is_empty:
            limits = (ROUND_DIGIT, ROUND_DIGIT) if chr(code).isdigit() else ROUND
            shape = strokes(chr(code), shape.bounds) or soften(shape, *limits)
        if form(shape) != before:
            print(f'注意: 「{chr(code)}」の部分か穴の数が変わった')
        advance = glyphs[name].width * WIDTH
        if chr(code) in 'AVWXY':
            # 斜めの線の端が丸く張り出す分、隣の字との間を空ける
            shape = affinity.translate(shape, 12, 0)
            advance += 24
        if chr(code).isdigit():
            # ゲームで測った字送りの中央に置き直す
            shape = affinity.translate(shape, (DIGIT - advance) / 2, 0)
            advance = DIGIT
        if mark(chr(code)):
            shape, advance = mark(chr(code))(), COMMA
        if chr(code) == '/':
            shape, advance = slash(), SLASH
        shape = affinity.scale(shape, k, k, origin=(0, 0)).simplify(0.9)
        tt = TTGlyphPen(None)
        if not shape.is_empty:
            draw(shape, tt)
        glyph = f'u{code:04X}'
        order.append(glyph)
        table[glyph] = tt.glyph()
        metrics[glyph] = (round(advance * k), 0)
        chars[code] = glyph

    fb = FontBuilder(UPM, isTTF=True)
    fb.setupGlyphOrder(order)
    fb.setupCharacterMap(chars)
    fb.setupGlyf(table)
    fb.setupHorizontalMetrics({g: (w, table[g].xMin if hasattr(table[g], 'xMin') else 0) for g, (w, _) in metrics.items()})
    # 混ぜた行の高さが変わらないよう、上下の余白は build-fonts.py と同じ割合にする
    ascent, descent = round(UPM * 0.88), round(UPM * 0.12)
    fb.setupHorizontalHeader(ascent=ascent, descent=-descent)
    fb.setupOS2(usWeightClass=500, sTypoAscender=ascent, sTypoDescender=-descent, sTypoLineGap=0, usWinAscent=ascent, usWinDescent=descent, sCapHeight=round(729 * k), sxHeight=round(524 * k))
    fb.setupNameTable(
        {
            'familyName': FAMILY,
            'styleName': STYLE,
            'copyright': 'Copyright 2006, 2009 for TeX Gyre extensions by B. Jackowski and J.M. Nowacki (on behalf of TeX users groups). '
            f'{FAMILY} is a modified version of TeX Gyre Heros Regular 2.004, which is based on URW Nimbus Sans L.',
            'description': 'The unmodified original is available at https://ctan.org/pkg/tex-gyre-heros. '
            'Changes: rounded corners, straight capitals redrawn with round strokes, heavier strokes, narrower width, new digit spacing, redrawn period, comma, colon, semicolon and slash, '
            'reduced to 104 characters, vertical metrics matched to M PLUS Rounded 1c, converted to TrueType outlines. Not maintained by the original authors.',
            'licenseDescription': 'GUST Font License (LPPL 1.3c or later).',
            'licenseInfoURL': 'https://www.gust.org.pl/projects/e-foundry/licenses/GUST-FONT-LICENSE.txt',
        }
    )
    fb.setupPost()
    # 作った時刻を入れない。入れると、字が同じでもファイルが変わる
    fb.font['head'].created = src['head'].created
    fb.font['head'].modified = src['head'].modified
    fb.font.recalcTimestamp = False
    fb.font.flavor = 'woff2'
    fb.save(out)
    print(f'{out}: {len(CHARS)} 字, {out.stat().st_size:,} bytes')


if __name__ == '__main__':
    if len(sys.argv) < 2:
        raise SystemExit(__doc__)
    build(Path(sys.argv[1]), Path(sys.argv[2]) if len(sys.argv) > 2 else ROOT / 'src/ui/fonts/latin.woff2')
