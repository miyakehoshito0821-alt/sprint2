"""Per-stage numbers from a k6 CSV result of api-capacity.js (loadtest/README.md).

For each stage's hold period (the 30 s ramp before it is left out) prints the target rate, the
rate actually served, response-time percentiles, the error rate and the status codes, as a
Markdown table.

    python3 loadtest/analyze.py loadtest/results/<file>.csv --steps 5,10,20 --hold 60
"""

import argparse
import csv
import math
from collections import Counter

RAMP_SECONDS = 30


def percentile(sorted_values: list[float], p: float) -> float:
    if not sorted_values:
        return math.nan
    k = (len(sorted_values) - 1) * p / 100
    lo, hi = math.floor(k), math.ceil(k)
    return sorted_values[lo] + (sorted_values[hi] - sorted_values[lo]) * (k - lo)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("csv_path")
    parser.add_argument("--steps", default="5,10,20,40,60,80,120,160")
    parser.add_argument("--hold", type=int, default=60, help="hold seconds per stage")
    args = parser.parse_args()
    steps = [int(s) for s in args.steps.split(",")]

    durations: list[tuple[int, float, str, str]] = []  # (timestamp, ms, status, name)
    dropped = Counter()
    with open(args.csv_path, newline="") as f:
        for row in csv.DictReader(f):
            if row["scenario"] != "api":
                continue
            ts = int(row["timestamp"])
            if row["metric_name"] == "http_req_duration":
                durations.append((ts, float(row["metric_value"]), row["status"], row["name"]))
            elif row["metric_name"] == "dropped_iterations":
                dropped[ts] += int(float(row["metric_value"]))
    if not durations:
        raise SystemExit("no api requests in the file")

    t0 = min(d[0] for d in durations)
    print(
        "| 目標 (req/s) | 実際 (req/s) | 本数 | p50 (ms) | p95 (ms) | p99 (ms) | 最大 (ms) "
        "| エラー率 | 状態コード | 間に合わず落とした |"
    )
    print("|---:|---:|---:|---:|---:|---:|---:|---:|---|---:|")
    for i, target in enumerate(steps):
        start = t0 + i * (RAMP_SECONDS + args.hold) + RAMP_SECONDS
        end = start + args.hold
        window = [d for d in durations if start <= d[0] < end]
        if not window:
            print(f"| {target} | — | 0 | | | | | | (試験はここまでに止まった) | |")
            continue
        ms = sorted(d[1] for d in window)
        statuses = Counter(d[2] for d in window)
        errors = sum(n for s, n in statuses.items() if s != "200")
        drop = sum(n for ts, n in dropped.items() if start <= ts < end)
        codes = " ".join(f"{s or '接続失敗'}:{n}" for s, n in sorted(statuses.items()))
        print(
            f"| {target} | {len(window) / args.hold:.1f} | {len(window)} "
            f"| {percentile(ms, 50):.0f} | {percentile(ms, 95):.0f} | {percentile(ms, 99):.0f} "
            f"| {ms[-1]:.0f} | {errors / len(window):.1%} | {codes} | {drop} |"
        )

    print()
    print("API ごとの p95（全体）:")
    by_name: dict[str, list[float]] = {}
    for _, value, _, name in durations:
        by_name.setdefault(name, []).append(value)
    for name, values in sorted(by_name.items()):
        values.sort()
        print(f"- {name}: {len(values)} 本、p95 {percentile(values, 95):.0f} ms")


if __name__ == "__main__":
    main()
