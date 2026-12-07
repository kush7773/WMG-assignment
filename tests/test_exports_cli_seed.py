"""Output verification and scripted end-to-end menu acceptance tests."""
from pathlib import Path
import csv
import io
from unittest.mock import patch

from campus_booking.analytics import AnalyticsService
from campus_booking.cli import ConsoleApp
from campus_booking.database import Database
from campus_booking.errors import PermissionDenied, ValidationError
from campus_booking.exports import export_bookings, safe_csv_value, save_report
from campus_booking.seed import DEMO_PASSWORD, seed_demo
from .support import DatabaseTestCase, PASSWORD


class ExportTests(DatabaseTestCase):
    def test_booking_csv_and_formula_protection(self):
        self.make(reason='=1+1')
        path = Path(self.temp.name) / 'export' / 'bookings.csv'
        export_bookings(self.service, self.staff, path)
        with path.open(encoding='utf-8-sig', newline='') as stream:
            rows = list(csv.DictReader(stream))
        self.assertEqual(rows[0]['reason'], "'=1+1")
        self.assertEqual(rows[0]['status'], 'confirmed')
        self.assertNotIn('password_hash', rows[0])
        for value in ['+SUM(A1)', '-CMD()', '@SUM(A1)', '  =1+1']:
            self.assertTrue(safe_csv_value(value).startswith("'"))
        self.assertEqual(safe_csv_value(5), 5)
        self.assertEqual(safe_csv_value('Study'), 'Study')

    def test_csv_empty_still_has_header(self):
        path = Path(self.temp.name) / 'empty.csv'
        export_bookings(self.service, self.staff, path)
        with path.open(encoding='utf-8-sig', newline='') as stream:
            reader = csv.DictReader(stream)
            self.assertIn('booking_id', reader.fieldnames)
            self.assertEqual(list(reader), [])

    def test_unauthorised_export_creates_no_file(self):
        path = Path(self.temp.name) / 'not_created' / 'private.csv'
        with self.assertRaises(PermissionDenied):
            export_bookings(self.service, self.viewer, path)
        self.assertFalse(path.parent.exists())

    def test_report_png_json_and_tables(self):
        self.make()
        folder = Path(self.temp.name) / 'report'
        path = save_report(AnalyticsService(self.database, self.auth), self.viewer,
                           '2026-11-19', '2026-11-20', folder)
        html = path.read_text(encoding='utf-8')
        self.assertIn('not observed attendance', html)
        self.assertIn('Read chart data as a table', html)
        self.assertNotIn('Student One', html)
        for name in ['resource_demand.png', 'booking_trend.png', 'department_demand.png', 'start_hours.png']:
            self.assertEqual((folder / name).read_bytes()[:8], b'\x89PNG\r\n\x1a\n')
        self.assertTrue((folder / 'report.json').exists())
        self.assertTrue((folder / 'resources.csv').exists())

    def test_empty_report_is_renderable(self):
        path = save_report(AnalyticsService(self.database, self.auth), self.viewer,
                           '2026-11-19', '2026-11-19', Path(self.temp.name) / 'empty')
        self.assertIn('N/A (no bookings)', path.read_text(encoding='utf-8'))


class SeedTests(DatabaseTestCase):
    def test_seed_is_non_destructive(self):
        booking = self.make()
        self.assertFalse(seed_demo(self.database))
        self.assertEqual(self.service.get_booking(self.staff, booking.booking_id), booking)

    def test_clean_seed_is_repeatable_and_conflict_free(self):
        database = Database(Path(self.temp.name) / 'seed.sqlite')
        database.initialize()
        self.assertTrue(seed_demo(database))
        self.assertFalse(seed_demo(database))
        with database.connection() as connection:
            self.assertEqual(connection.execute('SELECT COUNT(*) FROM resources').fetchone()[0], 10)
            self.assertEqual(connection.execute('SELECT COUNT(*) FROM bookings').fetchone()[0], 231)
            clashes = connection.execute('''SELECT COUNT(*) FROM bookings a JOIN bookings b
                ON a.booking_id < b.booking_id AND a.resource_id = b.resource_id
                AND a.booking_date = b.booking_date AND a.start_time < b.end_time AND a.end_time > b.start_time
                JOIN booking_statuses sa ON sa.status_id = a.status_id
                JOIN booking_statuses sb ON sb.status_id = b.status_id
                WHERE sa.status_name != 'cancelled' AND sb.status_name != 'cancelled' ''').fetchone()[0]
            self.assertEqual(clashes, 0)

    def test_partial_seed_rejected_without_mutation(self):
        database = Database(Path(self.temp.name) / 'partial.sqlite')
        database.initialize()
        with database.connection(write=True) as connection:
            connection.execute("INSERT INTO departments VALUES (1, 'Existing')")
        with self.assertRaises(ValidationError):
            seed_demo(database)
        with database.connection() as connection:
            self.assertEqual(connection.execute('SELECT COUNT(*) FROM users').fetchone()[0], 0)


class ConsoleTests(DatabaseTestCase):
    def run_cli(self, answers, password=PASSWORD):
        answers = iter(answers)
        output = []
        def read(prompt):
            try:
                return next(answers)
            except StopIteration as error:
                raise AssertionError('Unexpected prompt: ' + prompt) from error
        app = ConsoleApp(self.database, Path(self.temp.name) / 'reports',
                         read=read, read_password=lambda prompt: password, write=output.append)
        code = app.run()
        self.assertIsNone(next(answers, None), 'Script contained unused input')
        return code, '\n'.join(output), app

    def test_create_update_cancel_delete_complete_menu(self):
        answers = ['admin', '4', '1', '1', '2026-11-19', '10:00', '11:00', 'Study',
                   '5', '1', '', '', '', '11:00', '12:00', 'Updated study',
                   '6', '1', 'cancelled', '7', '1', 'DELETE', '0']
        code, output, app = self.run_cli(answers)
        self.assertEqual(code, 0)
        self.assertIn('Created #1', output)
        self.assertIn('Updated #1', output)
        self.assertIn('Deleted booking', output)
        self.assertNotIn(PASSWORD, output)
        self.assertEqual(self.service.search_bookings(self.staff), [])
        self.assertEqual(app.auth._sessions, {})

    def test_resources_users_search_summary_and_audit_menu(self):
        self.make()
        answers = ['admin', '1', '2', '3', '', '', '', '', '', '', '', '',
                   '8', '2026-11-19', '2026-11-20', '11', '0']
        code, output, _ = self.run_cli(answers)
        self.assertEqual(code, 0)
        self.assertIn('Room A', output)
        self.assertIn('1 booking(s).', output)
        self.assertIn('effective_bookings: 1', output)
        self.assertIn("'action': 'create'", output)

    def test_error_recovery_and_no_delete_confirmation(self):
        self.make()
        code, output, _ = self.run_cli(['admin', '4', 'bad', '7', '1', 'NO', '99', '0'])
        self.assertEqual(code, 0)
        self.assertIn('Please enter an integer', output)
        self.assertIn('Deletion cancelled.', output)
        self.assertIn('Unknown menu choice', output)
        self.assertEqual(len(self.service.search_bookings(self.staff)), 1)

    def test_export_menu_and_viewer_rejection(self):
        self.make()
        code, output, _ = self.run_cli(['admin', '10', '', '', '', '', '', '', '', '', '0'])
        self.assertEqual(code, 0)
        self.assertIn('CSV saved:', output)
        code, output, _ = self.run_cli(['viewer', '2', '0'])
        self.assertEqual(code, 0)
        self.assertIn('Your role cannot perform', output)

    def test_report_menu(self):
        with patch('campus_booking.cli.save_report', return_value=Path('report.html')) as save:
            code, output, _ = self.run_cli(['viewer', '9', '2026-11-19', '2026-11-20', '0'])
        self.assertEqual(code, 0)
        self.assertIn('report.html', output)
        save.assert_called_once()

    def test_output_failure_and_database_failure_are_reported(self):
        with patch('campus_booking.cli.save_report', side_effect=OSError('Read-only folder')):
            code, output, _ = self.run_cli(['admin', '9', '', '', '0'])
        self.assertEqual(code, 0)
        self.assertIn('Output operation failed', output)
        import sqlite3
        with patch('campus_booking.service.BookingService.list_resources', side_effect=sqlite3.OperationalError('Locked')):
            code, output, _ = self.run_cli(['admin', '1', '0'])
        self.assertEqual(code, 0)
        self.assertIn('Database operation failed', output)

    def test_failed_login_and_input_end(self):
        code, output, _ = self.run_cli(['admin', 'admin', 'admin'], password='wrong')
        self.assertEqual(code, 1)
        self.assertIn('Three unsuccessful', output)
        app = ConsoleApp(self.database, self.temp.name, read=lambda prompt: (_ for _ in ()).throw(EOFError()), write=lambda message: None)
        self.assertEqual(app.run(), 0)

    def test_optional_id_validation_and_default_values(self):
        code, output, _ = self.run_cli(['admin', '3', '', '', 'invalid', '0'])
        self.assertEqual(code, 0)
        self.assertIn('integer ID or leave blank', output)

    def test_non_terminal_input_does_not_block_on_windows_console(self):
        output = []
        with patch('campus_booking.cli.sys.stdin.isatty', return_value=False), \
             patch('builtins.input', side_effect=['admin', PASSWORD, '0']):
            console = ConsoleApp(self.database, self.temp.name, write=output.append)
            self.assertEqual(console.run(), 0)
        self.assertTrue(any('may be visible' in line for line in output))
        self.assertNotIn(PASSWORD, '\n'.join(output))

