"""Prints the manifest of the shop in JSON: `make fixtures` saves it as a fixture of the frontend."""

from json import dumps
from sys import stdout

from fidem.ext.dashboard.manifest import build_manifest
from fidem.ext.msgspec import MsgspecSerializer

from examples.shop.application import create_fidem

if __name__ == "__main__":
    manifest = build_manifest(create_fidem().model, MsgspecSerializer())
    stdout.write(dumps(manifest, indent=2, ensure_ascii=False) + "\n")
