#!/usr/bin/env python3
"""Call the CRM API (crm-api) from the command line. Used by the Claude skills.

  python3 scripts/crm.py actions                       list the actions
  python3 scripts/crm.py <action> '<json arguments>'   run one action
  python3 scripts/crm.py <action> @file.json           arguments from a file
  python3 scripts/crm.py <action> -                    arguments from stdin

The address and the key are never in this repo. They come from:
  CRM_API_URL or ~/.supabase/crm-api-url   (https://<ref>.supabase.co/functions/v1/crm-api)
  CRM_API_KEY or ~/.supabase/crm-claude-key
Prints the JSON result. Exit 1 with the API's sentence when it refuses.
"""
import json
import os
import sys
import urllib.error
import urllib.request
from pathlib import Path

HOME = Path.home() / ".supabase"


def setting(env, file_name):
    value = os.environ.get(env)
    if value:
        return value.strip()
    path = HOME / file_name
    if path.exists():
        return path.read_text(encoding="utf-8").strip()
    sys.exit(f"crm.py: set {env} or write {path}")


def call(method, path, body=None):
    url = setting("CRM_API_URL", "crm-api-url").rstrip("/") + path
    key = setting("CRM_API_KEY", "crm-claude-key")
    data = json.dumps(body).encode() if body is not None else None
    request = urllib.request.Request(url, data=data, method=method, headers={
        "Authorization": f"Bearer {key}",
        "Content-Type": "application/json",
    })
    try:
        with urllib.request.urlopen(request, timeout=60) as response:
            return json.loads(response.read() or b"{}")
    except urllib.error.HTTPError as error:
        try:
            message = json.loads(error.read()).get("error")
        except Exception:
            message = None
        sys.exit(f"crm.py: {error.code} {message or error.reason}")
    except urllib.error.URLError as error:
        sys.exit(f"crm.py: cannot reach the CRM API: {error.reason}")


def main(argv):
    if len(argv) < 2 or argv[1] in ("-h", "--help"):
        print(__doc__)
        return 0
    if argv[1] == "actions":
        index = call("GET", "/v1")
        for action in index.get("actions", []):
            print(f"{action['name']:18} [{action['scope']}] {action['description']}")
        return 0
    raw = argv[2] if len(argv) > 2 else "{}"
    if raw == "-":
        raw = sys.stdin.read()
    elif raw.startswith("@"):
        raw = Path(raw[1:]).read_text(encoding="utf-8")
    try:
        args = json.loads(raw)
    except json.JSONDecodeError as error:
        sys.exit(f"crm.py: the arguments are not valid JSON: {error}")
    result = call("POST", f"/v1/{argv[1]}", args)
    print(json.dumps(result.get("data"), indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
