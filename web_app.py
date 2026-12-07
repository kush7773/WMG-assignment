"""Local web application backed by the booking, auth and analytics services.

Run ``python3 web_app.py --demo`` and open the localhost address it prints.
"""
import argparse
from dataclasses import asdict
from http import HTTPStatus
from http.cookies import SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import re
import sqlite3
from urllib.parse import parse_qs, urlsplit

from campus_booking.analytics import AnalyticsService
from campus_booking.auth import AuthService
from campus_booking.database import Database
from campus_booking.exports import bookings_csv_text
from campus_booking.errors import (AuthenticationError, BookingError, ConflictError,
                                   NotFoundError, PermissionDenied, ValidationError)
from campus_booking.rules import parse_date, positive_id
from campus_booking.seed import DEMO_FROM, DEMO_TO, seed_demo
from campus_booking.service import BookingService

ROOT = Path(__file__).resolve().parent
STATIC = ROOT / 'web'
COOKIE = 'campus_session'
OPERATORS = ('admin', 'staff')
READ_REPORTS = ('admin', 'staff', 'viewer')
SIGNED_IN = READ_REPORTS + ('student',)
BOOKERS = OPERATORS + ('student',)
BOOKING_PATH = re.compile(r'^/api/bookings/([1-9][0-9]*)(?:/(status))?$')


def make_handler(database):
    auth = AuthService(database)
    bookings = BookingService(database, auth)
    analytics = AnalyticsService(database, auth)

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, format_string, *args):
            # Keep request paths and query text out of the demo console.
            pass

        def _send(self, status, body, *, content_type='application/json; charset=utf-8', cookie=None, headers=None):
            if isinstance(body, (dict, list)):
                body = json.dumps(body, ensure_ascii=False).encode('utf-8')
            elif isinstance(body, str):
                body = body.encode('utf-8')
            self.send_response(status)
            self.send_header('Content-Type', content_type)
            self.send_header('Content-Length', str(len(body)))
            self.send_header('Cache-Control', 'no-store')
            self.send_header('X-Content-Type-Options', 'nosniff')
            self.send_header('Content-Security-Policy', "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'")
            if cookie is not None:
                self.send_header('Set-Cookie', cookie)
            for name, value in (headers or {}).items():
                self.send_header(name, value)
            self.end_headers()
            self.wfile.write(body)

        def _json(self):
            try:
                length = int(self.headers.get('Content-Length', '0'))
            except ValueError as error:
                raise ValidationError('Invalid request length.') from error
            if length < 1 or length > 16384:
                raise ValidationError('Request body must be JSON under 16 KB.')
            if self.headers.get('Content-Type', '').split(';')[0].strip() != 'application/json':
                raise ValidationError('Content-Type must be application/json.')
            try:
                data = json.loads(self.rfile.read(length))
            except (UnicodeDecodeError, json.JSONDecodeError) as error:
                raise ValidationError('Invalid JSON body.') from error
            if not isinstance(data, dict):
                raise ValidationError('JSON body must be an object.')
            return data

        def _token(self):
            jar = SimpleCookie()
            try:
                jar.load(self.headers.get('Cookie', ''))
            except Exception:
                return None
            return jar[COOKIE].value if COOKIE in jar else None

        def _actor(self, roles=READ_REPORTS):
            return auth.require(self._token(), roles)

        def _same_origin(self):
            origin = self.headers.get('Origin')
            if origin and origin not in (f'http://{self.headers.get("Host")}',):
                raise PermissionDenied('Requests must come from this local demo page.')

        def _query_id(self, values, key):
            value = values.get(key, [None])[0]
            if value in (None, ''):
                return None
            try:
                return positive_id(int(value), key)
            except ValueError as error:
                raise ValidationError(f'{key} must be a positive integer.') from error

        def _booking_values(self, data):
            try:
                return dict(user_id=data['user_id'], resource_id=data['resource_id'],
                            booking_date=data['booking_date'], start_time=data['start_time'],
                            end_time=data['end_time'], reason=data['reason'])
            except KeyError as error:
                raise ValidationError(f'Missing booking field: {error.args[0]}.') from error

        def _directory(self):
            with database.connection() as connection:
                return {'departments': [dict(row) for row in connection.execute(
                            'SELECT department_id, name FROM departments ORDER BY name')],
                        'courses': [dict(row) for row in connection.execute(
                            'SELECT course_id, name, department_id FROM courses ORDER BY name')]}

        def _availability(self, query):
            resource_id = self._query_id(query, 'resource_id')
            booking_date = query.get('date', [None])[0]
            if resource_id is None or booking_date is None:
                raise ValidationError('Choose a resource and date.')
            parse_date(booking_date)
            resource = next((r for r in bookings.list_resources(self._token())
                             if r['resource_id'] == resource_id and r['active']), None)
            if resource is None:
                raise NotFoundError('Active resource does not exist.')
            existing = bookings.search_bookings(self._token(), date_from=booking_date,
                                                date_to=booking_date, resource_id=resource_id)
            occupied = [b for b in existing if b.status != 'cancelled']
            slots = []
            for hour in range(9, 18):
                start, end = f'{hour:02d}:00', f'{hour + 1:02d}:00'
                clash = next((b for b in occupied if b.start_time < end and b.end_time > start), None)
                slots.append({'start': start, 'end': end, 'available': clash is None,
                              'booking_id': clash.booking_id if clash else None})
            return {'resource': resource, 'date': booking_date,
                    'window': '09:00–18:00, one-hour suggestions', 'slots': slots}

        def _route(self, method):
            split = urlsplit(self.path)
            path = split.path
            query = parse_qs(split.query, keep_blank_values=True)
            if method != 'GET':
                self._same_origin()
            if method == 'GET' and path in ('/', '/index.html', '/app.js', '/theme.js', '/styles.css'):
                name = 'index.html' if path == '/' else path.lstrip('/')
                content_type = ('text/html; charset=utf-8' if name.endswith('.html') else
                                'text/javascript; charset=utf-8' if name.endswith('.js') else
                                'text/css; charset=utf-8')
                return self._send(HTTPStatus.OK, (STATIC / name).read_bytes(), content_type=content_type)
            if method == 'GET' and re.fullmatch(r'/assets/[a-z0-9-]+\.(?:webp|svg|woff2)', path):
                return self._send(HTTPStatus.OK, (STATIC / path.lstrip('/')).read_bytes(),
                                  content_type=('image/svg+xml' if path.endswith('.svg') else
                                                'font/woff2' if path.endswith('.woff2') else 'image/webp'))
            if method == 'POST' and path == '/api/login':
                data = self._json()
                token = auth.login(data.get('username'), data.get('password'))
                actor = auth.require(token, SIGNED_IN)
                return self._send(HTTPStatus.OK, {'actor': asdict(actor)},
                                  cookie=f'{COOKIE}={token}; HttpOnly; SameSite=Strict; Path=/')
            if method == 'GET' and path == '/api/directory':
                # Public: the sign-up form needs department and course names, nothing personal.
                return self._send(HTTPStatus.OK, self._directory())
            if method == 'POST' and path == '/api/register':
                data = self._json()
                course = data.get('course_id')
                token = auth.register(display_name=data.get('display_name'), student_id=data.get('student_id'),
                                      department_id=data.get('department_id'),
                                      course_id=None if course in (None, '') else course,
                                      password=data.get('password'))
                actor = auth.require(token, SIGNED_IN)
                return self._send(HTTPStatus.CREATED, {'actor': asdict(actor)},
                                  cookie=f'{COOKIE}={token}; HttpOnly; SameSite=Strict; Path=/')
            if method == 'POST' and path == '/api/logout':
                auth.logout(self._token())
                return self._send(HTTPStatus.OK, {'ok': True},
                                  cookie=f'{COOKIE}=; Max-Age=0; HttpOnly; SameSite=Strict; Path=/')
            if method == 'GET' and path == '/api/session':
                return self._send(HTTPStatus.OK, {'actor': asdict(self._actor(SIGNED_IN)),
                                                 'demo_from': DEMO_FROM, 'demo_to': DEMO_TO})
            if method == 'GET' and path == '/api/resources':
                return self._send(HTTPStatus.OK, {'resources': bookings.list_resources(self._token())})
            if method == 'GET' and path == '/api/users':
                return self._send(HTTPStatus.OK, {'users': bookings.list_users(self._token())})
            if method == 'GET' and path in ('/api/bookings', '/api/bookings.csv'):
                def optional(key):
                    return query.get(key, [None])[0] or None
                filters = dict(date_from=optional('date_from'), date_to=optional('date_to'),
                               resource_id=self._query_id(query, 'resource_id'), status=optional('status'),
                               keyword=optional('keyword'), sort=optional('sort') or 'date')
                if path.endswith('.csv'):
                    # Bulk export of personal booking records is limited to administrators.
                    self._actor(('admin',))
                    return self._send(HTTPStatus.OK, bookings_csv_text(bookings, self._token(), **filters),
                                      content_type='text/csv; charset=utf-8',
                                      headers={'Content-Disposition': 'attachment; filename="wmg-bookings.csv"'})
                results = bookings.search_bookings(self._token(), **filters)
                return self._send(HTTPStatus.OK, {'bookings': [asdict(b) for b in results]})
            if method == 'GET' and path == '/api/availability':
                actor = self._actor(BOOKERS)
                result = self._availability(query)
                if actor.role == 'student':
                    # Students learn that an hour is taken, not whose booking holds it.
                    for slot in result['slots']:
                        slot['booking_id'] = None
                return self._send(HTTPStatus.OK, result)
            if method == 'GET' and path == '/api/analytics':
                start = query.get('date_from', [DEMO_FROM])[0]
                end = query.get('date_to', [DEMO_TO])[0]
                return self._send(HTTPStatus.OK, analytics.report(self._token(), start, end))
            if method == 'GET' and path == '/api/audit':
                return self._send(HTTPStatus.OK, {'events': bookings.list_audit(self._token())})
            if method == 'POST' and path == '/api/bookings':
                created = bookings.create_booking(self._token(), **self._booking_values(self._json()))
                return self._send(HTTPStatus.CREATED, {'booking': asdict(created)})
            match = BOOKING_PATH.fullmatch(path)
            if match:
                booking_id = int(match.group(1))
                if method == 'GET' and not match.group(2):
                    return self._send(HTTPStatus.OK, {'booking': asdict(bookings.get_booking(self._token(), booking_id))})
                if method == 'PUT' and not match.group(2):
                    changed = bookings.update_booking(self._token(), booking_id,
                                                      **self._booking_values(self._json()))
                    return self._send(HTTPStatus.OK, {'booking': asdict(changed)})
                if method == 'POST' and match.group(2) == 'status':
                    changed = bookings.set_status(self._token(), booking_id, self._json().get('status'))
                    return self._send(HTTPStatus.OK, {'booking': asdict(changed)})
                if method == 'DELETE' and not match.group(2):
                    bookings.delete_booking(self._token(), booking_id)
                    return self._send(HTTPStatus.OK, {'deleted': True})
            self._send(HTTPStatus.NOT_FOUND, {'error': 'Page or action not found.'})

        def _handle(self, method):
            try:
                self._route(method)
            except BookingError as error:
                status = (HTTPStatus.UNAUTHORIZED if isinstance(error, AuthenticationError) else
                          HTTPStatus.FORBIDDEN if isinstance(error, PermissionDenied) else
                          HTTPStatus.NOT_FOUND if isinstance(error, NotFoundError) else
                          HTTPStatus.CONFLICT if isinstance(error, ConflictError) else
                          HTTPStatus.BAD_REQUEST)
                self._send(status, {'error': str(error)})
            except (sqlite3.Error, OSError):
                self._send(HTTPStatus.INTERNAL_SERVER_ERROR, {'error': 'The demo could not complete that request.'})

        def do_GET(self):
            self._handle('GET')

        def do_POST(self):
            self._handle('POST')

        def do_PUT(self):
            self._handle('PUT')

        def do_DELETE(self):
            self._handle('DELETE')

    return Handler


def main(argv=None):
    parser = argparse.ArgumentParser(description='Local web interface for the campus booking prototype')
    parser.add_argument('--db', type=Path, default=ROOT / 'data' / 'wmg_spaces.sqlite')
    parser.add_argument('--demo', '--sample-data', dest='demo', action='store_true', help='Seed fictional data if the database is empty')
    parser.add_argument('--port', type=int, default=8000)
    args = parser.parse_args(argv)
    database = Database(args.db)
    database.initialize()
    if args.demo:
        seed_demo(database)
    server = ThreadingHTTPServer(('127.0.0.1', args.port), make_handler(database))
    print(f'Open http://127.0.0.1:{server.server_port} (Ctrl+C to stop)', flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == '__main__':
    main()
