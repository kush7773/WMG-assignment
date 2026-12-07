"""Tests written before the rules implementation. Run with unittest discover."""
import unittest

from campus_booking.errors import ValidationError
from campus_booking.rules import parse_date, parse_time, times_overlap, validate_slot


class RuleTests(unittest.TestCase):
    def test_overlap_shapes(self):
        for a, b, c, d in [(600, 660, 630, 690), (600, 660, 600, 660),
                            (540, 720, 600, 660), (600, 660, 540, 720)]:
            with self.subTest(intervals=(a, b, c, d)):
                self.assertTrue(times_overlap(a, b, c, d))

    def test_adjacent_and_disjoint(self):
        for args in [(600, 660, 660, 720), (660, 720, 600, 660),
                     (540, 600, 660, 720), (660, 720, 540, 600)]:
            with self.subTest(intervals=args):
                self.assertFalse(times_overlap(*args))

    def test_overlap_rejects_invalid_intervals(self):
        for args in [(600, 600, 600, 660), (660, 600, 600, 660),
                     (-1, 60, 600, 660), (1400, 1441, 600, 660),
                     (600, 660, 0, 0), (True, 60, 600, 660),
                     ('600', 660, 600, 660), (600.0, 660, 600, 660)]:
            with self.subTest(intervals=args), self.assertRaises(ValidationError):
                times_overlap(*args)

    def test_date_and_leap_year(self):
        self.assertEqual(parse_date('2028-02-29').isoformat(), '2028-02-29')
        self.assertEqual(parse_date('2026-11-19').day, 19)

    def test_invalid_dates(self):
        for value in ['2026-02-29', '2026-13-01', '2026-1-1', '19/11/2026', '', None, 2026]:
            with self.subTest(value=value), self.assertRaises(ValidationError):
                parse_date(value)

    def test_time_boundaries(self):
        self.assertEqual(parse_time('00:00'), 0)
        self.assertEqual(parse_time('23:59'), 1439)
        self.assertEqual(parse_time('10:30'), 630)

    def test_invalid_times(self):
        for value in ['24:00', '12:60', '9:00', '10:00:00', '-1:00', '١٠:٠٠', '１０:００', '', None, 600]:
            with self.subTest(value=value), self.assertRaises(ValidationError):
                parse_time(value)

    def test_slot_validation(self):
        self.assertEqual(validate_slot('2026-11-19', '10:00', '11:00'), (600, 660))
        for start, end in [('10:00', '10:00'), ('11:00', '10:00')]:
            with self.subTest(start=start), self.assertRaises(ValidationError):
                validate_slot('2026-11-19', start, end)


if __name__ == '__main__':
    unittest.main()
