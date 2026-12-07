"""Local prototype authentication with hashed passwords and opaque sessions."""
import hashlib
import hmac
import re
import secrets
import sqlite3

from .errors import AuthenticationError, ConflictError, PermissionDenied, ValidationError
from .models import Actor
from .rules import positive_id, text

ITERATIONS = 260_000
LOGIN_ROLES = ('admin', 'staff', 'viewer', 'student')
STUDENT_ID = re.compile(r'u?([0-9]{7})')


def university_id(value):
    """Normalise a Warwick-style university ID: seven digits, also accepted as u1234567."""
    match = STUDENT_ID.fullmatch(value.strip().lower()) if isinstance(value, str) else None
    if not match:
        raise ValidationError('University ID must be seven digits, for example 2212345.')
    return match.group(1)


def hash_password(password):
    if not isinstance(password, str) or len(password) < 10:
        raise ValidationError('Password must contain at least 10 characters.')
    salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac('sha256', password.encode(), bytes.fromhex(salt), ITERATIONS)
    return f'pbkdf2_sha256${ITERATIONS}${salt}${digest.hex()}'


def verify_password(password, encoded):
    if not isinstance(password, str) or not isinstance(encoded, str):
        return False
    try:
        algorithm, iterations, salt, expected = encoded.split('$')
        if algorithm != 'pbkdf2_sha256' or not 100_000 <= int(iterations) <= 2_000_000:
            return False
        digest = hashlib.pbkdf2_hmac('sha256', password.encode(), bytes.fromhex(salt), int(iterations))
        return hmac.compare_digest(digest.hex(), expected)
    except (ValueError, TypeError):
        return False


class AuthService:
    def __init__(self, database):
        self.database = database
        self._sessions = {}
        # Dummy verification reduces differences for unknown usernames.
        self._dummy_hash = hash_password(secrets.token_urlsafe(24))

    def login(self, username, password):
        if not isinstance(username, str) or not isinstance(password, str):
            raise AuthenticationError('Invalid username or password.')
        username = username.strip().lower()
        # Students sign in with their university ID, with or without the leading u.
        match = STUDENT_ID.fullmatch(username)
        if match:
            username = match.group(1)
        with self.database.connection() as connection:
            user = connection.execute('SELECT * FROM users WHERE username = ?', (username,)).fetchone()
        valid = verify_password(password, user['password_hash'] if user else self._dummy_hash)
        if not user or not valid or not user['active'] or user['role'] not in LOGIN_ROLES:
            raise AuthenticationError('Invalid username or password.')
        token = secrets.token_urlsafe(32)
        self._sessions[token] = user['user_id']
        return token

    def register(self, *, display_name, student_id, department_id, course_id, password):
        """Create a self-service student account keyed by university ID, then sign it in."""
        display_name = text(display_name, 'Full name', maximum=80)
        username = university_id(student_id)
        positive_id(department_id, 'Department')
        if course_id is not None:
            positive_id(course_id, 'Course')
        password_hash = hash_password(password)
        with self.database.connection(write=True) as connection:
            if not connection.execute('SELECT 1 FROM departments WHERE department_id = ?', (department_id,)).fetchone():
                raise ValidationError('Choose a department from the list.')
            if course_id is not None and not connection.execute(
                    'SELECT 1 FROM courses WHERE course_id = ? AND department_id = ?', (course_id, department_id)).fetchone():
                raise ValidationError('That course does not belong to the chosen department.')
            try:
                cursor = connection.execute(
                    "INSERT INTO users (display_name, role, department_id, course_id, username, password_hash, active) "
                    "VALUES (?, 'student', ?, ?, ?, ?, 1)",
                    (display_name, department_id, course_id, username, password_hash))
            except sqlite3.IntegrityError as error:
                raise ConflictError('An account with this university ID already exists.') from error
            user_id = cursor.lastrowid
        token = secrets.token_urlsafe(32)
        self._sessions[token] = user_id
        return token

    def require(self, token, roles, connection=None):
        if not isinstance(token, str) or token not in self._sessions:
            raise AuthenticationError('Please log in again.')
        user_id = self._sessions[token]
        if connection is None:
            with self.database.connection() as current:
                return self.require(token, roles, current)
        user = connection.execute('SELECT * FROM users WHERE user_id = ?', (user_id,)).fetchone()
        if not user or not user['active']:
            raise AuthenticationError('Account is inactive.')
        if user['role'] not in roles:
            raise PermissionDenied('Your role cannot perform this operation.')
        return Actor(user['user_id'], user['display_name'], user['role'])

    def logout(self, token):
        self._sessions.pop(token, None)
