from __future__ import annotations

from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field

from .models import DevicePurpose, DeviceType, UserRole


class TokenResponse(BaseModel):
    access_token: str | None = None
    token_type: str = 'cookie'
    requires_2fa: bool = False
    challenge_token: str | None = None




class InstallStatusResponse(BaseModel):
    install_required: bool
    default_language: str = Field(default='de', pattern=r'^[a-z]{2}([_-][a-z0-9]+)?$')


class InstallAdminRequest(BaseModel):
    username: str = Field(min_length=1, max_length=80, pattern=r'^[A-Za-z0-9_.-]+$')
    password: str = Field(min_length=8, max_length=256)
    confirm_password: str = Field(min_length=8, max_length=256)
    secret_key: str = Field(min_length=1, max_length=512)
    language: str = Field(default='de', pattern=r'^[a-z]{2}([_-][a-z0-9]+)?$')


class InstallCompleteResponse(BaseModel):
    ok: bool = True

class LoginRequest(BaseModel):
    username: str = Field(min_length=1, max_length=80)
    password: str


class TwoFaVerifyRequest(BaseModel):
    challenge_token: str
    code: str = Field(min_length=6, max_length=32)


class TwoFaEnableRequest(BaseModel):
    code: str = Field(min_length=6, max_length=8)


class UserRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    username: str
    role: UserRole
    is_active: bool
    totp_enabled: bool
    created_at: datetime


class TwoFaEnableResponse(UserRead):
    recovery_codes: list[str] = Field(default_factory=list)


class UserCredentialUpdate(BaseModel):
    username: str = Field(min_length=1, max_length=80, pattern=r'^[A-Za-z0-9_.-]+$')
    password: str | None = Field(default=None, min_length=8, max_length=256)


class DeviceBase(BaseModel):
    name: str
    device_type: DeviceType = DeviceType.auto
    purpose: DevicePurpose = DevicePurpose.auto
    host: str = Field(max_length=255)
    username: str | None = None
    is_active: bool = True
    poll_interval_seconds: int = Field(default=30, ge=5, le=3600)
    channel: int | None = Field(default=None, ge=0, le=8)


class DeviceCreate(DeviceBase):
    password: str | None = None


class DeviceUpdate(BaseModel):
    name: str | None = None
    device_type: DeviceType | None = None
    purpose: DevicePurpose | None = None
    host: str | None = Field(default=None, max_length=255)
    username: str | None = None
    password: str | None = None
    clear_password: bool = False
    is_active: bool | None = None
    poll_interval_seconds: int | None = Field(default=None, ge=5, le=3600)
    channel: int | None = Field(default=None, ge=0, le=8)


class DeviceStatusRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    online: bool
    detected_model: str | None = None
    generation: str | None = None
    firmware: str | None = None
    last_success_at: datetime | None = None
    last_error_at: datetime | None = None
    last_error: str | None = None
    raw_info: dict[str, Any] | None = None


class DeviceRead(DeviceBase):
    model_config = ConfigDict(from_attributes=True)

    id: int
    created_at: datetime
    updated_at: datetime
    status: DeviceStatusRead | None = None


class MeasurementRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    timestamp: datetime
    device_id: int
    source_type: str
    channel: int | None = None
    phase: str | None = None
    power_w: float | None = None
    voltage_v: float | None = None
    current_a: float | None = None
    power_factor: float | None = None
    frequency_hz: float | None = None
    energy_import_wh: float | None = None
    energy_export_wh: float | None = None
    total_power_w: float | None = None


class FinanceSettings(BaseModel):
    kwh_price_eur: float = Field(default=0.30, ge=0, le=10)
    monthly_base_fee_eur: float = Field(default=0.0, ge=0, le=10000)
    investment_cost_eur: float = Field(default=0.0, ge=0, le=1_000_000)
    battery_analysis_enabled: bool = False
    battery_cost_eur: float = Field(default=0.0, ge=0, le=1_000_000)
    battery_capacity_kwh: float = Field(default=0.0, ge=0, le=1000)
    battery_roundtrip_efficiency: float = Field(default=0.85, ge=0.5, le=1.0)
    currency_code: str = Field(default='EUR', pattern=r'^(EUR|USD|GBP)$')


class UiSettings(BaseModel):
    language: str = Field(default='de', pattern=r'^[a-z]{2}([_-][a-z0-9]+)?$')
    timezone: str = Field(default='Europe/Berlin', max_length=64)


class RetentionSettings(BaseModel):
    raw_retention_days: int = Field(default=30, ge=7, le=3650)
    daily_aggregates_forever: bool = True
    effective_raw_retention_hours: int | None = Field(default=None, ge=1, le=3650 * 24)
    live_data_max_hours: int | None = Field(default=None, ge=1, le=3650 * 24)
    pi_zero_2w_mode: bool = False




class LoginSecurityUpdate(BaseModel):
    model_config = ConfigDict(extra='forbid')

    enabled: bool = False
    max_failed_attempts: int = Field(default=5, ge=3, le=20)
    block_minutes: int = Field(default=15, ge=1, le=1440)
    notify_on_block: bool = False


class LoginSecuritySettings(LoginSecurityUpdate):
    # Read-only effective deployment value sourced from BPSTRACKER_TRUSTED_PROXIES.
    trusted_proxies: list[str] = Field(default_factory=list, max_length=32)


class ClientIpDiagnostic(BaseModel):
    direct_ip: str
    x_real_ip: str | None = None
    x_forwarded_for: str | None = None
    forwarded_chain: list[str] = Field(default_factory=list)
    resolved_client_ip: str
    trusted_proxies: list[str] = Field(default_factory=list)
    immediate_proxy_accepted: bool = False

class NotificationSettings(BaseModel):
    enabled: bool = False
    provider: str = Field(default='pushover', pattern=r'^(pushover|gotify)$')
    system_alerts_enabled: bool = True
    stale_minutes: int = Field(default=10, ge=2, le=1440)
    recovery_notifications: bool = True
    daily_report_enabled: bool = False
    daily_report_time: str = Field(default='23:55', pattern=r'^(?:[01]\d|2[0-3]):[0-5]\d$')
    pushover_user_key: str | None = Field(default=None, max_length=128)
    pushover_api_token: str | None = Field(default=None, max_length=128)
    pushover_device: str | None = Field(default=None, max_length=25, pattern=r'^[A-Za-z0-9_-]{0,25}$')
    pushover_user_key_set: bool = False
    pushover_api_token_set: bool = False
    gotify_url: str | None = Field(default=None, max_length=2000)
    gotify_token: str | None = Field(default=None, max_length=512)
    gotify_token_set: bool = False


class NotificationTestResponse(BaseModel):
    ok: bool = True
    message: str = 'Test notification sent'


class KindleDisplaySettings(BaseModel):
    enabled: bool = True


class CurrentValuesApiSettings(BaseModel):
    enabled: bool = False


class PublicDashboardSettings(BaseModel):
    enabled: bool = False
    meter_number: str | None = Field(default=None, max_length=80)


class OrtnetzSettings(BaseModel):
    enabled: bool = False
    device_id: int | None = Field(default=None, ge=1)
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    plant_capacity_kwp: float | None = Field(default=None, gt=0, le=1000)


class OrtnetzStatus(BaseModel):
    enabled: bool = False
    last_attempt_at: datetime | None = None
    last_success_at: datetime | None = None
    last_http_status: int | None = None
    last_frequency_hz: float | None = None
    last_response: dict[str, Any] | None = None
    last_error: str | None = None


class SimulationSettings(BaseModel):
    enabled: bool = False
    pv_peak_w: float = Field(default=800.0, ge=100, le=5000)
    baseload_day_w: float = Field(default=155.0, ge=0, le=5000)
    baseload_night_w: float = Field(default=90.0, ge=0, le=5000)
    household_profile: str = 'two_person_household'




class AirSensorSettings(BaseModel):
    enabled: bool = False
    host: str | None = Field(default=None, max_length=255)
    altitude_m: float | None = Field(default=None, ge=-500, le=9000)
    weather_underground_enabled: bool = False
    weather_underground_station_id: str | None = Field(default=None, max_length=80)
    weather_underground_api_key: str | None = Field(default=None, max_length=255)
    weather_underground_api_key_set: bool = False
    weather_underground_upload_url: str | None = Field(default=None, max_length=2000)


class AirSensorCurrent(BaseModel):
    enabled: bool = False
    configured: bool = False
    ok: bool = False
    cached: bool = False
    temperature_c: float | None = None
    humidity_percent: float | None = None
    dew_point_c: float | None = None
    pressure_hpa: float | None = None
    pressure_sea_level_hpa: float | None = None
    sds_p1: float | None = None
    sds_p2: float | None = None
    age_seconds: int | None = None
    software_version: str | None = None
    last_success_at: datetime | None = None
    last_error: str | None = None
    weather_underground_last_ok: bool | None = None
    weather_underground_last_status: int | None = None
    weather_underground_last_response: str | None = None
    weather_underground_last_at: datetime | None = None


class TestDeviceResponse(BaseModel):
    ok: bool
    detected_type: str | None = None
    generation: str | None = None
    model: str | None = None
    message: str
    raw: dict[str, Any] | None = None


class SummaryResponse(BaseModel):
    current_grid_power_w: float | None = None
    current_solar_power_w: float | None = None
    current_total_power_w: float | None = None
    imported_today_kwh: float | None = None
    exported_today_kwh: float | None = None
    solar_today_kwh: float | None = None
    imported_total_kwh: float | None = None
    exported_total_kwh: float | None = None
    solar_total_kwh: float | None = None
    kwh_price_eur: float = 0.0
    investment_cost_eur: float = 0.0
    battery_analysis_enabled: bool = False
    battery_cost_eur: float = 0.0
    battery_capacity_kwh: float = 0.0
    battery_roundtrip_efficiency: float = 0.85
    battery_remaining_bps_investment_eur: float | None = None
    battery_combined_investment_eur: float | None = None
    battery_combined_payback_days: float | None = None
    battery_combined_payback_years: float | None = None
    battery_usable_surplus_today_kwh: float | None = None
    battery_savings_today_eur: float | None = None
    battery_savings_total_potential_eur: float | None = None
    battery_payback_days: float | None = None
    battery_payback_years: float | None = None
    battery_worthwhile: bool | None = None
    currency_code: str = 'EUR'
    consumption_cost_today_eur: float | None = None
    savings_today_eur: float | None = None
    savings_total_eur: float | None = None
    remaining_to_breakeven_eur: float | None = None
    breakeven_progress_percent: float | None = None
    estimated_breakeven_days: float | None = None
    estimated_breakeven_date: datetime | None = None
    last_measurement_at: datetime | None = None
    device_count: int
    online_device_count: int
    raw_retention_days: int = 30
    public_meter_number: str | None = None


class HistoryPoint(BaseModel):
    timestamp: datetime
    device_id: int = 0
    source_type: str = 'aggregate_power'
    channel: int | None = None
    phase: str | None = None
    power_w: float | None = None
    total_power_w: float | None = None
    solar_power_w: float | None = None
    grid_power_w: float | None = None


class HistoryTotalsResponse(BaseModel):
    imported_kwh: float | None = None
    exported_kwh: float | None = None
    solar_kwh: float | None = None


class HistorySeriesResponse(BaseModel):
    points: list[HistoryPoint] = Field(default_factory=list)
    totals: HistoryTotalsResponse = Field(default_factory=HistoryTotalsResponse)


class BackupCreateRequest(BaseModel):
    password: str = Field(min_length=12, max_length=1024)
    confirm_password: str = Field(min_length=12, max_length=1024)


class BackupInfo(BaseModel):
    filename: str
    size_bytes: int
    created_at: datetime
