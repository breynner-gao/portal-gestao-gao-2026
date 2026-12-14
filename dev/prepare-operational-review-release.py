"""Prepara os HTMLs auditados, compactados e separados por permissão."""
import argparse
import base64
import gzip
import json
from pathlib import Path
from runpy import run_path


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("zip", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    builder = run_path(str(Path(__file__).with_name("build-operational-review.py")))
    frames = builder["make_frames"](builder["read_package"](args.zip))
    args.output.mkdir(parents=True, exist_ok=True)
    for module, html in frames.items():
        encoded = base64.b64encode(gzip.compress(html.encode(), mtime=0)).decode()
        (args.output / f"{module}-snapshot.ts").write_text("export default " + json.dumps(encoded) + ";\n")


if __name__ == "__main__":
    main()
