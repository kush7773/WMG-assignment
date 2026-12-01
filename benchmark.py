"""Measure a repeatable small-data baseline; not an academic pass threshold."""
from pathlib import Path
from statistics import median
from time import perf_counter
import platform
import tempfile

from campus_booking.analytics import AnalyticsService
from campus_booking.auth import AuthService
from campus_booking.database import Database
from campus_booking.seed import DEMO_FROM, DEMO_TO, DEMO_PASSWORD, seed_demo
from campus_booking.service import BookingService


def main():
    with tempfile.TemporaryDirectory() as folder:
        database = Database(Path(folder) / 'benchmark.sqlite')
        database.initialize()
        seed_demo(database)
        auth = AuthService(database)
        token = auth.login('staff', DEMO_PASSWORD)
        bookings, analytics = BookingService(database, auth), AnalyticsService(database, auth)
        print('Python:', platform.python_version())
        print('OS:', platform.platform())
        print('Data: 116 fictional bookings, 10 resources, 14 scheduled days.')
        print('Timing excludes seed, password hashing, login, charts and terminal rendering.')
        for name, operation in [('Search all records', lambda: bookings.search_bookings(token)),
                                ('Aggregate report', lambda: analytics.report(token, DEMO_FROM, DEMO_TO))]:
            operation()
            durations = []
            for _ in range(20):
                start = perf_counter()
                operation()
                durations.append((perf_counter() - start) * 1000)
            print(f'{name}: median={median(durations):.3f} ms, max={max(durations):.3f} ms (20 runs)')
        print('This baseline is machine-dependent, not a scalability proof or pass threshold.')


if __name__ == '__main__':
    main()
