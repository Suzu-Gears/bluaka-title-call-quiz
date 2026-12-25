# 画面のフォントを作る。
#
# M PLUS Rounded 1c Medium を 2 種類に分ける。
#   1. core   かな・英数・記号と、今のデータと UI で使う漢字。最初に読む。
#   2. blocks 全部の字を、Unicode の順に 512 字分ずつ区切ったもの。core に無い
#             字が画面に出たときだけ、その区切りを読む。core と重なる字も入れる。
#             端末は一度保存した区切りを取り直さないので、core を作り直しても
#             中身が変わらないようにするため。
# M PLUS に無い漢字（「嶌」など）は、Kosugi Maru から同じ区切りで補う。
#
# 新しい生徒の名前や、利用者が打った字が core に無くても表示が欠けないので、
# フォントを毎回のビルドで作り直す必要はない。core に入っていない字が増えたら、
# 読み込みを減らすために作り直してよい。
#
# 実行:
#   npm run data:build   # public/data/catalog.json を最新にする
#   pip install fonttools brotli
#   curl -LO https://raw.githubusercontent.com/google/fonts/main/ofl/mplusrounded1c/MPLUSRounded1c-Medium.ttf
#   python tools/build-fonts.py MPLUSRounded1c-Medium.ttf
import io
import json
import re
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parent.parent
KOSUGI = (
    ROOT
    / 'node_modules/@fontsource/kosugi-maru/files/kosugi-maru-japanese-400-normal.woff2'
)
CORE_DIR = ROOT / 'src/ui/fonts'
BLOCKS_DIR = ROOT / 'public/fonts'
BLOCK = 512

# 日本語の画面にいつ出てもおかしくない字。漢字は使っているものだけを足す
BASIC = [
    (0x0020, 0x00FF),  # 英数字と記号
    (0x2010, 0x203B),  # ダッシュ、引用符、…、※
    (0x2190, 0x2193),  # 矢印
    (0x25A0, 0x266F),  # ■●★♪
    (0x3000, 0x30FF),  # 句読点、括弧、かな
    (0xFF01, 0xFF9F),  # 全角の英数字、半角カナ
]


def strings_in(node) -> str:
    if isinstance(node, str):
        return node
    if isinstance(node, dict):
        node = list(node.values())
    if isinstance(node, list):
        return ''.join(strings_in(item) for item in node)
    return ''


def used_chars() -> set[int]:
    text = strings_in(
        json.loads((ROOT / 'public/data/catalog.json').read_text(encoding='utf-8'))
    )
    text += (ROOT / 'index.html').read_text(encoding='utf-8')
    # src/parts は開発用の部品一覧で、公開する画面には出ない
    for path in sorted((ROOT / 'src').rglob('*')):
        if 'parts' in path.parts:
            continue
        if path.suffix in {'.ts', '.tsx'} and '.test.' not in path.name:
            source = path.read_text(encoding='utf-8')
            # コメントの漢字は画面に出ない
            source = re.sub(r'/\*.*?\*/', '', source, flags=re.S)
            source = re.sub(r'(?m)(^|\s)//.*$', '', source)
            text += source
    return {ord(char) for char in text}


def unpacked(path: Path) -> bytes:
    """woff2 の展開は遅いので、1 回だけ済ませて使い回す。"""
    # 作り直した時刻を入れない。入れると、字が同じでも全ファイルが変わる
    font = TTFont(str(path), recalcTimestamp=False)
    font.flavor = None
    # 字の上下の余白を 2 つのフォントで揃える。違うと、混ざった行だけ高さが変わり、
    # 字の背景に引く線の位置もずれる
    em = font['head'].unitsPerEm
    ascent, descent = round(em * 0.88), round(em * 0.12)
    hhea, os2 = font['hhea'], font['OS/2']
    hhea.ascent, hhea.descent, hhea.lineGap = ascent, -descent, 0
    os2.sTypoAscender, os2.sTypoDescender, os2.sTypoLineGap = ascent, -descent, 0
    os2.usWinAscent, os2.usWinDescent = ascent, descent
    out = io.BytesIO()
    font.save(out)
    return out.getvalue()


def make_subset(source: bytes, codes: set[int]) -> bytes:
    options = subset.Options()
    options.flavor = 'woff2'
    options.hinting = False
    options.layout_features = ['*']
    font = subset.load_font(io.BytesIO(source), options)
    subsetter = subset.Subsetter(options)
    subsetter.populate(unicodes=codes)
    subsetter.subset(font)
    font.flavor = 'woff2'
    out = io.BytesIO()
    font.save(out)
    return out.getvalue()


def unicode_range(codes: set[int]) -> str:
    ranges: list[list[int]] = []
    for code in sorted(codes):
        if ranges and code == ranges[-1][1] + 1:
            ranges[-1][1] = code
        else:
            ranges.append([code, code])
    return ', '.join(
        f'U+{a:X}' if a == b else f'U+{a:X}-{b:X}' for a, b in ranges
    )


def font_face(family: str, url: str, codes: str) -> str:
    return (
        '@font-face {\n'
        f"  font-family: '{family}';\n"
        '  font-display: swap;\n'
        f"  src: url('{url}') format('woff2');\n"
        f'  unicode-range: {codes};\n'
        '}\n'
    )


def write_blocks(
    pool: ProcessPoolExecutor, source: bytes, family: str, folder: str, codes: set[int]
) -> list[str]:
    """512 字分ずつのフォントを書き出し、広く取った範囲の @font-face を返す。"""
    out = BLOCKS_DIR / folder
    out.mkdir(parents=True, exist_ok=True)
    for old in out.glob('*.woff2'):
        old.unlink()

    blocks: dict[int, set[int]] = {}
    for code in codes:
        blocks.setdefault(code // BLOCK * BLOCK, set()).add(code)
    starts = sorted(blocks)
    fonts = list(pool.map(make_subset, [source] * len(starts), map(blocks.get, starts)))

    for start, data in zip(starts, fonts):
        (out / f'{start:x}.woff2').write_bytes(data)
    sizes = [len(data) for data in fonts]
    print(
        f'{folder}: {len(codes)} 字, {len(sizes)} 個, '
        f'1 個 {min(sizes):,}〜{max(sizes):,} bytes, 計 {sum(sizes):,} bytes'
    )
    return [
        font_face(
            family,
            f'/fonts/{folder}/{start:x}.woff2',
            f'U+{start:X}-{start + BLOCK - 1:X}',
        )
        for start in starts
    ]


def main() -> None:
    mplus = Path(sys.argv[1])
    available = set(TTFont(str(mplus)).getBestCmap())
    used = used_chars()
    basic = {code for first, last in BASIC for code in range(first, last + 1)}
    core = available & (basic | used)
    extra = set(TTFont(str(KOSUGI)).getBestCmap()) - available
    print('M PLUS に無く、今のデータと UI で使う字:', ''.join(map(chr, sorted(used & extra))))

    source = unpacked(mplus)
    with ProcessPoolExecutor(max_workers=6) as pool:
        core_job = pool.submit(make_subset, source, core)
        blocks = write_blocks(
            pool, source, 'M PLUS Rounded 1c', 'mplus-rounded', available
        )
        kosugi = write_blocks(
            pool, unpacked(KOSUGI), 'Kosugi Maru', 'kosugi-maru', extra
        )
        core_data = core_job.result()

    CORE_DIR.mkdir(parents=True, exist_ok=True)
    core_file = CORE_DIR / 'mplus-rounded-core.woff2'
    core_file.write_bytes(core_data)
    print(f'core: {len(core)} 字, {len(core_data):,} bytes')

    css = [
        '/* tools/build-fonts.py が作る。手で直さない。 */\n',
        '/* M PLUS に無い字 */\n',
        *kosugi,
        '/* 全部の字。core に無い字が出たときだけ読む */\n',
        *blocks,
        # 範囲が重なる字は、後に書いた方が使われる。core を必ず最後に置く
        '/* 最初に読む分 */\n',
        font_face('M PLUS Rounded 1c', './mplus-rounded-core.woff2', unicode_range(core)),
    ]
    (CORE_DIR / 'fonts.css').write_text('\n'.join(css), encoding='utf-8')


if __name__ == '__main__':
    main()
