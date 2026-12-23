"""Seeded in-memory B2B sales CSV used by GET /api/sample."""

from __future__ import annotations

import csv
import io
import random
from datetime import date, timedelta


HEADERS = [
    "Order Date",
    "Region",
    "Product Line",
    "Sales Rep",
    "Revenue",
    "Units",
    "Discount %",
    "Customer Tier",
]

REGIONS = ["North", "South", "East", "West"]
PRODUCTS = ["Analytics", "Platform", "Support", "Hardware"]
REPS = ["Asha Mehta", "Luis Ortega", "Priya Shah", "Kenji Sato", "Nora Blake"]
TIERS = ["Gold", "Silver", "Bronze"]


def generate_sample_csv() -> bytes:
    """Return a messy ~250-row sales CSV as UTF-8 bytes. Nothing is written to disk."""
    rng = random.Random(42)
    start = date(2026, 1, 6)
    rows: list[list[str]] = []

    for index in range(240):
        order_date = start + timedelta(days=rng.randint(0, 175))
        region = rng.choice(REGIONS)
        product = rng.choice(PRODUCTS)
        rep = rng.choice(REPS)
        units = rng.randint(1, 40)
        discount = rng.choice([0, 5, 8, 10, 12, 15])
        tier = rng.choice(TIERS)
        revenue = round(units * rng.uniform(80, 220) * (1 - discount / 100.0), 2)
        rows.append(
            [
                _format_date(order_date, index),
                _drift_category(region, index, rng),
                product,
                rep,
                _format_revenue(revenue, index),
                str(units),
                _format_discount(discount, index),
                _drift_category(tier, index + 3, rng),
            ]
        )

    # High-value outliers: flagged later by 1.5 × IQR, never dropped by cleaning.
    outlier_dates = [date(2026, 2, 14), date(2026, 3, 21), date(2026, 5, 2), date(2026, 6, 18)]
    for offset, order_date in enumerate(outlier_dates):
        rows.append(
            [
                order_date.isoformat(),
                "West",
                "Platform",
                "Nora Blake",
                f"${18000 + offset * 2500:,.2f}",
                "80",
                "5%",
                "Gold",
            ]
        )

    # Missing values and placeholder nulls.
    rows[4][4] = "N/A"
    rows[11][6] = ""
    rows[18][1] = "null"
    rows[27][7] = "-"
    rows[33][5] = "n/a"
    rows[41][4] = ""
    rows.append(["", "", "", "", "", "", "", ""])
    rows.append(["TBD", "NA", "", "none", "nil", "--", "nan", "N/A"])

    # Exact and near-duplicate rows so drop_duplicates has work to do.
    rows.append(list(rows[2]))
    rows.append(list(rows[2]))
    rows.append(list(rows[9]))
    duplicate = list(rows[15])
    duplicate[1] = f" {duplicate[1].upper()} "
    rows.append(duplicate)

    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(HEADERS)
    writer.writerows(rows)
    return buffer.getvalue().encode("utf-8")


def _format_date(value: date, index: int) -> str:
    style = index % 4
    if style == 0:
        return value.isoformat()
    if style == 1:
        return value.strftime("%m/%d/%Y")
    if style == 2:
        return value.strftime("%b %d, %Y")
    return value.strftime("%Y/%m/%d")


def _format_revenue(value: float, index: int) -> str:
    style = index % 4
    if style == 0:
        return f"${value:,.2f}"
    if style == 1:
        return f"{value:.2f}"
    if style == 2:
        return f"USD {value:,.2f}"
    return f"$ {value:.2f}"


def _format_discount(value: int, index: int) -> str:
    style = index % 3
    if style == 0:
        return f"{value}%"
    if style == 1:
        return f"{value} %"
    return str(value)


def _drift_category(value: str, index: int, rng: random.Random) -> str:
    style = index % 7
    if style == 0:
        return f" {value} "
    if style == 1:
        return value.upper()
    if style == 2:
        return value.lower()
    if style == 3 and rng.random() < 0.5:
        return f"{value}  "
    return value
