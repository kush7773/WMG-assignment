"""Shared isolated fixtures; every test gets a different database file."""
from pathlib import Path
import tempfile
import unittest

from campus_booking.auth import AuthService, hash_password
from campus_booking.database import Database
from campus_booking.service import BookingService

PASSWORD = 'Test-Password-2026!'
HASH = hash_password(PASSWORD)


class DatabaseTestCase(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.database = Database(Path(self.temp.name) / 'test.sqlite')
        self.database.initialize()
        with self.database.connection(write=True) as connection:
            connection.executemany('INSERT INTO departments VALUES (?, ?)', [(1, 'Engineering'), (2, 'Science')])
            connection.executemany('INSERT INTO courses VALUES (?, ?, ?)', [(1, 'AI', 1), (2, 'Physics', 2)])
            rows = [(1, 'Student One', 'student', 1, 1, None, None, 1),
                    (2, 'Student Two', 'student', 2, 2, None, None, 1),
                    (3, 'Inactive Student', 'student', 1, 1, None, None, 0),
                    (100, 'Admin', 'admin', 1, None, 'admin', HASH, 1),
                    (101, 'Staff', 'staff', 1, None, 'staff', HASH, 1),
                    (102, 'Viewer', 'viewer', 2, None, 'viewer', HASH, 1),
                    (103, 'Inactive Operator', 'staff', 1, None, 'inactive', HASH, 0),
                    (104, 'Not Operator', 'student', 1, 1, 'student', HASH, 1)]
            connection.executemany('INSERT INTO users VALUES (?, ?, ?, ?, ?, ?, ?, ?)', rows)
            connection.executemany('INSERT INTO resources VALUES (?, ?, ?, ?, ?)',
                                   [(1, 'Room A', 'Study room', 1, 1), (2, 'Room B', 'Lab', 2, 1),
                                    (3, 'No bookings', 'Equipment', 1, 1), (4, 'Closed room', 'Study room', 1, 0)])
        self.auth = AuthService(self.database)
        self.admin = self.auth.login('admin', PASSWORD)
        self.staff = self.auth.login('staff', PASSWORD)
        self.viewer = self.auth.login('viewer', PASSWORD)
        self.service = BookingService(self.database, self.auth)

    def make(self, **overrides):
        values = dict(user_id=1, resource_id=1, booking_date='2026-11-19',
                      start_time='10:00', end_time='11:00', reason='Study')
        values.update(overrides)
        return self.service.create_booking(self.staff, **values)
