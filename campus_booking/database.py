"""SQLite connections and explicit transactions, without an ORM."""
from contextlib import contextmanager
from pathlib import Path
import sqlite3


class Database:
    def __init__(self, path):
        self.path = Path(path).resolve()

    def initialize(self):
        """Create missing tables only; never erase an existing database."""
        self.path.parent.mkdir(parents=True, exist_ok=True)
        schema = Path(__file__).resolve().parent.parent / 'schema.sql'
        with self.connection() as connection:
            connection.executescript(schema.read_text(encoding='utf-8'))

    @contextmanager
    def connection(self, write=False):
        connection = sqlite3.connect(str(self.path), timeout=5, isolation_level=None)
        connection.row_factory = sqlite3.Row
        connection.execute('PRAGMA foreign_keys = ON')
        try:
            # A write lock covers BOTH the conflict check and the write.
            if write:
                connection.execute('BEGIN IMMEDIATE')
            else:
                connection.execute('BEGIN')
            yield connection
            connection.commit()
        except Exception:
            connection.rollback()
            raise
        finally:
            connection.close()
