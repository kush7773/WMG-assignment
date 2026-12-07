"""Application startup and non-destructive demo initialisation."""
from contextlib import redirect_stdout
from pathlib import Path
import io
import tempfile
import unittest
from unittest.mock import patch

import app
from campus_booking.database import Database


class EntryPointTests(unittest.TestCase):
    def test_empty_database_explains_demo_flag(self):
        with tempfile.TemporaryDirectory() as folder:
            output = io.StringIO()
            with redirect_stdout(output):
                result = app.main(['--db', str(Path(folder) / 'empty.sqlite')])
            self.assertEqual(result, 1)
            self.assertIn('python app.py --demo', output.getvalue())

    def test_demo_startup_and_second_start_preserve_records(self):
        with tempfile.TemporaryDirectory() as folder:
            database_path = Path(folder) / 'demo.sqlite'
            args = ['--demo', '--db', str(database_path), '--reports', str(Path(folder) / 'reports')]
            output = io.StringIO()
            with patch('app.ConsoleApp.run', return_value=0), redirect_stdout(output):
                self.assertEqual(app.main(args), 0)
                self.assertEqual(app.main(args), 0)
            self.assertIn('Existing data kept', output.getvalue())
            with Database(database_path).connection() as connection:
                self.assertEqual(connection.execute('SELECT COUNT(*) FROM bookings').fetchone()[0], 231)

    def test_partial_database_startup_error(self):
        with tempfile.TemporaryDirectory() as folder:
            database = Database(Path(folder) / 'partial.sqlite')
            database.initialize()
            with database.connection(write=True) as connection:
                connection.execute("INSERT INTO departments VALUES (1, 'Existing')")
            output = io.StringIO()
            with redirect_stdout(output):
                result = app.main(['--demo', '--db', str(database.path)])
            self.assertEqual(result, 1)
            self.assertIn('Partial data found', output.getvalue())
