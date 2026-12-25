"""Writes app/first-letters.css: the few letters of the home page's first screen, small enough to travel inside the page.

Run it again after a change of the words in the hero or the menu:  python3 scripts/first-letters.py
(needs: pip install fonttools brotli). A letter that is missing here is no problem, it comes a moment later
with the whole font.
"""
import base64, io, os
from fontTools import subset
from fontTools.ttLib import TTFont

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# font, its file, weights, the letters of the first screen (the hyphen: browsers measure one for even lines)
FONTS = [
    ("Gloock", "gloock-basic", "400", "Divyanshu Choudhury D·C -"),
    ("Newsreader", "newsreader-basic", "400 700", "I'm a computer science student and open-source contributor. I work with Linux, Docker, Kubernetes, CI/CD and observability tools, and I'm interested in DevOps, distributed systems and backend infrastructure."),
    ("Hanken Grotesk", "hanken-basic", "400 600", "Systems & DevOps engineer Jabalpur, India See the work Get in touch Menu About Work Experience Skills Writing Contact I'm a computer science student and open-source contributor. I work with Linux, Docker, Kubernetes, CI/CD and observability tools, and I'm interested in DevOps, distributed systems and backend infrastructure."),
]
FEATURES = ["kern", "liga", "calt", "ccmp", "locl", "mark", "mkmk", "rlig", "clig", "tnum", "pnum", "lnum", "rvrn", "rclt"]

out = ["/* Made by scripts/first-letters.py: only the letters of the home page's first screen. They are used for its very first",
       "   picture (the class \"first\", see app/layout.tsx) and while the whole fonts are on their way. */"]
for name, file, weight, text in FONTS:
    font = TTFont(f"{HERE}/public/fonts/{file}.woff2")
    options = subset.Options(layout_features=FEATURES, hinting=True, name_IDs=[], notdef_outline=False)
    options.drop_tables += ["DSIG", "meta"]
    cut = subset.Subsetter(options)
    cut.populate(text=text)
    cut.subset(font)
    data = io.BytesIO()
    font.flavor = "woff2"
    font.save(data)
    out.append(f'@font-face {{ font-family: "{name} First"; font-weight: {weight}; src: url(data:font/woff2;base64,{base64.b64encode(data.getvalue()).decode()}) format("woff2"); }}')
    print(f"{name}: {len(set(text))} letters, {len(data.getvalue()) / 1024:.1f} KB")
open(f"{HERE}/app/first-letters.css", "w").write("\n".join(out) + "\n")
