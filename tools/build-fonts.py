# 作り直し版(src/ui)の書体を作る。
#
# Kosugi Maru を 2 種類に分ける。
#   1. core   かな・英数・記号と、今のデータと UI で使う漢字。最初に読む。
#   2. rest   残りの漢字。Unicode の順に 512 字分ずつ区切り、その区切りの字が
#             画面に出たときだけ読む。
#
# rest が全部の漢字を持つので、新しい生徒の名前や、利用者が打った字が core に
# 無くても表示が欠けない。書体を毎回のビルドで作り直す必要もない。
# core に入っていない字が増えたら、読み込みを減らすために作り直してよい。
#
# 実行:
#   npm run local-cache:fetch   # public/data/final.json を最新にする
#   pip install fonttools brotli
#   python tools/build-fonts.py
import io
import json
import re
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parent.parent
SOURCE = (
    ROOT
    / 'node_modules/@fontsource/kosugi-maru/files/kosugi-maru-japanese-400-normal.woff2'
)
CORE_DIR = ROOT / 'src/ui/fonts'
REST_DIR = ROOT / 'public/fonts/kosugi-maru'
BLOCK = 512


def is_kanji(code: int) -> bool:
    return 0x3400 <= code <= 0x9FFF or 0xF900 <= code <= 0xFAFF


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
        json.loads((ROOT / 'public/data/final.json').read_text(encoding='utf-8'))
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


def unpacked_source() -> bytes:
    """woff2 の展開は遅いので、1 回だけ済ませて使い回す。"""
    font = TTFont(str(SOURCE))
    font.flavor = None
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


def font_face(url: str, codes: str) -> str:
    return (
        '@font-face {\n'
        "  font-family: 'Kosugi Maru';\n"
        '  font-display: swap;\n'
        f"  src: url('{url}') format('woff2');\n"
        f'  unicode-range: {codes};\n'
        '}\n'
    )


def main() -> None:
    available = set(TTFont(str(SOURCE)).getBestCmap())
    kanji = {code for code in available if is_kanji(code)}
    core = (available - kanji) | (used_chars() & kanji)
    rest = kanji - core

    CORE_DIR.mkdir(parents=True, exist_ok=True)
    REST_DIR.mkdir(parents=True, exist_ok=True)
    for old in REST_DIR.glob('*.woff2'):
        old.unlink()

    blocks: dict[int, set[int]] = {}
    for code in rest:
        blocks.setdefault(code // BLOCK * BLOCK, set()).add(code)
    starts = sorted(blocks)

    source = unpacked_source()
    with ProcessPoolExecutor(max_workers=6) as pool:
        core_job = pool.submit(make_subset, source, core)
        rest_jobs = [pool.submit(make_subset, source, blocks[s]) for s in starts]
        core_data = core_job.result()
        rest_data = [job.result() for job in rest_jobs]

    core_file = CORE_DIR / 'kosugi-maru-core.woff2'
    core_file.write_bytes(core_data)
    print(f'core: {len(core)} 字, {core_file.stat().st_size:,} bytes')

    css = [
        '/* tools/build-fonts.py が作る。手で直さない。 */\n',
        '/* 残りの漢字。広く取った範囲に字が出たときだけ読む */\n',
    ]
    for start, data in zip(starts, rest_data):
        name = f'{start:x}.woff2'
        (REST_DIR / name).write_bytes(data)
        css.append(
            font_face(
                f'/fonts/kosugi-maru/{name}',
                f'U+{start:X}-{start + BLOCK - 1:X}',
            )
        )
    sizes = [len(data) for data in rest_data]
    print(
        f'rest: {len(rest)} 字, {len(sizes)} 個, '
        f'1 個 {min(sizes):,}〜{max(sizes):,} bytes, 計 {sum(sizes):,} bytes'
    )
    # 範囲が重なる字は、後に書いた方が使われる。core を必ず最後に置く
    css.append('/* 最初に読む分 */\n')
    css.append(font_face('./kosugi-maru-core.woff2', unicode_range(core)))
    (CORE_DIR / 'fonts.css').write_text('\n'.join(css), encoding='utf-8')


if __name__ == '__main__':
    main()
