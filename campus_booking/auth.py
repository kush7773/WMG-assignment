"""Local prototype authentication with hashed passwords and opaque sessions."""
import hashlib
import hmac
import secrets

from .errors import AuthenticationError, PermissionDenied, ValidationError
from .models import Actor

ITERATIONS = 260_000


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
        with self.database.connection() as connection:
            user = connection.execute('SELECT * FROM users WHERE username = ?', (username,)).fetchone()
        valid = verify_password(password, user['password_hash'] if user else self._dummy_hash)
        if not user or not valid or not user['active'] or user['role'] not in ('admin', 'staff', 'viewer'):
            raise AuthenticationError('Invalid username or password.')
        token = secrets.token_urlsafe(32)
        self._sessions[token] = user['user_id']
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
