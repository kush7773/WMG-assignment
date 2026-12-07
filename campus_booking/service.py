"""Business rules, authorisation and atomic booking operations."""
from .errors import ConflictError, NotFoundError, PermissionDenied, ValidationError
from .repository import BookingRepository
from .rules import date_range, parse_date, positive_id, text, validate_slot

OPERATORS = ('admin', 'staff')
READ_REPORTS = ('admin', 'staff', 'viewer')
SIGNED_IN = READ_REPORTS + ('student',)
BOOKERS = OPERATORS + ('student',)
STATUSES = ('confirmed', 'cancelled', 'completed')


class BookingService:
    def __init__(self, database, auth):
        self.database = database
        self.auth = auth
        self.repository = BookingRepository()

    def _get(self, connection, booking_id):
        positive_id(booking_id, 'Booking ID')
        booking = self.repository.get(connection, booking_id)
        if booking is None:
            raise NotFoundError('Booking does not exist.')
        return booking

    def _validate(self, connection, user_id, resource_id, booking_date, start_time, end_time, reason):
        positive_id(user_id, 'User ID')
        positive_id(resource_id, 'Resource ID')
        validate_slot(booking_date, start_time, end_time)
        reason = text(reason, 'Reason')
        user = connection.execute('SELECT * FROM users WHERE user_id = ?', (user_id,)).fetchone()
        resource = connection.execute('SELECT * FROM resources WHERE resource_id = ?', (resource_id,)).fetchone()
        if not user or not user['active']:
            raise ValidationError('User does not exist or is inactive.')
        if not resource or not resource['active']:
            raise ValidationError('Resource does not exist or is inactive.')
        return reason

    def _check_conflict(self, connection, resource_id, booking_date, start_time, end_time, exclude_id=0):
        conflict = self.repository.find_conflict(connection, resource_id, booking_date, start_time, end_time, exclude_id)
        if conflict:
            raise ConflictError(f'This resource is already booked: booking #{conflict[0]}.')

    def list_resources(self, token):
        with self.database.connection() as connection:
            self.auth.require(token, SIGNED_IN, connection)
            return [dict(row) for row in connection.execute('''
                SELECT r.*, d.name AS department FROM resources AS r
                JOIN departments AS d ON d.department_id = r.department_id ORDER BY r.resource_id
            ''')]

    def list_users(self, token):
        with self.database.connection() as connection:
            self.auth.require(token, OPERATORS, connection)
            # Never return password hashes or login names in the directory.
            return [dict(row) for row in connection.execute('''
                SELECT u.user_id, u.display_name, u.role, u.active, d.name AS department,
                       COALESCE(c.name, '') AS course
                FROM users AS u JOIN departments AS d ON d.department_id = u.department_id
                LEFT JOIN courses AS c ON c.course_id = u.course_id ORDER BY u.user_id
            ''')]

    def create_booking(self, token, user_id, resource_id, booking_date, start_time, end_time, reason):
        with self.database.connection(write=True) as connection:
            # Verify that the user has permission to create a booking.
            actor = self.auth.require(token, BOOKERS, connection)
            # Students may only book for themselves, whatever the request says.
            if actor.role == 'student':
                user_id = actor.user_id
            # Validate the slot and reason, and check that the user and resource are active.
            reason = self._validate(connection, user_id, resource_id, booking_date, start_time, end_time, reason)
            # Check for overlaps with non-cancelled bookings for this resource and date.
            self._check_conflict(connection, resource_id, booking_date, start_time, end_time)
            # Insert the booking as confirmed and record its creation in the same transaction.
            status_id = connection.execute("SELECT status_id FROM booking_statuses WHERE status_name = 'confirmed'").fetchone()[0]
            cursor = connection.execute('''INSERT INTO bookings
                (user_id, resource_id, booking_date, start_time, end_time, reason, created_by, status_id)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)''',
                (user_id, resource_id, booking_date, start_time, end_time, reason, actor.user_id, status_id))
            booking_id = cursor.lastrowid
            self.repository.audit(connection, actor.user_id, booking_id, 'create', {'resource_id': resource_id})
            return self._get(connection, booking_id)

    @staticmethod
    def _own(actor, booking):
        """Students see only their own bookings; anyone else's look absent."""
        if actor.role == 'student' and booking.user_id != actor.user_id:
            raise NotFoundError('Booking does not exist.')
        return booking

    def get_booking(self, token, booking_id):
        with self.database.connection() as connection:
            actor = self.auth.require(token, BOOKERS, connection)
            return self._own(actor, self._get(connection, booking_id))

    def search_bookings(self, token, *, date_from=None, date_to=None, resource_id=None,
                        status=None, department_id=None, course_id=None, keyword=None, sort='date'):
        with self.database.connection() as connection:
            actor = self.auth.require(token, BOOKERS, connection)
            filters = dict(date_from=date_from, date_to=date_to, resource_id=resource_id,
                           status=status, department_id=department_id, course_id=course_id, keyword=keyword,
                           user_id=actor.user_id if actor.role == 'student' else None)
            for label in ['resource_id', 'department_id', 'course_id']:
                if filters[label] is not None:
                    positive_id(filters[label], label)
            if date_from is not None:
                parse_date(date_from)
            if date_to is not None:
                parse_date(date_to)
            if date_from is not None and date_to is not None:
                date_range(date_from, date_to)
            if status is not None and status not in STATUSES:
                raise ValidationError('Unknown booking status.')
            if keyword is not None:
                filters['keyword'] = text(keyword, 'Search term', maximum=100)
            if sort not in ('date', 'date_desc', 'resource'):
                raise ValidationError('Unknown sort option.')
            return self.repository.search(connection, filters, sort)

    def update_booking(self, token, booking_id, *, user_id, resource_id, booking_date, start_time, end_time, reason):
        with self.database.connection(write=True) as connection:
            actor = self.auth.require(token, OPERATORS, connection)
            old = self._get(connection, booking_id)
            # Validate the replacement details even if the booking is cancelled.
            reason = self._validate(connection, user_id, resource_id, booking_date, start_time, end_time, reason)
            # Check for conflicts only if the booking reserves a slot, excluding its own ID.
            if old.status != 'cancelled':
                self._check_conflict(connection, resource_id, booking_date, start_time, end_time, booking_id)
            connection.execute('''UPDATE bookings SET user_id = ?, resource_id = ?, booking_date = ?,
                start_time = ?, end_time = ?, reason = ? WHERE booking_id = ?''',
                (user_id, resource_id, booking_date, start_time, end_time, reason, booking_id))
            self.repository.audit(connection, actor.user_id, booking_id, 'update', {'resource_id': resource_id})
            return self._get(connection, booking_id)

    def set_status(self, token, booking_id, status):
        with self.database.connection(write=True) as connection:
            actor = self.auth.require(token, BOOKERS, connection)
            old = self._own(actor, self._get(connection, booking_id))
            if status not in STATUSES:
                raise ValidationError('Unknown booking status.')
            # A student may cancel their own confirmed booking, and nothing more.
            if actor.role == 'student' and (status != 'cancelled' or old.status != 'confirmed'):
                raise PermissionDenied('Students can only cancel their own confirmed bookings.')
            # Revalidate the stored details and check availability for non-cancelled statuses.
            if status != 'cancelled':
                self._validate(connection, old.user_id, old.resource_id, old.booking_date, old.start_time, old.end_time, old.reason)
                self._check_conflict(connection, old.resource_id, old.booking_date, old.start_time, old.end_time, booking_id)
            status_id = connection.execute('SELECT status_id FROM booking_statuses WHERE status_name = ?', (status,)).fetchone()[0]
            connection.execute('UPDATE bookings SET status_id = ? WHERE booking_id = ?', (status_id, booking_id))
            self.repository.audit(connection, actor.user_id, booking_id, 'status', {'from': old.status, 'to': status})
            return self._get(connection, booking_id)

    def delete_booking(self, token, booking_id):
        with self.database.connection(write=True) as connection:
            # Only administrators can permanently delete a booking.
            actor = self.auth.require(token, ('admin',), connection)
            self._get(connection, booking_id)
            connection.execute('DELETE FROM bookings WHERE booking_id = ?', (booking_id,))
            # Keep the deletion and its audit entry in the same transaction.
            self.repository.audit(connection, actor.user_id, booking_id, 'delete', {})

    def list_audit(self, token):
        with self.database.connection() as connection:
            self.auth.require(token, ('admin',), connection)
            return [dict(row) for row in connection.execute('SELECT * FROM audit_log ORDER BY event_id')]
