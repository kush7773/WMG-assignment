"""Menu interface. All data access goes through authorised application services."""
from datetime import datetime
from pathlib import Path
import getpass
import sqlite3
import sys

from .analytics import AnalyticsService
from .auth import AuthService
from .errors import BookingError, ValidationError
from .exports import export_bookings, save_report
from .seed import DEMO_FROM, DEMO_TO
from .service import BookingService


class ConsoleApp:
    def __init__(self, database, output_directory, read=None, read_password=None, write=None):
        self.auth = AuthService(database)
        self.bookings = BookingService(database, self.auth)
        self.analytics = AnalyticsService(database, self.auth)
        self.output_directory = Path(output_directory)
        self.read = read or input
        self._password_hidden = read_password is not None or sys.stdin.isatty()
        # Windows getpass may wait on the console even when stdin is a pipe.
        # A non-terminal environment needs ordinary input with an explicit notice.
        self.read_password = read_password or (getpass.getpass if self._password_hidden else input)
        self.write = write or print
        self.token = None

    def _integer(self, prompt, default=None):
        response = self.read(prompt).strip()
        if not response and default is not None:
            return default
        try:
            return int(response)
        except ValueError as error:
            raise ValidationError('Please enter an integer ID.') from error

    def _optional_id(self, prompt):
        response = self.read(prompt).strip()
        if not response:
            return None
        try:
            return int(response)
        except ValueError as error:
            raise ValidationError('Please enter an integer ID or leave blank.') from error

    def _value(self, prompt, default=None):
        response = self.read(prompt).strip()
        return response if response else default

    def _filters(self):
        self.write('Leave filters blank to include all matching records.')
        return dict(date_from=self._value('From date YYYY-MM-DD: '),
                    date_to=self._value('To date YYYY-MM-DD: '),
                    resource_id=self._optional_id('Resource ID: '),
                    status=self._value('Status (confirmed/cancelled/completed): '),
                    department_id=self._optional_id('User department ID: '),
                    course_id=self._optional_id('User course ID: '),
                    keyword=self._value('Literal resource/reason search: '),
                    sort=self._value('Sort (date/date_desc/resource) [date]: ', 'date'))

    def _show_bookings(self, bookings):
        self.write(f'{len(bookings)} booking(s).')
        for booking in bookings:
            self.write(str(booking))
            self.write(f'  Department: {booking.department}; course: {booking.course or "N/A"}; reason: {booking.reason}')

    def _booking_values(self, old=None):
        self.write('Use directory IDs. Times are same-day campus local times; press Enter to keep an existing value.')
        return dict(user_id=self._integer('User ID: ', old.user_id if old else None),
                    resource_id=self._integer('Resource ID: ', old.resource_id if old else None),
                    booking_date=self._value('Booking date YYYY-MM-DD: ', old.booking_date if old else None),
                    start_time=self._value('Start HH:MM: ', old.start_time if old else None),
                    end_time=self._value('End HH:MM: ', old.end_time if old else None),
                    reason=self._value('Reason: ', old.reason if old else None))

    def _window(self):
        return (self._value(f'From [{DEMO_FROM}]: ', DEMO_FROM), self._value(f'To [{DEMO_TO}]: ', DEMO_TO))

    def _new_output(self, prefix):
        return self.output_directory / (prefix + '_' + datetime.now().strftime('%Y%m%d_%H%M%S_%f'))

    def _action(self, choice):
        if choice == '1':
            for resource in self.bookings.list_resources(self.token):
                self.write(f"#{resource['resource_id']} {resource['resource_name']} | {resource['resource_type']} | "
                           f"department #{resource['department_id']} | active={resource['active']}")
        elif choice == '2':
            for user in self.bookings.list_users(self.token):
                self.write(f"#{user['user_id']} {user['display_name']} | {user['role']} | "
                           f"{user['department']} | {user['course'] or 'N/A'} | active={user['active']}")
        elif choice == '3':
            self._show_bookings(self.bookings.search_bookings(self.token, **self._filters()))
        elif choice == '4':
            booking = self.bookings.create_booking(self.token, **self._booking_values())
            self.write(f'Created {booking}')
        elif choice == '5':
            booking_id = self._integer('Booking ID to update: ')
            old = self.bookings.get_booking(self.token, booking_id)
            self._show_bookings([old])
            updated = self.bookings.update_booking(self.token, booking_id, **self._booking_values(old))
            self.write(f'Updated {updated}')
        elif choice == '6':
            booking_id = self._integer('Booking ID: ')
            status = self._value('New status (confirmed/cancelled/completed): ')
            self.write(str(self.bookings.set_status(self.token, booking_id, status)))
        elif choice == '7':
            booking_id = self._integer('Booking ID to permanently delete (admin only): ')
            if self.read('Type DELETE to confirm: ') == 'DELETE':
                self.bookings.delete_booking(self.token, booking_id)
                self.write('Deleted booking. Audit event retained; historical totals will change.')
            else:
                self.write('Deletion cancelled.')
        elif choice == '8':
            start, end = self._window()
            report = self.analytics.report(self.token, start, end)
            self.write(f'Report period: {start} to {end} (scheduled dates).')
            for key, value in report['summary'].items():
                self.write(f'{key}: {value if value is not None else "N/A"}')
            self.write('Non-cancelled demand by resource, including zero bookings:')
            for row in report['resources']:
                self.write(f"{row['resource_name']}: {row['booking_count']} booking(s), {row['booked_hours']:.2f} booked hours")
            self.write('Booked demand is not actual attendance or measured utilisation.')
        elif choice == '9':
            start, end = self._window()
            path = save_report(self.analytics, self.token, start, end, self._new_output('report'))
            self.write(f'Charts, tables and report saved: {path}')
        elif choice == '10':
            filters = self._filters()
            path = export_bookings(self.bookings, self.token, self._new_output('export') / 'bookings.csv', **filters)
            self.write(f'CSV saved: {path}')
        elif choice == '11':
            for event in self.bookings.list_audit(self.token):
                self.write(str(event))
        else:
            self.write('Unknown menu choice.')

    def run(self):
        self.write('CAMPUS LEARNING RESOURCE BOOKINGS — course prototype')
        if not self._password_hidden:
            self.write('Non-terminal input: password entry may be visible. Use demonstration credentials only here.')
        try:
            for _ in range(3):
                try:
                    username = self.read('Username: ')
                    password = self.read_password('Password (hidden): ' if self._password_hidden else 'Password: ')
                    self.token = self.auth.login(username, password)
                    actor = self.auth.require(self.token, ('admin', 'staff', 'viewer'))
                    self.write(f'Logged in as {actor.display_name} ({actor.role}).')
                    break
                except BookingError as error:
                    self.write(str(error))
            if self.token is None:
                self.write('Three unsuccessful login attempts. Exiting.')
                return 1
            while True:
                self.write('\n1 Resources | 2 Users | 3 Search | 4 Create | 5 Update | 6 Status\n'
                           '7 Delete | 8 Summary | 9 Charts/report | 10 Export CSV | 11 Audit | 0 Exit')
                choice = self.read('Choice: ').strip()
                if choice == '0':
                    self.write('Saved transactions are retained. Goodbye.')
                    return 0
                try:
                    self._action(choice)
                except BookingError as error:
                    self.write('Cannot complete operation: ' + str(error))
                except sqlite3.Error as error:
                    self.write('Database operation failed and was rolled back: ' + str(error))
                except (OSError, RuntimeError) as error:
                    self.write('Output operation failed: ' + str(error))
        except (EOFError, KeyboardInterrupt):
            self.write('\nInput ended. Goodbye.')
            return 0
        finally:
            if self.token:
                self.auth.logout(self.token)
