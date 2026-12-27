import base64
import pathlib
import zipfile

P = pathlib.Path
files = "index.html app.js coverage.js network.js verified.js crossings.js data.js extra.js icons.js solver.js style.css logo.svg mountains.svg inter.woff2 terrain.webp Inter-LICENSE.txt Lucide-LICENSE.txt README.md".split()
s = (
    P("index.html")
    .read_text()
    .replace(
        '<link rel="stylesheet" href="style.css" />',
        "<style>" + P("style.css").read_text() + "</style>",
    )
)
for f in files:
    if f.endswith(".js"):
        s = s.replace(
            '<script src="' + f + '"></script>',
            "<script>" + P(f).read_text() + "</script>",
        )
for f, mime in [
    ("logo.svg", "image/svg+xml"),
    ("inter.woff2", "font/woff2"),
    ("terrain.webp", "image/webp"),
    ("mountains.svg", "image/svg+xml"),
]:
    s = s.replace(
        f, "data:" + mime + ";base64," + base64.b64encode(P(f).read_bytes()).decode()
    )
s += "\n<!--\n" + "\n".join(P(f).read_text() for f in files[-3:]) + "\n-->"
P("Route48.html").write_text(s)

P("downloads").mkdir(exist_ok=True)
with zipfile.ZipFile("downloads/Route48.zip", "w", 8) as standalone:
    standalone.write("Route48.html")
with zipfile.ZipFile("Route48-GitHub.zip", "w", 8) as z:
    z.write("downloads/Route48.zip")
    for f in files:
        z.write(f)
    for pattern in [
        ".nojekyll",
        ".gitignore",
        ".gitattributes",
        "docs/*.md",
        "docs/screenshots/*.jpg",
        "examples/*.gpx",
    ]:
        for path in sorted(P(".").glob(pattern)):
            z.write(path)
    for name in "build.sh requirements.txt download.py read.py graph.cpp extract.py matrix.cpp expanded bundle.py tests.cjs README.md package.py".split():
        z.write("v2/" + name)
