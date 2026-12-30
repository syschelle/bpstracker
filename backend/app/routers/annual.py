from __future__ import annotations

import csv
import io
from datetime import date, datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..annual_energy import build_summary, snapshot_year
from ..database import get_db
from ..models import AnnualEnergySummary, DailyEnergySummary, ElectricityTariffPeriod, User
from ..security import get_current_user, require_admin

router = APIRouter(prefix='/api/annual', tags=['annual'])


def serialize(row: AnnualEnergySummary) -> dict:
    return {
        'year': row.year, 'imported_kwh': row.imported_kwh,
        'exported_kwh': row.exported_kwh, 'solar_kwh': row.solar_kwh,
        'consumption_kwh': row.consumption_kwh,
        'electricity_cost': row.electricity_cost, 'solar_savings': row.solar_savings,
        'price_per_kwh': row.price_per_kwh, 'currency_code': row.currency_code,
        'covered_days': row.covered_days, 'finalized': row.finalized,
        'pricing_estimated': row.pricing_estimated,
        'updated_at': row.updated_at.isoformat() if row.updated_at else None,
    }


def annual_rows(db: Session) -> list[dict]:
    now = datetime.now(timezone.utc)
    current_year = now.year
    # Reuse immutable closed snapshots, but keep the current year's figures live.
    stored = {r.year: serialize(r) for r in db.scalars(select(AnnualEnergySummary).where(AnnualEnergySummary.year < current_year)).all()}
    year_floor = db.scalar(select(func.min(DailyEnergySummary.date)))
    if year_floor:
        for year in range(year_floor.year, current_year):
            if year not in stored:
                sample = build_summary(db, year, now)
                if sample['covered_days']:
                    stored[year] = sample
    sample = build_summary(db, current_year, now, live=True)
    if sample['covered_days']:
        stored[current_year] = sample
    return [stored[k] for k in sorted(stored, reverse=True)]


@router.get('')
def list_annual(_: User = Depends(get_current_user), db: Session = Depends(get_db)) -> list[dict]:
    return annual_rows(db)


@router.get('/export.csv')
def export_annual(_: User = Depends(get_current_user), db: Session = Depends(get_db)) -> Response:
    rows = annual_rows(db)
    output = io.StringIO()
    fields = ['year', 'consumption_kwh', 'solar_kwh', 'electricity_cost', 'solar_savings', 'imported_kwh', 'exported_kwh', 'currency_code', 'price_per_kwh', 'covered_days', 'finalized']
    writer = csv.DictWriter(output, fieldnames=fields, extrasaction='ignore')
    writer.writeheader()
    writer.writerows(rows)
    return Response(content='\ufeff' + output.getvalue(), media_type='text/csv; charset=utf-8', headers={'Content-Disposition': 'attachment; filename="bpstracker-annual.csv"'})


@router.post('/{year}/recalculate')
def recalculate(year: int, _: User = Depends(require_admin), db: Session = Depends(get_db)) -> dict:
    now = datetime.now(timezone.utc)
    if year < 2000 or year >= now.year:
        raise HTTPException(status_code=400, detail='Only closed years may be recalculated')
    # Explicit admin action. A closed year with missing daily data must not be overwritten with zeros.
    result = snapshot_year(db, year, now, finalize=True, replace=True)
    if result is None:
        db.rollback()
        raise HTTPException(status_code=404, detail='No daily energy data for this year')
    db.commit()
    db.refresh(result)
    return serialize(result)


class TariffUpdate(BaseModel):
    price_per_kwh: float = Field(ge=0, le=10)
    monthly_base_fee: float = Field(default=0, ge=0, le=10000)


@router.get('/tariffs')
def list_tariffs(_: User = Depends(get_current_user), db: Session = Depends(get_db)) -> list[dict]:
    return [dict(effective_date=r.effective_date.isoformat(), price_per_kwh=r.price_per_kwh,
                 monthly_base_fee=r.monthly_base_fee)
            for r in db.scalars(select(ElectricityTariffPeriod).order_by(ElectricityTariffPeriod.effective_date)).all()]


@router.put('/tariffs/{effective_date}')
def save_tariff(effective_date: date, payload: TariffUpdate, _: User = Depends(require_admin), db: Session = Depends(get_db)) -> dict:
    if effective_date.year < 2000 or effective_date.year > datetime.now(timezone.utc).year + 1:
        raise HTTPException(status_code=400, detail='Tariff effective date is outside allowed years')
    row = db.get(ElectricityTariffPeriod, effective_date)
    if row is None:
        row = ElectricityTariffPeriod(effective_date=effective_date)
        db.add(row)
    row.price_per_kwh = payload.price_per_kwh
    row.monthly_base_fee = payload.monthly_base_fee
    db.commit()
    return {'effective_date': effective_date.isoformat(), **payload.model_dump()}


@router.delete('/tariffs/{effective_date}')
def delete_tariff(effective_date: date, _: User = Depends(require_admin), db: Session = Depends(get_db)) -> dict:
    row = db.get(ElectricityTariffPeriod, effective_date)
    if row is None:
        raise HTTPException(status_code=404, detail='Tariff not found')
    db.delete(row)
    db.commit()
    return {'ok': True}
