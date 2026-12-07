"""HTTP integration checks for the local demo and existing service layer."""
from http.cookiejar import CookieJar
from http.server import ThreadingHTTPServer
import json
from pathlib import Path
import tempfile
from threading import Thread
import unittest
from urllib.error import HTTPError
from urllib.request import HTTPCookieProcessor, Request, build_opener

from campus_booking.database import Database
from campus_booking.seed import DEMO_PASSWORD, seed_demo
from web_app import make_handler


class WebDemoTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        database = Database(Path(self.directory.name) / 'demo.sqlite')
        database.initialize()
        seed_demo(database)
        self.server = ThreadingHTTPServer(('127.0.0.1', 0), make_handler(database))
        self.thread = Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.url = f'http://127.0.0.1:{self.server.server_port}'
        self.opener = build_opener(HTTPCookieProcessor(CookieJar()))

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join(timeout=2)
        self.directory.cleanup()

    def call(self, path, method='GET', body=None):
        request = Request(self.url + path, method=method,
                          data=json.dumps(body).encode() if body is not None else None,
                          headers={'Content-Type': 'application/json'})
        try:
            with self.opener.open(request) as response:
                return response.status, json.load(response)
        except HTTPError as error:
            with error:
                return error.code, json.load(error)

    def login(self, username):
        status, _ = self.call('/api/login', 'POST', {'username': username, 'password': DEMO_PASSWORD})
        self.assertEqual(status, 200)

    def test_booking_conflict_cancel_and_viewer_permissions(self):
        self.assertEqual(self.call('/api/bookings')[0], 401)
        self.login('staff')
        self.assertTrue(self.call('/api/availability?resource_id=9&date=2026-11-29')[1]['slots'][1]['available'])
        record = {'user_id': 1, 'resource_id': 9, 'booking_date': '2026-11-29',
                  'start_time': '10:00', 'end_time': '11:00', 'reason': 'Web test'}
        status, created = self.call('/api/bookings', 'POST', record)
        self.assertEqual(status, 201)
        booking_id = created['booking']['booking_id']
        self.assertEqual(self.call('/api/bookings', 'POST', {**record, 'user_id': 2})[0], 409)
        self.assertFalse(self.call('/api/availability?resource_id=9&date=2026-11-29')[1]['slots'][1]['available'])
        updated = {**record, 'start_time': '11:00', 'end_time': '12:00', 'reason': 'Updated web test'}
        self.assertEqual(self.call(f'/api/bookings/{booking_id}', 'PUT', updated)[1]['booking']['reason'],
                         'Updated web test')
        self.assertTrue(self.call('/api/availability?resource_id=9&date=2026-11-29')[1]['slots'][1]['available'])
        self.assertFalse(self.call('/api/availability?resource_id=9&date=2026-11-29')[1]['slots'][2]['available'])
        self.assertEqual(self.call(f'/api/bookings/{booking_id}/status', 'POST', {'status': 'cancelled'})[0], 200)
        self.assertTrue(self.call('/api/availability?resource_id=9&date=2026-11-29')[1]['slots'][2]['available'])
        self.assertEqual(self.call(f'/api/bookings/{booking_id}', 'DELETE')[0], 403)
        self.assertEqual(self.call('/api/logout', 'POST', {})[0], 200)
        self.login('viewer')
        self.assertEqual(self.call('/api/analytics?date_from=2026-11-16&date_to=2026-11-29')[0], 200)
        self.assertEqual(self.call('/api/bookings')[0], 403)
        self.assertEqual(self.call('/api/logout', 'POST', {})[0], 200)
        self.login('admin')
        self.assertEqual(self.call(f'/api/bookings/{booking_id}', 'DELETE')[0], 200)
        self.assertEqual(self.call(f'/api/bookings/{booking_id}')[0], 404)
        self.assertTrue(any(event['booking_id'] == booking_id and event['action'] == 'delete'
                            for event in self.call('/api/audit')[1]['events']))


    def raw(self, path):
        request = Request(self.url + path)
        try:
            with self.opener.open(request) as response:
                return response.status, response.headers, response.read().decode('utf-8')
        except HTTPError as error:
            with error:
                return error.code, error.headers, error.read().decode('utf-8')

    def test_bookings_csv_export_is_admin_only_and_follows_filters(self):
        self.assertEqual(self.raw('/api/bookings.csv')[0], 401)
        for role in ('staff', 'viewer'):
            self.login(role)
            self.assertEqual(self.raw('/api/bookings.csv')[0], 403)
            self.call('/api/logout', 'POST', {})
        self.login('admin')
        status, headers, body = self.raw('/api/bookings.csv?date_from=2026-11-20&date_to=2026-11-20&sort=date')
        self.assertEqual(status, 200)
        self.assertTrue(headers['Content-Type'].startswith('text/csv'))
        self.assertIn('attachment', headers['Content-Disposition'])
        self.assertTrue(body.startswith('\ufeffbooking_id,user_id,user_name'))
        expected = self.call('/api/bookings?date_from=2026-11-20&date_to=2026-11-20')[1]['bookings']
        self.assertEqual(len(body.strip().splitlines()) - 1, len(expected))
        self.assertTrue(all('2026-11-20' in line for line in body.strip().splitlines()[1:]))
        self.assertEqual(self.raw('/api/bookings.csv?status=unknown')[0], 400)

    def test_student_sign_up_and_self_service(self):
        directory = self.call('/api/directory')[1]
        self.assertTrue(directory['departments'] and directory['courses'])
        self.assertNotIn('users', directory)
        account = {'display_name': 'Riya Patel', 'student_id': 'u2212345', 'department_id': 1,
                   'course_id': 1, 'password': 'Student-Pass-2026'}
        status, created = self.call('/api/register', 'POST', account)
        self.assertEqual((status, created['actor']['role']), (201, 'student'))
        self.assertEqual(self.call('/api/session')[0], 200)
        record = {'user_id': 1, 'resource_id': 9, 'booking_date': '2026-11-29',
                  'start_time': '15:00', 'end_time': '16:00', 'reason': 'Revision'}
        status, booking = self.call('/api/bookings', 'POST', record)
        self.assertEqual(status, 201)
        self.assertEqual(booking['booking']['user_id'], created['actor']['user_id'])
        self.assertEqual([b['booking_id'] for b in self.call('/api/bookings')[1]['bookings']],
                         [booking['booking']['booking_id']])
        slots = self.call('/api/availability?resource_id=9&date=2026-11-29')[1]['slots']
        self.assertTrue(all(slot['booking_id'] is None for slot in slots))
        self.assertFalse(slots[6]['available'])
        self.assertEqual(self.call('/api/analytics')[0], 403)
        self.assertEqual(self.call('/api/users')[0], 403)
        self.assertEqual(self.raw('/api/bookings.csv')[0], 403)
        self.call('/api/logout', 'POST', {})
        self.assertEqual(self.call('/api/register', 'POST', account)[0], 409)
        self.assertEqual(self.call('/api/login', 'POST', {'username': '2212345', 'password': account['password']})[0], 200)


if __name__ == '__main__':
    unittest.main()
