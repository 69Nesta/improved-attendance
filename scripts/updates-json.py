#!/usr/bin/env python3
"""Write the Firefox update manifest (updates.json) for a signed .xpi.

Firefox reads it from the manifest's update_url (the latest GitHub release)
and installs the .xpi of that release when its version is newer.

Usage: python3 scripts/updates-json.py dist/improved-attendance-0.2.0.xpi > dist/updates.json
"""
import hashlib
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
REPO = "69Nesta/improved-attendance"


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    xpi = Path(sys.argv[1])
    manifest = json.loads((ROOT / "extension" / "manifest.json").read_text())
    version = manifest["version"]
    addon_id = manifest["browser_specific_settings"]["gecko"]["id"]
    sha256 = hashlib.sha256(xpi.read_bytes()).hexdigest()

    updates = {
        "addons": {
            addon_id: {
                "updates": [
                    {
                        "version": version,
                        "update_link": f"https://github.com/{REPO}/releases/download/v{version}/{xpi.name}",
                        "update_hash": f"sha256:{sha256}",
                    }
                ]
            }
        }
    }
    json.dump(updates, sys.stdout, indent=2)
    sys.stdout.write("\n")


if __name__ == "__main__":
    main()
