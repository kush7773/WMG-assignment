"""Database integration, negative, boundary, permission and regression tests."""
from concurrent.futures import ThreadPoolExecutor
import sqlite3
from unittest.mock import patch

from campus_booking.auth import hash_password, verify_password
from campus_booking.database import Database
from campus_booking.errors import AuthenticationError, ConflictError, NotFoundError, PermissionDenied, ValidationError
from campus_booking.service import BookingService
from .support import DatabaseTestCase, PASSWORD


class StudentAccountTests(DatabaseTestCase):
    """Self-service sign-up with a university ID, and the narrow student role."""

    def register(self, student_id='u2212345', **overrides):
        values = dict(display_name='Riya Patel', student_id=student_id, department_id=1,
                      course_id=1, password=PASSWORD)
        values.update(overrides)
        return self.auth.register(**values)

    def test_register_normalises_id_and_signs_in(self):
        token = self.register()
        actor = self.auth.require(token, ('student',))
        self.assertEqual((actor.display_name, actor.role), ('Riya Patel', 'student'))
        for written in ['2212345', 'u2212345', ' U2212345 ']:
            with self.subTest(written=written):
                self.auth.require(self.auth.login(written, PASSWORD), ('student',))

    def test_register_rejects_bad_input_and_duplicates(self):
        self.register()
        with self.assertRaises(ConflictError):
            self.register('2212345')
        for overrides in [dict(student_id='221234'), dict(student_id='abc1234'), dict(student_id=None),
                          dict(display_name='  '), dict(password='short'), dict(department_id=9),
                          dict(course_id=2), dict(department_id='1')]:
            with self.subTest(overrides=overrides), self.assertRaises(ValidationError):
                self.register(**{'student_id': '2299999', **overrides})

    def test_student_books_and_cancels_only_their_own(self):
        token = self.register()
        me = self.auth.require(token, ('student',)).user_id
        slot = dict(resource_id=1, booking_date='2026-12-01', start_time='10:00', end_time='11:00', reason='Revision')
        # The user_id in the request is ignored: a student always books for themselves.
        mine = self.service.create_booking(token, user_id=1, **slot)
        self.assertEqual(mine.user_id, me)
        other = self.service.create_booking(self.staff, user_id=1, **{**slot, 'start_time': '12:00', 'end_time': '13:00'})
        self.assertEqual([b.booking_id for b in self.service.search_bookings(token)], [mine.booking_id])
        with self.assertRaises(NotFoundError):
            self.service.get_booking(token, other.booking_id)
        with self.assertRaises(NotFoundError):
            self.service.set_status(token, other.booking_id, 'cancelled')
        with self.assertRaises(PermissionDenied):
            self.service.set_status(token, mine.booking_id, 'completed')
        with self.assertRaises(PermissionDenied):
            self.service.update_booking(token, mine.booking_id, user_id=me, **slot)
        self.assertEqual(self.service.set_status(token, mine.booking_id, 'cancelled').status, 'cancelled')
        with self.assertRaises(PermissionDenied):
            self.service.set_status(token, mine.booking_id, 'confirmed')
        for call in [lambda: self.service.list_users(token), lambda: self.service.list_audit(token),
                     lambda: self.service.delete_booking(token, mine.booking_id)]:
            with self.assertRaises(PermissionDenied):
                call()


class AuthTests(DatabaseTestCase):
    def test_hashing_uses_salt_and_checks_password(self):
        first, second = hash_password(PASSWORD), hash_password(PASSWORD)
        self.assertNotEqual(first, second)
        self.assertNotIn(PASSWORD, first)
        self.assertTrue(verify_password(PASSWORD, first))
        self.assertFalse(verify_password('wrong', first))

    def test_invalid_login(self):
        for username, password in [('admin', 'bad'), ('missing', PASSWORD),
                                   ('inactive', PASSWORD), ('student', 'bad'),
                                   ("admin' OR 1=1 --", PASSWORD), (None, PASSWORD)]:
            with self.subTest(username=username), self.assertRaises(AuthenticationError):
                self.auth.login(username, password)

    def test_short_password_and_corrupt_hash(self):
        with self.assertRaises(ValidationError):
            hash_password('short')
        for value in [None, '', 'bad', 'pbkdf2_sha256$1$ff$ff', 'other$260000$ff$ff']:
            self.assertFalse(verify_password(PASSWORD, value))

    def test_logout_and_forged_session(self):
        self.auth.logout(self.staff)
        for token in [self.staff, 'staff', 'admin', None, 100]:
            with self.subTest(token=token), self.assertRaises(AuthenticationError):
                self.service.list_resources(token)

    def test_role_is_reloaded_not_trusted_from_session(self):
        with self.database.connection(write=True) as connection:
            connection.execute("UPDATE users SET role = 'viewer' WHERE user_id = 101")
        with self.assertRaises(PermissionDenied):
            self.make()

    def test_deactivated_session(self):
        with self.database.connection(write=True) as connection:
            connection.execute('UPDATE users SET active = 0 WHERE user_id = 101')
        with self.assertRaises(AuthenticationError):
            self.service.list_resources(self.staff)


class BookingTests(DatabaseTestCase):
    def test_create_read_and_persistence(self):
        booking = self.make()
        self.assertEqual(booking.status, 'confirmed')
        self.assertEqual(booking.user_name, 'Student One')
        self.assertEqual(booking.created_by, 101)
        self.assertIn('Room A', str(booking))
        other = BookingService(Database(self.database.path), self.auth)
        self.assertEqual(other.get_booking(self.staff, booking.booking_id), booking)

    def test_partial_equal_containing_and_contained_conflicts(self):
        self.make()
        for start, end in [('10:30', '11:30'), ('10:00', '11:00'), ('09:00', '12:00'), ('10:15', '10:45')]:
            with self.subTest(start=start, end=end), self.assertRaises(ConflictError):
                self.make(start_time=start, end_time=end)
        self.assertEqual(len(self.service.search_bookings(self.staff)), 1)

    def test_adjacent_different_resources_and_dates_allowed(self):
        self.make()
        self.make(start_time='11:00', end_time='12:00')
        self.make(start_time='09:00', end_time='10:00')
        self.make(resource_id=2)
        self.make(booking_date='2026-11-20')
        self.assertEqual(len(self.service.search_bookings(self.staff)), 5)

    def test_invalid_input_is_atomic(self):
        invalid = [dict(user_id=999), dict(user_id=3), dict(resource_id=999), dict(resource_id=4),
                   dict(resource_id=True), dict(user_id='1'), dict(booking_date='2026-02-29'),
                   dict(start_time='12:00'), dict(end_time='10:00'), dict(start_time='9:00'),
                   dict(reason='  '), dict(reason='x' * 501), dict(reason='a\nb')]
        for values in invalid:
            with self.subTest(values=values), self.assertRaises(ValidationError):
                self.make(**values)
        self.assertEqual(self.service.search_bookings(self.staff), [])
        self.assertEqual(self.service.list_audit(self.admin), [])

    def test_booking_reason_rejects_delete_control_character(self):
        with self.assertRaises(ValidationError):
            self.make(reason='Study\x7fgroup')

    def test_update_excludes_own_record(self):
        booking = self.make()
        updated = self.update(booking.booking_id, reason='Revised study')
        self.assertEqual(updated.reason, 'Revised study')
        self.assertEqual(updated.booking_id, booking.booking_id)

    def update(self, booking_id, **overrides):
        values = dict(user_id=1, resource_id=1, booking_date='2026-11-19',
                      start_time='10:00', end_time='11:00', reason='Study')
        values.update(overrides)
        return self.service.update_booking(self.staff, booking_id, **values)

    def test_conflicting_update_leaves_original_unchanged(self):
        first = self.make()
        second = self.make(start_time='11:00', end_time='12:00')
        with self.assertRaises(ConflictError):
            self.update(second.booking_id, start_time='10:30', end_time='11:30')
        self.assertEqual(self.service.get_booking(self.staff, second.booking_id), second)
        self.assertEqual(self.service.get_booking(self.staff, first.booking_id), first)

    def test_update_resource_rechecks_conflict(self):
        self.make(resource_id=2)
        booking = self.make()
        with self.assertRaises(ConflictError):
            self.update(booking.booking_id, resource_id=2)

    def test_cancel_releases_slot_but_restoring_rechecks(self):
        booking = self.make()
        cancelled = self.service.set_status(self.staff, booking.booking_id, 'cancelled')
        self.assertEqual(cancelled.status, 'cancelled')
        replacement = self.make()
        with self.assertRaises(ConflictError):
            self.service.set_status(self.staff, booking.booking_id, 'confirmed')
        self.assertEqual(self.service.get_booking(self.staff, replacement.booking_id).status, 'confirmed')

    def test_completed_bookings_still_block_historical_slot(self):
        booking = self.make()
        self.service.set_status(self.staff, booking.booking_id, 'completed')
        with self.assertRaises(ConflictError):
            self.make()

    def test_cancelled_record_can_be_edited_then_restored(self):
        booking = self.make()
        self.service.set_status(self.staff, booking.booking_id, 'cancelled')
        self.make()
        moved = self.update(booking.booking_id, start_time='12:00', end_time='13:00')
        self.assertEqual(moved.status, 'cancelled')
        restored = self.service.set_status(self.staff, booking.booking_id, 'confirmed')
        self.assertEqual(restored.start_time, '12:00')

    def test_delete_is_admin_only_and_keeps_audit(self):
        booking = self.make()
        with self.assertRaises(PermissionDenied):
            self.service.delete_booking(self.staff, booking.booking_id)
        self.service.delete_booking(self.admin, booking.booking_id)
        with self.assertRaises(NotFoundError):
            self.service.get_booking(self.staff, booking.booking_id)
        self.assertEqual([event['action'] for event in self.service.list_audit(self.admin)], ['create', 'delete'])

    def test_viewer_cannot_access_details_or_mutate(self):
        booking = self.make()
        attempts = [lambda: self.service.get_booking(self.viewer, booking.booking_id),
                    lambda: self.service.search_bookings(self.viewer),
                    lambda: self.service.list_users(self.viewer),
                    lambda: self.service.list_audit(self.viewer),
                    lambda: self.service.create_booking(self.viewer, 1, 2, '2026-11-19', '10:00', '11:00', 'Study'),
                    lambda: self.service.set_status(self.viewer, booking.booking_id, 'cancelled'),
                    lambda: self.service.update_booking(self.viewer, booking.booking_id, user_id=1, resource_id=2,
                                                       booking_date='2026-11-19', start_time='10:00', end_time='11:00', reason='x'),
                    lambda: self.service.delete_booking(self.viewer, booking.booking_id)]
        for attempt in attempts:
            with self.subTest(operation=attempt), self.assertRaises(PermissionDenied):
                attempt()
        self.assertEqual(len(self.service.list_resources(self.viewer)), 4)

    def test_not_found_and_invalid_status(self):
        for operation in [lambda: self.service.get_booking(self.staff, 999),
                          lambda: self.update(999),
                          lambda: self.service.set_status(self.staff, 999, 'cancelled'),
                          lambda: self.service.delete_booking(self.admin, 999)]:
            with self.assertRaises(NotFoundError):
                operation()
        with self.assertRaises(ValidationError):
            self.service.get_booking(self.staff, False)
        booking = self.make()
        with self.assertRaises(ValidationError):
            self.service.set_status(self.staff, booking.booking_id, 'unknown')

    def test_audit_failure_rolls_back_booking(self):
        with patch.object(self.service.repository, 'audit', side_effect=RuntimeError('Simulated failure')):
            with self.assertRaises(RuntimeError):
                self.make()
        self.assertEqual(self.service.search_bookings(self.staff), [])

    def test_concurrent_overlapping_writes_only_one_succeeds(self):
        def attempt(_):
            try:
                return self.make().booking_id
            except ConflictError:
                return None
        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(attempt, range(2)))
        self.assertEqual(sum(value is not None for value in results), 1)
        self.assertEqual(len(self.service.search_bookings(self.staff)), 1)

    def test_database_foreign_keys_and_rollback(self):
        with self.assertRaises(sqlite3.IntegrityError):
            with self.database.connection(write=True) as connection:
                connection.execute("INSERT INTO courses VALUES (99, 'Bad', 999)")
        with self.database.connection() as connection:
            self.assertEqual(connection.execute('SELECT COUNT(*) FROM courses').fetchone()[0], 2)

    def test_initialize_does_not_erase_data(self):
        booking = self.make()
        self.database.initialize()
        self.assertEqual(self.service.get_booking(self.staff, booking.booking_id), booking)

    def test_directories_never_return_credentials(self):
        users = self.service.list_users(self.staff)
        self.assertNotIn('password_hash', users[0])
        self.assertNotIn('username', users[0])


class SearchTests(DatabaseTestCase):
    def setUp(self):
        super().setUp()
        self.one = self.make(reason="O'Brien study 100%_done")
        self.two = self.make(user_id=2, resource_id=2, booking_date='2026-11-20', reason='Revision')

    def test_date_resource_status_department_course(self):
        self.assertEqual(self.service.search_bookings(self.staff, date_from='2026-11-20'), [self.two])
        self.assertEqual(self.service.search_bookings(self.staff, date_to='2026-11-19'), [self.one])
        self.assertEqual(self.service.search_bookings(self.staff, resource_id=2, department_id=2, course_id=2), [self.two])
        self.service.set_status(self.staff, self.two.booking_id, 'cancelled')
        self.assertEqual(len(self.service.search_bookings(self.staff, status='cancelled')), 1)

    def test_quotes_unicode_and_literal_wildcards(self):
        self.assertEqual(self.service.search_bookings(self.staff, keyword="O'Brien"), [self.one])
        self.assertEqual(self.service.search_bookings(self.staff, keyword='100%_'), [self.one])
        self.assertEqual(self.service.search_bookings(self.staff, keyword='%'), [self.one])
        self.assertEqual(self.service.search_bookings(self.staff, keyword='不存在'), [])
        unicode_booking = self.make(start_time='12:00', end_time='13:00', reason='人工智能复习')
        self.assertEqual(self.service.search_bookings(self.staff, keyword='人工智能'), [unicode_booking])

    def test_injection_values_are_just_values(self):
        payload = "x'); DROP TABLE bookings; --"
        third = self.make(start_time='12:00', end_time='13:00', reason=payload)
        self.assertEqual(self.service.search_bookings(self.staff, keyword=payload), [third])
        self.assertEqual(self.service.search_bookings(self.staff, keyword="' OR 1=1 --"), [])
        self.assertEqual(len(self.service.search_bookings(self.staff)), 3)

    def test_sort_and_invalid_filters(self):
        self.assertEqual(self.service.search_bookings(self.staff, sort='date_desc'), [self.two, self.one])
        self.assertEqual(self.service.search_bookings(self.staff, sort='resource'), [self.one, self.two])
        for filters in [dict(date_from='2026-12-01', date_to='2026-11-01'), dict(status='bad'),
                        dict(resource_id='1 OR 1=1'), dict(keyword=''), dict(sort='booking_id; DROP TABLE users')]:
            with self.subTest(filters=filters), self.assertRaises(ValidationError):
                self.service.search_bookings(self.staff, **filters)

