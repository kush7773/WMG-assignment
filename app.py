"""Entry point: python app.py --demo. The interface never runs on import."""
import argparse
from pathlib import Path

from campus_booking.cli import ConsoleApp
from campus_booking.database import Database
from campus_booking.errors import BookingError
from campus_booking.seed import DEMO_FROM, DEMO_TO, seed_demo

ROOT = Path(__file__).resolve().parent


def main(argv=None):
    parser = argparse.ArgumentParser(description='PAI campus learning-resource booking prototype')
    parser.add_argument('--db', type=Path, default=ROOT / 'data' / 'campus.sqlite', help='SQLite file path')
    parser.add_argument('--demo', action='store_true', help='Add fictional demo data to an empty database only')
    parser.add_argument('--reports', type=Path, default=ROOT / 'reports', help='Export folder')
    args = parser.parse_args(argv)
    database = Database(args.db)
    try:
        database.initialize()
        if args.demo:
            created = seed_demo(database)
            print('Fictional demo data created.' if created else 'Existing data kept; demo seed skipped.')
            print(f'Demo report dates: {DEMO_FROM} to {DEMO_TO}. See README for demonstration credentials.')
        with database.connection() as connection:
            if not connection.execute('SELECT COUNT(*) FROM users').fetchone()[0]:
                print('No users exist. Start a new demo with: python app.py --demo')
                return 1
        return ConsoleApp(database, args.reports).run()
    except BookingError as error:
        print('Cannot start application:', error)
        return 1


if __name__ == '__main__':
    raise SystemExit(main())
