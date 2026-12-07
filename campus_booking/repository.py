"""SQL access to bookings. Values use placeholders; SQL structure is fixed."""
import json

from .models import Booking
from .rules import escape_like

SELECT_BOOKING = '''
SELECT b.booking_id, b.user_id, u.display_name AS user_name,
       b.resource_id, r.resource_name, r.resource_type,
       b.booking_date, b.start_time, b.end_time, s.status_name AS status,
       d.name AS department, COALESCE(c.name, '') AS course, b.reason, b.created_by
FROM bookings AS b
JOIN users AS u ON u.user_id = b.user_id
JOIN resources AS r ON r.resource_id = b.resource_id
JOIN booking_statuses AS s ON s.status_id = b.status_id
JOIN departments AS d ON d.department_id = u.department_id
LEFT JOIN courses AS c ON c.course_id = u.course_id
'''


class BookingRepository:
    """Each method uses its caller's transaction rather than opening another one."""

    @staticmethod
    def get(connection, booking_id):
        row = connection.execute(SELECT_BOOKING + ' WHERE b.booking_id = ?', (booking_id,)).fetchone()
        return Booking(**dict(row)) if row else None

    @staticmethod
    def find_conflict(connection, resource_id, booking_date, start_time, end_time, exclude_id=0):
        return connection.execute('''
            SELECT b.booking_id FROM bookings AS b
            JOIN booking_statuses AS s ON s.status_id = b.status_id
            WHERE b.resource_id = ? AND b.booking_date = ?
              AND s.status_name != 'cancelled' AND b.booking_id != ?
              AND b.start_time < ? AND b.end_time > ? LIMIT 1
        ''', (resource_id, booking_date, exclude_id, end_time, start_time)).fetchone()

    @staticmethod
    def search(connection, filters, sort):
        clauses, parameters = [], []
        fixed = {'resource_id': 'b.resource_id = ?', 'status': 's.status_name = ?',
                 'department_id': 'u.department_id = ?', 'course_id': 'u.course_id = ?',
                 'user_id': 'b.user_id = ?', 'date_from': 'b.booking_date >= ?', 'date_to': 'b.booking_date <= ?'}
        for key, clause in fixed.items():
            if filters.get(key) is not None:
                clauses.append(clause)
                parameters.append(filters[key])
        if filters.get('keyword'):
            clauses.append("(r.resource_name LIKE ? ESCAPE '\\' OR b.reason LIKE ? ESCAPE '\\')")
            term = '%' + escape_like(filters['keyword']) + '%'
            parameters.extend([term, term])
        ordering = {'date': 'b.booking_date, b.start_time, b.booking_id',
                    'date_desc': 'b.booking_date DESC, b.start_time DESC, b.booking_id DESC',
                    'resource': 'r.resource_name, b.booking_date, b.start_time, b.booking_id'}
        query = SELECT_BOOKING
        if clauses:
            query += ' WHERE ' + ' AND '.join(clauses)
        query += ' ORDER BY ' + ordering[sort]
        return [Booking(**dict(row)) for row in connection.execute(query, parameters)]

    @staticmethod
    def audit(connection, actor_id, booking_id, action, details):
        connection.execute('''INSERT INTO audit_log(actor_id, booking_id, action, details)
                              VALUES (?, ?, ?, ?)''',
                           (actor_id, booking_id, action, json.dumps(details, sort_keys=True)))
