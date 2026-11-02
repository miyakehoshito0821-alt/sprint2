"""Builds the infra checks comment for a pull request (.github/workflows/infra-checks.yml, ADR-011).

    python3 scripts/ci/infra-report.py <dir> <commit SHA> > report.md

<dir> holds what the workflow's steps wrote:
    fmt.txt / fmt.rc            terraform fmt -check -recursive -diff, and its exit code
    validate.txt / validate.rc  terraform init -backend=false + validate, and the exit code
    config.json                 trivy config --format json (with .trivyignore.yaml)
    vuln.json                   trivy fs --scanners vuln --format json

Writes <dir>/failed ("true" / "false"). The check fails on a fmt or validate error, or on a
HIGH / CRITICAL misconfiguration not accepted in .trivyignore.yaml. Vulnerabilities in the
lockfiles are reported only: a new CVE can appear without any change in the pull request.
"""

import json
import sys
from pathlib import Path

MARKER = "<!-- infra-checks -->"
BLOCKING = ("CRITICAL", "HIGH")
ORDER = {"CRITICAL": 0, "HIGH": 1, "MEDIUM": 2, "LOW": 3, "UNKNOWN": 4}
MAX_TEXT = 6000  # characters of fmt / validate output shown in the comment


def read(path: Path) -> str:
    return path.read_text(errors="replace") if path.exists() else ""


def rc(path: Path) -> int | None:
    text = read(path).strip()
    return int(text) if text else None


def clip(text: str) -> str:
    text = text.strip()
    return text if len(text) <= MAX_TEXT else text[:MAX_TEXT] + "\n…（長いので省略）"


def results(path: Path, key: str) -> list[tuple[str, dict]]:
    if not path.exists():
        return []
    data = json.loads(path.read_text())
    return [(r["Target"], item) for r in data.get("Results") or [] for item in r.get(key) or []]


def mark(ok: bool | None) -> str:
    return "✅" if ok else ("❌" if ok is False else "⚠️ 実行されなかった")


def main() -> None:
    out_dir = Path(sys.argv[1])
    sha = sys.argv[2][:7]

    fmt_rc, validate_rc = rc(out_dir / "fmt.rc"), rc(out_dir / "validate.rc")
    fmt_ok = None if fmt_rc is None else fmt_rc == 0
    validate_ok = None if validate_rc is None else validate_rc == 0

    misconfigs = results(out_dir / "config.json", "Misconfigurations")
    misconfigs.sort(key=lambda x: (ORDER.get(x[1]["Severity"], 9), x[1]["ID"], x[0]))
    blocking = [m for m in misconfigs if m[1]["Severity"] in BLOCKING]
    config_ok = None if not (out_dir / "config.json").exists() else not blocking

    vulns = results(out_dir / "vuln.json", "Vulnerabilities")
    vulns.sort(key=lambda x: (ORDER.get(x[1]["Severity"], 9), x[1]["VulnerabilityID"]))
    serious_vulns = [v for v in vulns if v[1]["Severity"] in BLOCKING]

    failed = fmt_ok is not True or validate_ok is not True or config_ok is not True
    (out_dir / "failed").write_text("true" if failed else "false")

    lines = [
        MARKER,
        f"## インフラの検査（{sha}）",
        "",
        "| 検査 | 結果 |",
        "|---|---|",
        f"| `terraform fmt -check` | {mark(fmt_ok)} |",
        f"| `terraform validate` | {mark(validate_ok)} |",
        f"| Trivy 設定の検査（HIGH・CRITICAL。受け入れたものは `.trivyignore.yaml`） "
        f"| {mark(config_ok)} {len(blocking)} 件 |",
        f"| Trivy 依存の脆弱性（`uv.lock`・`package-lock.json`、参考） "
        f"| HIGH・CRITICAL {len(serious_vulns)} 件 / 全部で {len(vulns)} 件 |",
        "",
    ]
    if fmt_ok is False:
        lines += [
            "### `terraform fmt` の差分",
            "",
            "```diff",
            clip(read(out_dir / "fmt.txt")),
            "```",
            "",
            "直し方: `cd infrastructure && terraform fmt -recursive`",
            "",
        ]
    if validate_ok is False:
        lines += [
            "### `terraform validate`",
            "",
            "```",
            clip(read(out_dir / "validate.txt")),
            "```",
            "",
        ]
    if misconfigs:
        title = (
            "### Trivy 設定の指摘"
            if blocking
            else "<details><summary>Trivy 設定の指摘（MEDIUM 以下）</summary>"
        )
        lines += [title, "", "| 重さ | ID | 場所 | 内容 |", "|---|---|---|---|"]
        for target, m in misconfigs:
            where = target
            start = (m.get("CauseMetadata") or {}).get("StartLine")
            if start:
                where += f":{start}"
            lines.append(f"| {m['Severity']} | {m['ID']} | `{where}` | {m['Title']} |")
        lines += [
            "",
            "受け入れる場合は、決めた設計（06・ADR）を示して `.trivyignore.yaml` に足す。",
            "",
        ]
        if not blocking:
            lines += ["</details>", ""]
    if vulns:
        lines += [
            "<details><summary>依存の脆弱性</summary>",
            "",
            "| 重さ | ID | パッケージ | 入っている版 | 直った版 | 場所 |",
            "|---|---|---|---|---|---|",
        ]
        for target, v in vulns:
            lines.append(
                f"| {v['Severity']} | {v['VulnerabilityID']} | {v['PkgName']} "
                f"| {v.get('InstalledVersion', '')} | {v.get('FixedVersion', '')} | `{target}` |"
            )
        lines += ["", "</details>", ""]
    lines += [
        "`terraform plan` はここでは流さない（state は担当 B の手元にだけある。06 §5、ADR-011）。"
        "plan と apply は、担当 B が手元で行う。",
    ]
    print("\n".join(lines))


if __name__ == "__main__":
    main()
