# 画面のフォントを用意する。npm run build の中で、生徒データをそろえた後に動く。
#
# 本文は Aomaru JP。npm の aomaru に入っているものを、2 種類に分けて使う。
#   core   かな・英数・記号と、今のデータと UI で使う漢字。最初に読む。
#   blocks 全部の字を、Unicode の順に 512 字分ずつ区切ったもの。core に無い字が
#          画面に出たときだけ読む。core と重なる字も入っている。新しい生徒が
#          増えても中身が変わらず、端末が取り直さずに済む。
#
# できたファイルは Git に入れない。
import hashlib
import json
import re
import shutil
import unicodedata
from pathlib import Path
from typing import Iterable

from fontTools import subset

ROOT = Path(__file__).resolve().parent.parent.parent
AOMARU = ROOT / 'node_modules/aomaru'
CORE_DIR = ROOT / 'src/ui/fonts'
BLOCKS_DIR = ROOT / 'public/fonts'
BLOCK = 512
FAMILY = 'Aomaru JP'

# 日本語の画面にいつ出てもおかしくない字。漢字は使っているものだけを足す
BASIC = [
    (0x0020, 0x00FF),  # 英数字と記号
    (0x2010, 0x203B),  # ダッシュ、引用符、…、※
    (0x2190, 0x2193),  # 矢印
    (0x25A0, 0x266F),  # ■●★♪
    (0x3000, 0x30FF),  # 句読点、括弧、かな
    (0xFF01, 0xFF9F),  # 全角の英数字、半角カナ
]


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
    options = subset.Options(flavor='woff2', name_IDs=['*'])
    font = subset.load_font(str(AOMARU / 'fonts/AomaruJP-Regular.ttf'), options)
    known = set(font.getBestCmap())

    data = data_strings()
    report_missing(data, known)
    used = set(map(ord, ''.join(data) + screen_text()))
    basic = {code for first, last in BASIC for code in range(first, last + 1)}
    core = (basic | used) & known

    shutil.rmtree(CORE_DIR, ignore_errors=True)
    shutil.rmtree(BLOCKS_DIR, ignore_errors=True)
    CORE_DIR.mkdir(parents=True)
    BLOCKS_DIR.mkdir(parents=True)
    shutil.copy(AOMARU / 'LICENSE-Aomaru.txt', BLOCKS_DIR)
    shutil.copy(AOMARU / 'LICENSE-AomaruJP.txt', BLOCKS_DIR)

    css = ['/* tools/fonts/build.py が作る。手で直さない。 */\n']
    for path in sorted((AOMARU / 'fonts/jp').glob('*.woff2')):
        start = path.stem.rpartition('-')[2]
        # 端末は一度保存したものを取り直さないので、中身が変われば名前も変える
        digest = hashlib.sha256(path.read_bytes()).hexdigest()[:8]
        file = f'aomaru-jp-{start}-{digest}.woff2'
        shutil.copy(path, BLOCKS_DIR / file)
        # 範囲は広く取る。画面で使うのにフォントに無い字だけは、読みに行かないように除く
        first = int(start, 16)
        codes = set(range(first, first + BLOCK)) - (used - known)
        css.append(font_face(f'/fonts/{file}', codes))

    # 範囲が重なる字は、後に書いた方が使われる。最初に読む分を必ず最後に置く
    subsetter = subset.Subsetter(options)
    subsetter.populate(unicodes=core)
    subsetter.subset(font)
    path = CORE_DIR / 'aomaru-jp.woff2'
    subset.save_font(font, str(path), options)
    css.append(font_face(f'./{path.name}', core))
    (CORE_DIR / 'fonts.css').write_text('\n'.join(css), encoding='utf-8')
    print(f'最初に読む分: {len(core)} 字, {path.stat().st_size:,} bytes')

    # 2.x の画面が読む名前。まだ更新していない端末のために配る
    shutil.copy(path, BLOCKS_DIR / 'kosugi-maru-core.woff2')


if __name__ == '__main__':
    main()
