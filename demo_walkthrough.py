"""Repeatable automated demonstration using a NEW temporary database every run.

This script is a demonstration, not evidence of a student stakeholder interview.
"""
from pathlib import Path
import argparse
import tempfile

from campus_booking.analytics import AnalyticsService
from campus_booking.auth import AuthService
from campus_booking.database import Database
from campus_booking.errors import ConflictError
from campus_booking.exports import save_report
from campus_booking.seed import DEMO_FROM, DEMO_TO, DEMO_PASSWORD, seed_demo
from campus_booking.service import BookingService


def main(output_directory=None):
    output_directory = Path(output_directory or Path(__file__).resolve().parent / 'reports' / 'walkthrough')
    with tempfile.TemporaryDirectory() as directory:
        database = Database(Path(directory) / 'walkthrough.sqlite')
        database.initialize()
        seed_demo(database)
        auth = AuthService(database)
        admin = auth.login('admin', DEMO_PASSWORD)
        staff = auth.login('staff', DEMO_PASSWORD)
        service = BookingService(database, auth)
        print('1. Created a separate fictional demo database.')
        booking = service.create_booking(staff, 1, 9, '2026-11-19', '10:00', '11:00', 'Demonstration booking')
        print('2. Created:', booking)
        try:
            service.create_booking(staff, 2, 9, '2026-11-19', '10:30', '11:30', 'Conflicting booking')
        except ConflictError as error:
            print('3. Overlap correctly rejected:', error)
        updated = service.update_booking(staff, booking.booking_id, user_id=1, resource_id=9,
                                         booking_date='2026-11-19', start_time='11:00', end_time='12:00',
                                         reason='Updated demonstration booking')
        print('4. Updated:', updated)
        service.set_status(staff, booking.booking_id, 'cancelled')
        replacement = service.create_booking(staff, 2, 9, '2026-11-19', '11:00', '12:00', 'Replacement')
        print('5. Cancelled original; slot is reusable:', replacement)
        service.delete_booking(admin, replacement.booking_id)
        print('6. Admin deleted the replacement; cancellation history and audit remain.')
        results = service.search_bookings(staff, resource_id=9, status='cancelled')
        print('7. Search returned cancelled booking:', results[0])
        analytics = AnalyticsService(database, auth)
        report = analytics.report(staff, DEMO_FROM, DEMO_TO)
        print('8. Summary:', report['summary'])
        path = save_report(analytics, staff, DEMO_FROM, DEMO_TO, output_directory)
        print('9. Open generated report:', path)
        auth.logout(staff)
        auth.logout(admin)
        print('10. Demo complete. Real application data was not modified.')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--output', type=Path)
    main(parser.parse_args().output)
