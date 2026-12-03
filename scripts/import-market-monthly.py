"""Build the bundled monthly series from a manually verified Sheet CSV export."""
import csv
import json
import math
import sys
from datetime import date
from pathlib import Path
from zoneinfo import ZoneInfo
from datetime import datetime
from urllib.parse import urlparse

TARGET = Path(__file__).resolve().parents[1] / "src/market-monthly.js"
PREFIX = "export const monthlyHistory = "
TODAY = datetime.now(ZoneInfo("Asia/Hong_Kong")).date()
VALID_IDS = {"hsi", "sp500", "tracker2800", "spy"}


def import_monthly(path):
    existing = json.loads(TARGET.read_text().split(PREFIX)[1].strip().removesuffix(";"))
    groups = {}
    with open(path, newline="", encoding="utf-8-sig") as source:
        for row in csv.DictReader(source):
            key = row["instrument_id"]
            day = date.fromisoformat(row["observation_date"])
            verified = date.fromisoformat(row["verified_at"])
            price = float(row["unadjusted_close"])
            if (key not in VALID_IDS or day >= TODAY.replace(day=1) or
                    not day <= verified <= TODAY or day.weekday() >= 5 or
                    not math.isfinite(price) or price <= 0 or
                    row["basis"] != "price_ex_dividends" or
                    urlparse(row["source_url"]).scheme != "https" or
                    not row["rights_reference"].strip()):
                raise ValueError(f"Invalid observation: {key} {day}")
            groups.setdefault(key, []).append(row)
    for key, rows in groups.items():
        rows.sort(key=lambda row: row["observation_date"])
        last = rows[-1]["observation_date"]
        months = [row["observation_date"][:7] for row in rows]
        prior = existing.get(key, [])
        if (len(rows) < 2 or len(set(months)) != len(rows) or last <= "2025-12-31"
                or (prior and last < prior[-1]["observation_date"])
                or len({row["source_url"] for row in rows}) != 1):
            raise ValueError(f"Incomplete or inconsistent series: {key}")
        cutoff = f"{int(last[:4])-20:04d}{last[4:7]}"
        kept = [row for row in rows if row["observation_date"][:7] > cutoff]
        dates = {row["observation_date"] for row in kept}
        if len(kept) < 2 or any(row["observation_date"][:7] > cutoff and row["observation_date"] not in dates for row in prior):
            raise ValueError(f"Missing previously reviewed observations: {key}")
        existing[key] = kept
    if groups:
        temp = TARGET.with_suffix(".tmp")
        temp.write_text(PREFIX + json.dumps(existing, ensure_ascii=False, indent=2) + ";\n")
        temp.replace(TARGET)


if __name__ == "__main__":
    import_monthly(sys.argv[1])
