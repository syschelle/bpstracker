from __future__ import annotations

from bisect import bisect_right
from calendar import monthrange
from datetime import date, datetime, timedelta, timezone

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .energy_retention import calculate_day_summary
from .models import AnnualEnergySummary, AppSetting, DailyEnergySummary, ElectricityTariffPeriod


def _finance(db: Session) -> dict:
    row = db.get(AppSetting, 'finance')
    return row.value if row and isinstance(row.value, dict) else {}


def _days(year: int, now: datetime | None, live: bool) -> tuple[date, date]:
    start = date(year, 1, 1)
    end = date(year + 1, 1, 1)
    if live:
        today = (now or datetime.now(timezone.utc)).date()
        end = min(end, today + timedelta(days=1))
    return start, end


def build_summary(db: Session, year: int, now: datetime | None = None, *, live: bool = False) -> dict:
    """Use retained daily counter deltas, and per-day tariff periods when available.

    Older data before the first dated tariff can only be estimated from the
    earliest saved tariff (or current price if there are no tariff records).
    """
    today = (now or datetime.now(timezone.utc)).date()
    start, end = _days(year, now, live)
    finance = _finance(db)
    fallback_rate = max(0.0, float(finance.get('kwh_price_eur', 0.30) or 0))
    fallback_fee = max(0.0, float(finance.get('monthly_base_fee_eur', 0.0) or 0))
    tariffs = list(db.scalars(select(ElectricityTariffPeriod).where(ElectricityTariffPeriod.effective_date < end).order_by(ElectricityTariffPeriod.effective_date)).all())
    dates = [p.effective_date for p in tariffs]
    def tariff(day: date) -> tuple[float, float, bool]:
        idx = bisect_right(dates, day) - 1
        if idx >= 0:
            record = tariffs[idx]
            return record.price_per_kwh, record.monthly_base_fee, False
        if tariffs:
            record = tariffs[0]
            return record.price_per_kwh, record.monthly_base_fee, True
        return fallback_rate, fallback_fee, True

    data = list(db.scalars(select(DailyEnergySummary).where(DailyEnergySummary.date >= start, DailyEnergySummary.date < end)).all())
    if live and start <= today < end and not any(d.date == today for d in data):
        partial = calculate_day_summary(db, today)
        if partial.imported_kwh or partial.exported_kwh or partial.solar_kwh:
            data.append(partial)

    imported = exported = solar = consumed = cost = saved = 0.0
    estimated = False
    for day in data:
        imported += day.imported_kwh
        exported += day.exported_kwh
        solar += day.solar_kwh
        used = max(0.0, day.solar_kwh - day.exported_kwh)
        consumed += day.imported_kwh + used
        price, _, fallback = tariff(day.date)
        cost += day.imported_kwh * price
        saved += used * price
        estimated |= fallback

    # Base fee is billed even on zero-production days. Charge each elapsed day
    # as a fraction of that month's base fee; closed years cover all 12 months.
    cursor = start
    while cursor < end and data:
        _, fee, fallback = tariff(cursor)
        cost += fee / monthrange(cursor.year, cursor.month)[1]
        estimated |= fallback
        cursor += timedelta(days=1)

    current_price, _, _ = tariff(end - timedelta(days=1))
    return {
        'year': year, 'imported_kwh': imported, 'exported_kwh': exported,
        'solar_kwh': solar, 'consumption_kwh': consumed,
        'electricity_cost': cost, 'solar_savings': saved,
        'price_per_kwh': current_price, 'currency_code': finance.get('currency_code', 'EUR'),
        'covered_days': len(data), 'pricing_estimated': estimated, 'finalized': False,
    }


def snapshot_year(db: Session, year: int, now: datetime | None = None, *, finalize: bool = False, replace: bool = False) -> AnnualEnergySummary | None:
    """Idempotent close; never silently overwrite an already finalized year."""
    existing = db.get(AnnualEnergySummary, year)
    if existing is not None and existing.finalized and not replace:
        return existing
    data = build_summary(db, year, now, live=not finalize)
    if not data['covered_days']:
        return None
    if existing is None:
        existing = AnnualEnergySummary(year=year)
        db.add(existing)
    for key, value in data.items():
        setattr(existing, key, value)
    existing.finalized = finalize
    existing.updated_at = datetime.now(timezone.utc)
    db.flush()
    return existing


def close_previous_years(db: Session, now: datetime | None = None) -> None:
    """31 Dec snapshot and final closure after UTC midnight, including catch-up."""
    now = now or datetime.now(timezone.utc)
    today = now.date()
    min_year = db.scalar(select(func.min(DailyEnergySummary.date)))
    if min_year is not None:
        for year in range(min_year.year, today.year):
            snapshot_year(db, year, now, finalize=True)
    if today.month == 12 and today.day == 31:
        snapshot_year(db, today.year, now, finalize=False)
    db.commit()
