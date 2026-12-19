"""Open local test artifacts in Writer. Requires soffice and PyMuPDF."""
import argparse
from pathlib import Path
import shutil
import subprocess
import tempfile
from xml.etree import ElementTree as ET
from zipfile import ZipFile

import fitz

W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"


def validate(docx, output):
    with ZipFile(docx) as archive:
        assert archive.testzip() is None
        for name in archive.namelist():
            if name.endswith((".xml", ".rels")):
                ET.fromstring(archive.read(name))
        xml = ET.fromstring(archive.read("word/document.xml"))
        logical = [[]]
        for node in xml.iter():
            if node.tag == W + "br" and node.get(W + "type") == "page":
                logical.append([])
            elif node.tag == W + "t":
                logical[-1].append(node.text or "")
    blank = [i for i, text in enumerate(logical, 1) if not "".join(text).strip()]
    figures = len(list(xml.iter(W + "drawing")))
    with tempfile.TemporaryDirectory() as temp:
        # A stale file must never conceal a conversion failure (soffice can exit 0).
        root = Path(temp)
        subprocess.run([shutil.which("soffice"), "-env:UserInstallation=" + (root / "profile").as_uri(),
                        "--headless", "--convert-to", "pdf", "--outdir", temp, docx.resolve()],
                       check=True, timeout=120)
        pdf = root / (docx.stem + ".pdf")
        assert pdf.is_file(), docx
        with fitz.open(pdf) as rendered:
            text = [page.get_text() for page in rendered]
            empty = [i for i, page in enumerate(text, 1) if not page.strip()]
            images = sum(len(page.get_images()) for page in rendered)
            print(docx.name, "logical", len(logical), "rendered", len(rendered),
                  "blank", len(empty), "drawings", figures, "rendered images", images)
            assert len(rendered) == len(logical) and empty == blank, (docx, empty, blank)
            assert images >= figures
            if docx.stem == "edited":
                visible = " ".join(text[0].split())
                for fragment in ("मराठी अहवाल", "पहिली नोंद", "दुसरी नोंद", "तांदूळ", "४८", "25%"):
                    assert fragment in visible, (fragment, visible)
        shutil.copyfile(pdf, output / pdf.name)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("output", type=Path)
    parser.add_argument("files", type=Path, nargs="+")
    args = parser.parse_args()
    args.output.mkdir(exist_ok=True, parents=True)
    for file in args.files:
        validate(file, args.output)
