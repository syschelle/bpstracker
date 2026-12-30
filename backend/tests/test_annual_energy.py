"""Annual energy accounting and year-end snapshot regression tests.

Can run without PostgreSQL: DATABASE_URL=sqlite:////tmp/bpstracker-annual-tests.db
PYTHONPATH=backend pytest -q backend/tests/test_annual_energy.py
"""
from datetime import date, datetime, timezone

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.annual_energy import build_summary, close_previous_years, snapshot_year
from app.models import AnnualEnergySummary, AppSetting, Base, DailyEnergySummary, ElectricityTariffPeriod


@pytest.fixture
def db():
    engine = create_engine('sqlite://')
    Base.metadata.create_all(engine)
    with Session(engine) as session:
        session.add(AppSetting(key='finance', value={
            'kwh_price_eur': 0.30,
            'monthly_base_fee_eur': 10.0,
            'currency_code': 'EUR',
        }))
        session.add_all([
            DailyEnergySummary(date=date(2025, 12, 30), imported_kwh=10, exported_kwh=1, solar_kwh=5),
            DailyEnergySummary(date=date(2025, 12, 31), imported_kwh=20, exported_kwh=2, solar_kwh=7),
        ])
        session.commit()
        yield session
    engine.dispose()


def test_costs_self_consumption_and_monthly_base_fee(db):
    values = build_summary(db, 2025, datetime(2026, 1, 1, tzinfo=timezone.utc))
    assert values['imported_kwh'] == 30
    assert values['solar_kwh'] == 12
    assert values['consumption_kwh'] == 39  # import 30 + self-consumption 9
    assert values['electricity_cost'] == pytest.approx(129.0)  # 30*0.30 + 12*10
    assert values['solar_savings'] == pytest.approx(2.7)
    assert values['covered_days'] == 2
    assert values['pricing_estimated'] is True


def test_31_dec_snapshot_and_jan_1_closure_are_idempotent(db):
    last_day = datetime(2025, 12, 31, 23, 59, tzinfo=timezone.utc)
    close_previous_years(db, last_day)
    row = db.get(AnnualEnergySummary, 2025)
    assert row is not None and row.finalized is False
    close_previous_years(db, datetime(2026, 1, 1, 0, 5, tzinfo=timezone.utc))
    row = db.get(AnnualEnergySummary, 2025)
    assert row.finalized is True
    original = row.electricity_cost
    db.get(AppSetting, 'finance').value = {'kwh_price_eur': 0.5, 'monthly_base_fee_eur': 10.0}
    db.commit()
    close_previous_years(db, datetime(2026, 1, 2, tzinfo=timezone.utc))
    assert db.get(AnnualEnergySummary, 2025).electricity_cost == original


def test_dated_tariffs_and_explicit_recalculation(db):
    snapshot_year(db, 2025, datetime(2026, 1, 1, tzinfo=timezone.utc), finalize=True)
    db.commit()
    db.add_all([
        ElectricityTariffPeriod(effective_date=date(2025, 1, 1), price_per_kwh=0.2, monthly_base_fee=0),
        ElectricityTariffPeriod(effective_date=date(2025, 12, 31), price_per_kwh=0.4, monthly_base_fee=0),
    ])
    db.commit()
    snapshot_year(db, 2025, datetime(2026, 1, 1, tzinfo=timezone.utc), finalize=True, replace=True)
    db.commit()
    row = db.get(AnnualEnergySummary, 2025)
    assert row.electricity_cost == pytest.approx(10 * 0.2 + 20 * 0.4)
    assert row.solar_savings == pytest.approx(4 * 0.2 + 5 * 0.4)
    assert row.pricing_estimated is False


def test_earlier_tariff_period_is_marked_as_estimated(db):
    db.add(ElectricityTariffPeriod(effective_date=date(2025, 12, 31), price_per_kwh=0.4, monthly_base_fee=0))
    db.commit()
    values = build_summary(db, 2025, datetime(2026, 1, 1, tzinfo=timezone.utc))
    assert values['pricing_estimated'] is True
