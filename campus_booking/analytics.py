"""SQL aggregates with explicit definitions and a consistent read snapshot."""
from datetime import timedelta

from .rules import date_range
from .service import READ_REPORTS

# Integer arithmetic avoids floating-point date-duration rounding.
MINUTES = '''(CAST(substr(b.end_time, 1, 2) AS INTEGER) * 60
             + CAST(substr(b.end_time, 4, 2) AS INTEGER)
             - CAST(substr(b.start_time, 1, 2) AS INTEGER) * 60
             - CAST(substr(b.start_time, 4, 2) AS INTEGER))'''

class AnalyticsService:
    def __init__(self, database, auth):
        self.database = database
        self.auth = auth

    def report(self, token, date_from, date_to):
        with self.database.connection() as connection:
            self.auth.require(token, READ_REPORTS, connection)
            start, end = date_range(date_from, date_to, maximum_days=366)
            summary = dict(connection.execute(f'''
                SELECT COUNT(*) AS total_bookings,
                       COALESCE(SUM(CASE WHEN s.status_name = 'cancelled' THEN 1 ELSE 0 END), 0) AS cancelled_bookings,
                       COALESCE(SUM(CASE WHEN s.status_name != 'cancelled' THEN 1 ELSE 0 END), 0) AS effective_bookings,
                       COALESCE(SUM(CASE WHEN s.status_name != 'cancelled' THEN {MINUTES} ELSE 0 END), 0) / 60.0 AS booked_hours
                FROM bookings AS b JOIN booking_statuses AS s ON s.status_id = b.status_id
                WHERE b.booking_date >= ? AND b.booking_date <= ?
            ''', (date_from, date_to)).fetchone())
            summary['cancellation_rate'] = (summary['cancelled_bookings'] / summary['total_bookings']
                                             if summary['total_bookings'] else None)
            # Date/status conditions belong in ON: preserve resources with zero bookings.
            resources = [dict(row) for row in connection.execute(f'''
                SELECT r.resource_id, r.resource_name, r.resource_type, r.active,
                       COUNT(b.booking_id) AS booking_count,
                       COALESCE(SUM({MINUTES}), 0) / 60.0 AS booked_hours
                FROM resources AS r
                LEFT JOIN bookings AS b ON b.resource_id = r.resource_id
                  AND b.booking_date >= ? AND b.booking_date <= ?
                  AND b.status_id IN (SELECT status_id FROM booking_statuses WHERE status_name != 'cancelled')
                GROUP BY r.resource_id ORDER BY booking_count DESC, r.resource_id
            ''', (date_from, date_to))]
            base = '''FROM bookings AS b JOIN booking_statuses AS s ON s.status_id = b.status_id
                      JOIN users AS u ON u.user_id = b.user_id
                      WHERE b.booking_date >= ? AND b.booking_date <= ? AND s.status_name != 'cancelled' '''
            rows = connection.execute('SELECT b.booking_date, COUNT(*) AS booking_count ' + base +
                                      ' GROUP BY b.booking_date', (date_from, date_to))
            counts = {row['booking_date']: row['booking_count'] for row in rows}
            daily = [{'date': (start + timedelta(days=offset)).isoformat(),
                      'booking_count': counts.get((start + timedelta(days=offset)).isoformat(), 0)}
                     for offset in range((end - start).days + 1)]
            departments = [dict(row) for row in connection.execute('''
                SELECT d.name AS department, COUNT(b.booking_id) AS booking_count
                FROM departments AS d
                LEFT JOIN users AS u ON u.department_id = d.department_id
                LEFT JOIN bookings AS b ON b.user_id = u.user_id
                  AND b.booking_date >= ? AND b.booking_date <= ?
                  AND b.status_id IN (SELECT status_id FROM booking_statuses WHERE status_name != 'cancelled')
                GROUP BY d.department_id ORDER BY booking_count DESC, d.department_id
            ''', (date_from, date_to))]
            courses = [dict(row) for row in connection.execute('''
                SELECT COALESCE(c.name, '(No course)') AS course, COUNT(*) AS booking_count
                FROM bookings AS b JOIN booking_statuses AS s ON s.status_id = b.status_id
                JOIN users AS u ON u.user_id = b.user_id
                LEFT JOIN courses AS c ON c.course_id = u.course_id
                WHERE b.booking_date >= ? AND b.booking_date <= ? AND s.status_name != 'cancelled'
                GROUP BY u.course_id ORDER BY booking_count DESC, course
            ''', (date_from, date_to))]
            hour_rows = connection.execute('SELECT substr(b.start_time, 1, 2) AS hour, COUNT(*) AS booking_count ' +
                                           base + ' GROUP BY hour', (date_from, date_to))
            by_hour = {int(row['hour']): row['booking_count'] for row in hour_rows}
            hours = [{'hour': f'{hour:02d}:00', 'booking_count': by_hour.get(hour, 0)} for hour in range(24)]
            return {'date_from': date_from, 'date_to': date_to, 'summary': summary,
                    'resources': resources, 'daily': daily, 'departments': departments,
                    'courses': courses, 'hours': hours}
