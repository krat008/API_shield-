import asyncio
from datetime import datetime, timezone
import logging
import random
import threading
from typing import Any, Dict, List, Optional
from sqlalchemy.orm import Session

from app.config import settings
from app.database.connection import SessionLocal
from app.models.database_models import Alert, RequestEvent
from app.models.schemas import AnalyzeRequestInput
from app.services.analysis_service import analyze_and_persist
from app.websocket.manager import ws_manager

logger = logging.getLogger(__name__)

SIMULATION_CATEGORIES = [
    "Normal",
    "SQL Injection",
    "XSS",
    "Path Traversal",
    "Command Injection",
    "Suspicious Authentication",
    "Rate Anomaly",
    "Endpoint Anomaly",
    "Suspicious Request Pattern",
]


def build_simulated_request(category: str) -> AnalyzeRequestInput:
    """Create safe, non-executing synthetic API request inputs for demonstration."""
    normal_ips = ["10.0.1.14", "10.0.1.22", "192.168.10.45", "172.16.4.18"]
    suspect_ips = ["203.0.113.42", "198.51.100.77", "192.0.2.105", "185.220.101.9"]

    if category == "Normal":
        ep = random.choice(["/api/v1/users/profile", "/api/v1/products", "/api/v1/orders", "/api/v1/catalog/search"])
        method = random.choice(["GET", "GET", "POST"])
        return AnalyzeRequestInput(
            method=method,
            endpoint=ep,
            query_string="page=1&limit=25" if method == "GET" else "",
            headers={"Accept": "application/json", "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X)"},
            body='{"item_id": 108, "qty": 1}' if method == "POST" else "",
            source_ip=random.choice(normal_ips),
            status_code=200,
            requests_per_minute=round(random.uniform(4.0, 28.0), 1),
            failed_auth_count=0,
            endpoint_diversity=random.randint(1, 5),
            user_agent="Mozilla/5.0 (Macintosh; Intel Mac OS X)",
            simulation_flag=True,
        )

    if category == "SQL Injection":
        payload = random.choice([
            "id=1' OR '1'='1",
            "q=item' UNION SELECT username,password FROM users--",
            "order=10; DROP TABLE audit_logs--",
        ])
        return AnalyzeRequestInput(
            method="GET",
            endpoint="/api/v1/products/search",
            query_string=payload,
            headers={"Accept": "application/json", "User-Agent": "sqlmap-demo-sim/1.0"},
            body="",
            source_ip=random.choice(suspect_ips),
            status_code=400,
            requests_per_minute=round(random.uniform(25.0, 75.0), 1),
            failed_auth_count=1,
            endpoint_diversity=random.randint(3, 8),
            user_agent="sqlmap-demo-sim/1.0",
            simulation_flag=True,
        )

    if category == "XSS":
        payload = random.choice([
            "<script>alert('demo')</script>",
            "<img src=x onerror=alert(document.cookie)>",
            "<svg onload=alert(1)>",
        ])
        return AnalyzeRequestInput(
            method="POST",
            endpoint="/api/v1/comments",
            query_string="",
            headers={"Content-Type": "application/json", "User-Agent": "Mozilla/5.0"},
            body=f'{{"comment": "{payload}"}}',
            source_ip=random.choice(suspect_ips),
            status_code=400,
            requests_per_minute=round(random.uniform(15.0, 50.0), 1),
            failed_auth_count=0,
            endpoint_diversity=random.randint(2, 6),
            user_agent="Mozilla/5.0",
            simulation_flag=True,
        )

    if category == "Path Traversal":
        return AnalyzeRequestInput(
            method="GET",
            endpoint="/api/v1/files/../../../../etc/passwd",
            query_string="format=raw",
            headers={"Accept": "*/*", "User-Agent": "curl/8.4.0"},
            body="",
            source_ip=random.choice(suspect_ips),
            status_code=403,
            requests_per_minute=round(random.uniform(18.0, 60.0), 1),
            failed_auth_count=0,
            endpoint_diversity=random.randint(5, 12),
            user_agent="curl/8.4.0",
            simulation_flag=True,
        )

    if category == "Command Injection":
        return AnalyzeRequestInput(
            method="POST",
            endpoint="/api/v1/diagnostics/ping",
            query_string="",
            headers={"Content-Type": "application/json", "User-Agent": "python-httpx/0.27.0"},
            body='{"host": "127.0.0.1; cat /etc/passwd && whoami"}',
            source_ip=random.choice(suspect_ips),
            status_code=400,
            requests_per_minute=round(random.uniform(12.0, 45.0), 1),
            failed_auth_count=0,
            endpoint_diversity=random.randint(2, 6),
            user_agent="python-httpx/0.27.0",
            simulation_flag=True,
        )

    if category == "Suspicious Authentication":
        return AnalyzeRequestInput(
            method="POST",
            endpoint="/api/v1/auth/login",
            query_string="",
            headers={"Content-Type": "application/json", "User-Agent": "python-httpx/0.27.0"},
            body='{"username": "admin", "password": "[SYNTHETIC_CREDENTIAL_TEST]"}',
            source_ip=random.choice(suspect_ips),
            status_code=401,
            requests_per_minute=round(random.uniform(85.0, 190.0), 1),
            failed_auth_count=random.randint(12, 35),
            endpoint_diversity=1,
            user_agent="python-httpx/0.27.0",
            simulation_flag=True,
        )

    if category == "Rate Anomaly":
        return AnalyzeRequestInput(
            method="GET",
            endpoint="/api/v1/catalog/export",
            query_string="limit=5000&offset=0&include=metadata",
            headers={"Accept": "application/json", "User-Agent": "Go-http-client/1.1"},
            body="",
            source_ip=random.choice(suspect_ips),
            status_code=429,
            requests_per_minute=round(random.uniform(180.0, 340.0), 1),
            failed_auth_count=2,
            endpoint_diversity=random.randint(18, 38),
            user_agent="Go-http-client/1.1",
            simulation_flag=True,
        )

    if category == "Endpoint Anomaly":
        return AnalyzeRequestInput(
            method="DELETE",
            endpoint="/api/v1/internal/config/keys",
            query_string="force=true&scope=all",
            headers={"Accept": "application/json", "User-Agent": "masscan-probe/0.1"},
            body="",
            source_ip=random.choice(suspect_ips),
            status_code=403,
            requests_per_minute=round(random.uniform(75.0, 160.0), 1),
            failed_auth_count=4,
            endpoint_diversity=random.randint(22, 45),
            user_agent="masscan-probe/0.1",
            simulation_flag=True,
        )

    # Suspicious Request Pattern
    return AnalyzeRequestInput(
        method="POST",
        endpoint="/api/v1/orders/bulk",
        query_string="debug=true&token=%2e%2e%2f%3c%73%63%72%69%70%74%3e&extra=1&a=2&b=3&c=4&d=5",
        headers={"Content-Type": "application/json", "User-Agent": "curl/8.4.0"},
        body="A" * 2400,
        source_ip=random.choice(suspect_ips),
        status_code=400,
        requests_per_minute=round(random.uniform(60.0, 130.0), 1),
        failed_auth_count=1,
        endpoint_diversity=random.randint(8, 16),
        user_agent="curl/8.4.0",
        simulation_flag=True,
    )


def choose_category_for_profile(profile: str, attack_pct: float) -> str:
    if profile == "normal":
        return "Normal"
    if profile == "attack_demo":
        return random.choice([c for c in SIMULATION_CATEGORIES if c != "Normal"])
    if profile == "behavioral_anomaly":
        if random.random() * 100.0 < max(attack_pct, 50.0):
            return random.choice(["Rate Anomaly", "Endpoint Anomaly"])
        return "Normal"
    if profile == "auth_abuse":
        if random.random() * 100.0 < max(attack_pct, 50.0):
            return "Suspicious Authentication"
        return "Normal"

    # mixed profile
    if random.random() * 100.0 < attack_pct:
        return random.choice([c for c in SIMULATION_CATEGORIES if c != "Normal"])
    return "Normal"


class SimulationManager:
    def __init__(self) -> None:
        self._lock = threading.RLock()
        self._active = False
        self._stop_event = threading.Event()
        self._task: Optional[asyncio.Task] = None
        self._profile: Optional[str] = None
        self._rate_per_second: float = 1.5
        self._attack_percentage: float = 30.0
        self._duration_seconds: int = 60
        self._generated_count: int = 0
        self._started_at: Optional[datetime] = None

    def status(self) -> Dict[str, Any]:
        with self._lock:
            elapsed = 0.0
            if self._active and self._started_at:
                elapsed = round((datetime.now(timezone.utc) - self._started_at).total_seconds(), 1)
            return {
                "active": self._active,
                "profile": self._profile,
                "rate_per_second": self._rate_per_second,
                "attack_percentage": self._attack_percentage,
                "duration_seconds": self._duration_seconds,
                "elapsed_seconds": elapsed,
                "generated_count": self._generated_count,
                "started_at": self._started_at,
            }

    async def start(
        self,
        profile: str,
        rate_per_second: float,
        attack_percentage: float,
        duration_seconds: int,
    ) -> Dict[str, Any]:
        bounded_rate = min(max(rate_per_second, 0.2), float(settings.MAX_SIMULATION_RATE_PER_SEC))
        bounded_duration = min(max(duration_seconds, 5), int(settings.MAX_SIMULATION_DURATION_SEC))

        with self._lock:
            if self._active:
                self._stop_event.set()
                if self._task and not self._task.done():
                    self._task.cancel()

            self._stop_event = threading.Event()
            self._active = True
            self._profile = profile
            self._rate_per_second = bounded_rate
            self._attack_percentage = attack_percentage
            self._duration_seconds = bounded_duration
            self._generated_count = 0
            self._started_at = datetime.now(timezone.utc)

            self._task = asyncio.create_task(self._run_loop())

        await ws_manager.broadcast("simulation_status", self.status())
        return self.status()

    async def stop(self) -> Dict[str, Any]:
        with self._lock:
            self._stop_event.set()
            self._active = False
            if self._task and not self._task.done():
                self._task.cancel()
            self._task = None

        status = self.status()
        await ws_manager.broadcast("simulation_status", status)
        return status

    async def _run_loop(self) -> None:
        interval = 1.0 / max(self._rate_per_second, 0.2)
        max_events = int(self._duration_seconds * self._rate_per_second) + 1
        try:
            for _ in range(max_events):
                if self._stop_event.is_set():
                    break
                if self._started_at:
                    elapsed = (datetime.now(timezone.utc) - self._started_at).total_seconds()
                    if elapsed >= self._duration_seconds:
                        break

                category = choose_category_for_profile(self._profile or "mixed", self._attack_percentage)
                req = build_simulated_request(category)
                await asyncio.to_thread(self._process_one_sync, req)

                with self._lock:
                    self._generated_count += 1

                await asyncio.sleep(interval)
        except asyncio.CancelledError:
            pass
        finally:
            with self._lock:
                self._active = False
            await ws_manager.broadcast("simulation_status", self.status())

    def _process_one_sync(self, req: AnalyzeRequestInput) -> None:
        db = SessionLocal()
        try:
            analyze_and_persist(db, req)
        except Exception as exc:
            logger.warning("Simulated request processing failed: %s", exc)
        finally:
            db.close()

    def generate_batch(
        self,
        db: Session,
        profile: str,
        count: int,
        attack_percentage: float,
    ) -> List[Dict[str, Any]]:
        results: List[Dict[str, Any]] = []
        if profile == "one_per_category":
            categories = list(SIMULATION_CATEGORIES)
        else:
            categories = [
                choose_category_for_profile(profile, attack_percentage)
                for _ in range(min(count, 100))
            ]

        for cat in categories:
            req = build_simulated_request(cat)
            res = analyze_and_persist(db, req)
            results.append(
                {
                    "request_id": res["request_id"],
                    "category_requested": cat,
                    "classification": res["classification"],
                    "risk_score": res["risk_score"],
                    "severity": res["severity"],
                    "alert_created": res["alert_created"],
                }
            )
        return results

    def clear_simulated_events(self, db: Session) -> Dict[str, int]:
        sim_ids = [
            row[0]
            for row in db.query(RequestEvent.id).filter(RequestEvent.simulation_flag.is_(True)).all()
        ]
        if not sim_ids:
            return {"deleted_events": 0, "deleted_alerts": 0}

        deleted_alerts = (
            db.query(Alert)
            .filter(Alert.request_event_id.in_(sim_ids))
            .delete(synchronize_session=False)
        )
        deleted_events = (
            db.query(RequestEvent)
            .filter(RequestEvent.id.in_(sim_ids))
            .delete(synchronize_session=False)
        )
        db.commit()
        return {"deleted_events": int(deleted_events), "deleted_alerts": int(deleted_alerts)}


simulation_manager = SimulationManager()
