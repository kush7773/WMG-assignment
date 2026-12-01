"""Deterministic fictional data. Never seed over existing user records."""
from datetime import date, timedelta

from .auth import hash_password
from .errors import ValidationError

DEMO_PASSWORD = 'Demo-Booking-2026!'
DEMO_FROM = '2026-11-16'
DEMO_TO = '2026-12-13'


def seed_demo(database):
    """Seed an empty schema; return False on an existing dataset, without edits."""
    with database.connection(write=True) as connection:
        if connection.execute('SELECT COUNT(*) FROM users').fetchone()[0]:
            return False
        # Avoid guessing how to merge a partially populated external database.
        if any(connection.execute('SELECT COUNT(*) FROM ' + table).fetchone()[0]
               for table in ('departments', 'courses', 'resources', 'bookings')):
            raise ValidationError('Partial data found. Use a new database path for the demo.')
        connection.executemany('INSERT INTO departments VALUES (?, ?)',
                               [(1, 'WMG'), (2, 'Computer Science'), (3, 'Physics')])
        connection.executemany('INSERT INTO courses VALUES (?, ?, ?)',
                               [(1, 'Artificial Intelligence', 1), (2, 'Computer Science', 2), (3, 'Physics', 3)])
        sample_names = ('Amelia Hart', 'Noah Patel', 'Isla Chen', 'Oliver Reed',
                        'Maya Thompson', 'Ethan Clarke', 'Sofia Ahmed', 'Leo Bennett',
                        'Ava Morgan', 'Rohan Shah', 'Grace Williams', 'Daniel Kim')
        users = [(i, name, 'student', (i - 1) % 3 + 1,
                  (i - 1) % 3 + 1, None, None, 1) for i, name in enumerate(sample_names, 1)]
        for user_id, username, role in [(100, 'admin', 'admin'), (101, 'staff', 'staff'), (102, 'viewer', 'viewer')]:
            display_name = {'admin': 'Site Administrator', 'staff': 'Facilities Team', 'viewer': 'Planning Office'}[role]
            users.append((user_id, display_name, role, 1, None, username, hash_password(DEMO_PASSWORD), 1))
        connection.executemany('INSERT INTO users VALUES (?, ?, ?, ?, ?, ?, ?, ?)', users)
        # Fictional room identifiers inspired by WMG's real facilities.
        resources = [(1, 'IMC Project Studio 01', 'Study room', 1, 1),
                     (2, 'IMC Collaboration Suite', 'Study room', 1, 1),
                     (3, 'IDL Digital Workshop', 'Computer lab', 2, 1),
                     (4, 'IDL Creative Lab', 'Computer lab', 2, 1),
                     (5, 'Immersive Media Kit 01', 'Equipment', 1, 1),
                     (6, 'MEC Materials Station', 'Equipment', 3, 1),
                     (7, 'WMG Academic Skills Suite', 'Support session', 1, 1),
                     (8, 'NAIC Collaboration Studio', 'Group workspace', 2, 1),
                     (9, 'EMB Focus Room 03', 'Study room', 3, 1),
                     (10, 'IMC Seminar Room 10', 'Study room', 1, 0)]
        connection.executemany('INSERT INTO resources VALUES (?, ?, ?, ?, ?)', resources)
        bookings = []
        start = date.fromisoformat(DEMO_FROM)
        for day in range((date.fromisoformat(DEMO_TO) - start).days + 1):
            for resource_id in range(1, 9):
                # Vary demand; every generated reservation is non-overlapping.
                if (day + resource_id) % 4 == 0:
                    continue
                count = 2 if resource_id <= 3 else 1
                for slot in range(count):
                    hour = 9 + slot * 4 + resource_id % 2
                    status_id = 2 if (day + resource_id + slot) % 7 == 0 else (3 if day < 7 else 1)
                    purposes = ('Group project meeting', 'Coursework planning', 'Research session',
                                'Presentation preparation', 'Academic support session',
                                'Collaborative study', 'Equipment session')
                    bookings.append(((day + resource_id + slot) % 12 + 1, resource_id, status_id,
                                     (start + timedelta(days=day)).isoformat(), f'{hour:02d}:00',
                                     f'{hour + 1:02d}:00', purposes[(day + resource_id + slot) % len(purposes)], 101))
        connection.executemany('''INSERT INTO bookings
            (user_id, resource_id, status_id, booking_date, start_time, end_time, reason, created_by)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)''', bookings)
    return True
