"""Known-answer analytics tests, specified before analytics implementation."""
from campus_booking.analytics import AnalyticsService
from campus_booking.errors import AuthenticationError, ValidationError
from .support import DatabaseTestCase


class AnalyticsTests(DatabaseTestCase):
    def setUp(self):
        super().setUp()
        self.analytics = AnalyticsService(self.database, self.auth)

    def report(self, start='2026-11-19', end='2026-11-20'):
        return self.analytics.report(self.viewer, start, end)

    def test_empty_data_and_zero_denominator(self):
        result = self.report()
        self.assertEqual(result['summary']['total_bookings'], 0)
        self.assertIsNone(result['summary']['cancellation_rate'])
        self.assertEqual(len(result['resources']), 4)
        self.assertTrue(all(row['booking_count'] == 0 for row in result['resources']))
        self.assertEqual([row['booking_count'] for row in result['daily']], [0, 0])

    def test_known_counts_hours_cancelled_and_zero_resources(self):
        self.make()
        second = self.make(start_time='11:00', end_time='12:00')
        self.service.set_status(self.staff, second.booking_id, 'completed')
        third = self.make(start_time='12:00', end_time='13:00')
        self.service.set_status(self.staff, third.booking_id, 'cancelled')
        result = self.report()
        summary = result['summary']
        self.assertEqual(summary['total_bookings'], 3)
        self.assertEqual(summary['effective_bookings'], 2)
        self.assertEqual(summary['cancelled_bookings'], 1)
        self.assertAlmostEqual(summary['cancellation_rate'], 1 / 3)
        self.assertEqual(summary['booked_hours'], 2.0)
        by_id = {row['resource_id']: row for row in result['resources']}
        self.assertEqual(by_id[1]['booking_count'], 2)
        self.assertEqual(by_id[1]['booked_hours'], 2)
        self.assertEqual(by_id[2]['booking_count'], 0)
        self.assertEqual(result['daily'][0]['booking_count'], 2)
        self.assertEqual(result['departments'][0]['booking_count'], 2)
        self.assertEqual(result['courses'][0]['booking_count'], 2)
        self.assertEqual(sum(row['booking_count'] for row in result['hours']), 2)

    def test_date_window_inclusive_and_scheduled_not_created(self):
        self.make(booking_date='2026-11-18')
        self.make(booking_date='2026-11-19')
        self.make(booking_date='2026-11-20')
        self.make(booking_date='2026-11-21')
        self.assertEqual(self.report()['summary']['total_bookings'], 2)
        self.assertEqual(self.report('2026-11-20', '2026-11-20')['summary']['total_bookings'], 1)

    def test_summary_and_tables_reconcile(self):
        self.make()
        self.make(user_id=2, resource_id=2, start_time='14:00', end_time='15:30')
        result = self.report()
        for key in ['resources', 'daily', 'departments', 'courses', 'hours']:
            self.assertEqual(sum(row['booking_count'] for row in result[key]), result['summary']['effective_bookings'])
        self.assertEqual(result['summary']['booked_hours'], 2.5)

    def test_aggregate_output_has_no_individual_records(self):
        self.make(reason='PRIVATE_REASON_DO_NOT_SHOW')
        result = repr(self.report())
        self.assertNotIn('PRIVATE_REASON_DO_NOT_SHOW', result)
        self.assertNotIn('Student One', result)
        self.assertNotIn('password_hash', result)

    def test_invalid_window_and_session(self):
        for start, end in [('bad', '2026-11-20'), ('2026-11-20', '2026-11-19'), ('2020-01-01', '2026-11-20')]:
            with self.subTest(start=start), self.assertRaises(ValidationError):
                self.report(start, end)
        with self.assertRaises(AuthenticationError):
            self.analytics.report('forged', '2026-11-19', '2026-11-20')
