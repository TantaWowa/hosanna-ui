#!/usr/bin/env python3
"""Generate the local Gotham caption pair from a licensed CFF/OpenType source.

    python generate-stroke-fonts.py --source /path/to/Gotham-Medium.otf

Install font-requirements.txt in a virtual environment first. The generator
retains every source glyph and adds no tracking. An expanded silhouette behind
the regular font produces a 2.5px outside border at 48px text. Both generated
fonts are local assets ignored by Git; the source font is never copied here.

The radius is 52.083333... units for Gotham's 1000-unit em. Fractional Type 2
operands initially use CFF 16.16 precision. The expanded font is then
re-encoded with integer coordinates and compressed with cffsubr.
Skia uses float32 geometry; round joins use a 0.001-unit conic approximation.
Bearings remain integer font metrics while glyph paths retain their origins.
"""

import argparse
from copy import deepcopy
import hashlib
import json
from pathlib import Path
import tempfile

try:
    import cffsubr
    import freetype
    import pathops
    from PIL import ImageFont
    from fontTools.pens.boundsPen import BoundsPen
    from fontTools.pens.t2CharStringPen import T2CharStringPen
    from fontTools.ttLib import TTFont
except ImportError as error:
    requirements = Path(__file__).with_name('font-requirements.txt')
    raise SystemExit(f'Install dependencies with: python -m pip install -r "{requirements}"') from error


RIG = Path(__file__).resolve().parent
OUTPUT = RIG / 'app' / 'fonts'
DESIGN_SIZE = 48
OUTSIDE_STROKE = 2.5
CONIC_TOLERANCE = 0.001
FAMILIES = ('GothamCaptionRegular', 'GothamCaptionExpanded')
REFERENCE_TEXTS = (
    'bits AV To Wi café 0123',
    'In the realm of bits and bytes,',
    'product design really takes flight!',
)


def require(condition, message):
    if not condition:
        raise ValueError(message)


def rename(font, family):
    names = font['name']
    for name_id in (1, 2, 3, 4, 6, 16, 17):
        names.removeNames(nameID=name_id)
    for name_id, value in {
        1: family, 2: 'Regular', 3: family + ':outside-2.5-at-48:v1',
        4: family, 6: family, 16: family, 17: 'Regular',
    }.items():
        names.setName(value, name_id, 3, 1, 0x409)
        names.setName(value, name_id, 1, 0, 0)


def glyph_bounds(font, name):
    glyph_set = font.getGlyphSet()
    pen = BoundsPen(glyph_set)
    glyph_set[name].draw(pen)
    return pen.bounds


def build_font(source, family, expanded, directory):
    font = deepcopy(source)
    if 'DSIG' in font:
        del font['DSIG']
    rename(font, family)
    top = font['CFF '].cff.topDictIndex[0]
    font['CFF '].cff.fontNames = [family]
    top.FullName = family
    top.FamilyName = family
    # Every replacement charstring carries its unchanged absolute advance.
    top.Private.nominalWidthX = 0
    top.Private.defaultWidthX = 0
    glyph_set = source.getGlyphSet()
    radius = source['head'].unitsPerEm * OUTSIDE_STROKE / DESIGN_SIZE
    for name in source.getGlyphOrder():
        advance, bearing = source['hmtx'][name]
        path = pathops.Path()
        glyph_set[name].draw(path.getPen(glyph_set))
        if list(path.contours):
            before = BoundsPen(None)
            path.draw(before)
            if expanded:
                stroke = pathops.Path(path)
                stroke.stroke(radius * 2, pathops.LineCap.ROUND_CAP,
                              pathops.LineJoin.ROUND_JOIN, 4)
                stroke.convertConicsToQuads(CONIC_TOLERANCE)
                path = pathops.op(path, stroke, pathops.PathOp.UNION)
                path.convertConicsToQuads(CONIC_TOLERANCE)
            after = BoundsPen(None)
            path.draw(after)
            bearing += round(after.bounds[0]) - round(before.bounds[0])
        pen = T2CharStringPen(advance, None, roundTolerance=0)
        path.draw(pen)
        top.CharStrings[name] = pen.getCharString(
            private=top.Private, globalSubrs=font['CFF '].cff.GlobalSubrs)
        font['hmtx'].metrics[name] = (advance, bearing)
    target = directory / (family + '.otf')
    font.save(target)
    saved = TTFont(target, recalcTimestamp=False)
    if expanded:
        # Match the tested compact font: round the serialized CFF outlines,
        # retaining advances and bearings, then subroutinize repeated commands.
        saved_glyphs = saved.getGlyphSet()
        saved_top = saved['CFF '].cff.topDictIndex[0]
        rounded = {}
        for name in saved.getGlyphOrder():
            pen = T2CharStringPen(saved['hmtx'][name][0], None, roundTolerance=0.5)
            saved_glyphs[name].draw(pen)
            rounded[name] = pen.getCharString(
                private=saved_top.Private, globalSubrs=saved['CFF '].cff.GlobalSubrs)
        for name, charstring in rounded.items():
            saved_top.CharStrings[name] = charstring
        # Save/reload reproduces the tested integer-font intermediate.
        saved.save(target)
        saved.close()
        saved = TTFont(target, recalcTimestamp=False)
        cffsubr.subroutinize(saved)
        saved.save(target)
        saved.close()
        saved = TTFont(target, recalcTimestamp=False)
    for tag in saved.keys():
        saved[tag]
    return saved


def caption_lines():
    lines = list(REFERENCE_TEXTS)
    for path in sorted((RIG / 'app' / 'subtitles').glob('*.srt')):
        for line in path.read_text(encoding='utf-8-sig').splitlines():
            line = line.strip()
            if line and not line.isdigit() and '-->' not in line:
                lines.append(line)
    return list(dict.fromkeys(lines))


def validate(source, fonts):
    order = source.getGlyphOrder()
    for font in fonts:
        require(font.getGlyphOrder() == order, 'Glyph order changed')
        require(font.getBestCmap() == source.getBestCmap(), 'Character mapping changed')
        for tag in ('cmap', 'GPOS', 'GSUB', 'GDEF', 'kern', 'BASE'):
            if tag in source:
                source[tag]  # Compare compiled tables on both sides, not the original raw packing.
                require(font.getTableData(tag) == source.getTableData(tag), f'{tag} table changed')
        for field in ('ascent', 'descent', 'lineGap'):
            require(getattr(font['hhea'], field) == getattr(source['hhea'], field), f'{field} changed')
        for field in ('sTypoAscender', 'sTypoDescender', 'sTypoLineGap', 'usWinAscent', 'usWinDescent', 'usWeightClass'):
            require(getattr(font['OS/2'], field) == getattr(source['OS/2'], field), f'{field} changed')
        for name_id in (0, 13, 14):
            require(font['name'].getDebugName(name_id) == source['name'].getDebugName(name_id), 'License metadata changed')
        for name, (advance, _) in source['hmtx'].metrics.items():
            require(font['hmtx'][name][0] == advance, f'Advance changed: {name}')
            glyph_bounds(font, name)  # Decompilation calculates the CFF width.
            require(font['CFF '].cff.topDictIndex[0].CharStrings[name].width == advance, f'CFF width changed: {name}')

    paths = [Path(font.reader.file.name) for font in fonts]
    lines = caption_lines()
    cmap = source.getBestCmap()
    missing = sorted({ord(char) for line in lines for char in line if ord(char) not in cmap})
    require(not missing, 'Source lacks caption characters: ' + ', '.join(f'U+{cp:04X}' for cp in missing))
    for size in (48, 78):
        faces = [freetype.Face(str(path)) for path in paths]
        for face in faces:
            face.set_char_size(size * 64)
        for index, name in enumerate(order):
            advances = []
            for face in faces:
                face.load_glyph(index, freetype.FT_LOAD_DEFAULT)
                advances.append(face.glyph.advance.x)
            require(advances[0] == advances[1], f'Hinted advance differs at {size}px: {name}')
        raster_fonts = [ImageFont.truetype(str(path), size) for path in paths]
        for line in lines:
            widths = [font.getlength(line) for font in raster_fonts]
            require(widths[0] == widths[1], f'Line width differs at {size}px: {line}')
    return {'glyphs': len(order), 'codepoints': len(cmap), 'fixtureLines': len(lines), 'sizes': [48, 78]}


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--source', type=Path, required=True, help='Licensed Gotham-Medium.otf input')
    args = parser.parse_args()
    source_path = args.source.expanduser().resolve()
    if not source_path.is_file():
        parser.error(f'Source font not found: {source_path}')
    source = TTFont(source_path, recalcTimestamp=False)
    require('CFF ' in source and 'fvar' not in source, 'Expected a static CFF/OpenType source font')
    require(len(source['CFF '].cff.topDictIndex) == 1, 'Expected one CFF face')
    require(not hasattr(source['CFF '].cff.topDictIndex[0], 'FDArray'), 'CID-keyed CFF fonts are not supported')

    # Validate both candidates before touching either previously generated asset.
    with tempfile.TemporaryDirectory(prefix='gotham-caption-fonts-') as temporary:
        directory = Path(temporary)
        fonts = [build_font(source, family, index == 1, directory) for index, family in enumerate(FAMILIES)]
        checks = validate(source, fonts)
        OUTPUT.mkdir(parents=True, exist_ok=True)
        for font, family in zip(fonts, FAMILIES):
            candidate = Path(font.reader.file.name)
            font.close()
            (OUTPUT / (family + '.otf')).write_bytes(candidate.read_bytes())
    print(json.dumps({
        'source': str(source_path),
        'sourceSha256': hashlib.sha256(source_path.read_bytes()).hexdigest(),
        'sourceFamily': source['name'].getDebugName(1),
        'sourceWeightClass': source['OS/2'].usWeightClass,
        'outsideStrokeAt48px': OUTSIDE_STROKE,
        'addedTracking': 0,
        'coverage': 'complete source glyph repertoire',
        'checks': checks,
        'outputs': [{'path': str(OUTPUT / (family + '.otf')),
                     'sha256': hashlib.sha256((OUTPUT / (family + '.otf')).read_bytes()).hexdigest()}
                    for family in FAMILIES],
    }, indent=2))


if __name__ == '__main__':
    main()
