"""作り直し版(src/ui)の英数字のフォントを作る。

ゲームの画面の字は、モリサワの新丸ゴ M とみられる。Web で配るには契約が要るので、
英数字だけを、Helvetica 系の TeX Gyre Heros (GUST Font License。改変と配布ができる) から
作る。幅を詰め、線を太らせ、角を丸める。直線だけの大文字と、つなぎ目のある字 (n や G など) は、
線の中心を引き直して、同じ太さの線で組む。漢字とかなは入れない (M PLUS が受け持つ)。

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
from fontTools.svgLib.path import parse_path
from fontTools.ttLib import TTFont
from shapely import affinity
from shapely.geometry import LineString, Point, Polygon
from shapely.geometry.polygon import orient
from shapely.ops import unary_union

ROOT = Path(__file__).resolve().parent.parent
# フォントの中に書く名前。CSS では「latin」と呼ぶので、変えるのはここだけでよい
FAMILY = 'Aomaru'
STYLE = 'Medium'
UPM = 2048

# 1000 を 1 文字の高さとした寸法。ゲームの画面の数字に重ねて決めた
BOLD = 10.5  # 線の両側を太らせる量。縦の線が STEM と同じ太さになる
ROUND = 48  # 角の丸み。線の太さの半分に近いほど、端が半円になる
ROUND_DIGIT = 39  # 数字の丸み
STEM = 107  # 直線の大文字を組む線の太さ。ゲームの数字の線と同じ
STEM_LOWER = 100  # 小文字を組む線の太さ
THIN = 80  # 字と数字の線は、どこもこれより太くする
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


def soften(shape, most):
    """角を丸める。細い線 (/ や %) が消えたり切れたりする字は、丸みを減らす"""
    for r in range(most, 0, -1):
        core = shape.buffer(-r, quad_segs=24)
        kept = core.buffer(r, quad_segs=24)
        lost = shape.difference(kept.buffer(1)).area / shape.area
        # 削った芯がつながったままなら、つなぎ目は元の太さで残る
        if lost < 0.05 and form(core) == form(shape):
            return kept
    return shape


# つなぎ目のある字の、線の中心 (SVG のパス。y は上向き)。元の字はつなぎ目が線の 6 割ほどに
# 細く、太らせて丸めると、切れかかって見える。元の字にいちばん重なる線を計算で求めた
CENTERS = {
    'B': 'M356 376L116 376L116 686L360 686C446 686 506 627 506 531C506 435 445 376 356 376 '
    'M356 376C462 376 536 313 536 209C536 106 472 43 381 43L116 43L116 376',
    'G': 'M597 547C567 629 506 704 363 704C192 704 84 561 84 358C84 162 188 25 352 25C469 25 616 102 616 229 '
    'M417 344L616 344L616 60',
    'Q': 'M362 704C543 704 647 554 647 357C647 168 543 24 362 24C182 24 78 168 78 357C78 554 182 704 362 704 '
    'M483 129L627 4',
    'R': 'M129 43L129 686L413 686C518 686 559 604 559 521C559 439 518 357 413 357L129 357 '
    'M427 357C475 357 547 303 547 210C547 120 549 88 561 43',
    'a': 'M105 405C111 460 170 499 236 499C346 499 399 476 399 394L399 76C399 43 429 31 458 31 '
    'M399 341C399 296 359 272 204 254C123 240 79 210 79 135C79 61 127 25 192 25C331 25 399 89 399 175',
    'b': 'M90 45L90 690 M277 500C399 500 447 393 447 270C447 138 395 24 265 24C140 24 90 139 90 273C90 395 143 500 277 500',
    'd': 'M421 45L421 690 M239 500C359 500 421 403 421 260C421 119 358 24 236 24C122 24 64 122 64 266C64 406 123 500 239 500',
    'g': 'M239 499C367 499 415 378 415 258C415 141 368 23 243 23C115 23 66 140 66 257C66 377 114 499 239 499 '
    'M415 480L415 91C415 -98 381 -178 246 -178C137 -178 91 -129 91 -96',
    'h': 'M105 40L105 692 M105 303C105 409 156 500 298 500C360 500 412 472 412 396L412 40',
    'm': 'M106 40L106 485 M106 337C106 467 217 499 291 499C367 499 386 440 386 400L386 40 '
    'M386 337C386 467 498 499 572 499C648 499 667 440 667 400L667 40',
    'n': 'M105 40L105 485 M105 305C105 405 157 499 299 499C358 499 413 472 413 396L413 40',
    'p': 'M91 -180L91 480 M275 500C395 500 447 394 447 258C447 126 393 24 268 24C144 24 91 127 91 260C91 395 146 500 275 500',
    'q': 'M421 -180L421 480 M243 500C370 500 421 387 421 254C421 130 368 24 234 24C112 24 64 130 64 254C64 387 115 500 243 500',
    'r': 'M105 40L105 485 M105 311C105 444 224 493 264 493',
    'u': 'M409 40L409 485 M409 220C409 86 327 25 216 25C137 25 100 68 100 127L100 485',
    '@': 'M481 483C567 483 619 398 598 291C577 184 492 99 405 99C319 99 268 184 289 291C310 398 395 483 481 483 '
    'M645 464L560 169C544 115 608 94 630 94C742 94 846 225 846 368C846 560 673 702 489 702C248 702 70 488 70 258'
    'C70 50 254 -103 450 -103C528 -103 568 -90 618 -78',
}


def redrawn(char):
    """つなぎ目のある字を、線の中心から同じ太さで組む"""
    if char not in CENTERS:
        return None
    pen = Flatten(None)
    parse_path(CENTERS[char], pen)
    half = (STEM if char.isupper() else STEM_LOWER) / 2
    return unary_union([LineString(line).buffer(half, quad_segs=24) for line in pen.contours])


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

    def _endPath(self):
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
            most = ROUND_DIGIT if chr(code).isdigit() else ROUND
            shape = strokes(chr(code), shape.bounds) or redrawn(chr(code)) or soften(shape, most)
        if form(shape) != before:
            print(f'注意: 「{chr(code)}」の部分か穴の数が変わった')
        if chr(code).isalnum() and form(shape.buffer(-THIN / 2)) != form(shape):
            print(f'注意: 「{chr(code)}」に細い所がある')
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
            'Changes: rounded corners, straight capitals and letters with joins redrawn with round strokes, heavier strokes, narrower width, new digit spacing, redrawn period, comma, colon, semicolon and slash, '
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
