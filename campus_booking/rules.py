"""Pure validation functions, independent of the interface and database."""
import re
from datetime import date

from .errors import ValidationError


def text(value, label, maximum=500):
    """Validate a required text value, returning trimmed text."""
    if not isinstance(value, str) or not value.strip():
        raise ValidationError(f'{label} must be non-empty text.')
    value = value.strip()
    if len(value) > maximum or any(ord(char) < 32 or ord(char) == 127 for char in value):
        raise ValidationError(f'{label} must contain at most {maximum} printable characters.')
    return value


def positive_id(value, label='ID'):
    if type(value) is not int or value < 1:
        raise ValidationError(f'{label} must be a positive integer.')
    return value


def parse_date(value):
    if not isinstance(value, str) or not re.fullmatch(r'[0-9]{4}-[0-9]{2}-[0-9]{2}', value):
        raise ValidationError('Date must use YYYY-MM-DD.')
    try:
        return date.fromisoformat(value)
    except ValueError as error:
        raise ValidationError('Date does not exist.') from error


def parse_time(value):
    if not isinstance(value, str) or not re.fullmatch(r'[0-9]{2}:[0-9]{2}', value):
        raise ValidationError('Time must use HH:MM.')
    hour, minute = map(int, value.split(':'))
    if not 0 <= hour <= 23 or not 0 <= minute <= 59:
        raise ValidationError('Time must be between 00:00 and 23:59.')
    return hour * 60 + minute


def times_overlap(start_a, end_a, start_b, end_b):
    """Compare half-open intervals. An end touching a start is not overlap."""
    for start, end in [(start_a, end_a), (start_b, end_b)]:
        if type(start) is not int or type(end) is not int or not 0 <= start < end <= 1440:
            raise ValidationError('Intervals need integer minutes: 0 <= start < end <= 1440.')
    return start_a < end_b and end_a > start_b


def validate_slot(booking_date, start_time, end_time):
    parse_date(booking_date)
    start, end = parse_time(start_time), parse_time(end_time)
    if start >= end:
        raise ValidationError('End time must be after start time on the same day.')
    return start, end


def date_range(date_from, date_to, maximum_days=None):
    start, end = parse_date(date_from), parse_date(date_to)
    if start > end:
        raise ValidationError('From date must not be after to date.')
    if maximum_days and (end - start).days + 1 > maximum_days:
        raise ValidationError(f'Report window must not exceed {maximum_days} days.')
    return start, end


def escape_like(value):
    """Treat search %, _ and backslash as literal characters, not wildcards."""
    return value.replace('\\', '\\\\').replace('%', '\\%').replace('_', '\\_')
