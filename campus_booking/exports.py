"""CSV exports and self-contained report folders with static PNG charts."""
from dataclasses import asdict, fields
from html import escape
from pathlib import Path
import csv
import io
import json

from .models import Booking


def safe_csv_value(value):
    """Protect text cells from spreadsheet formula interpretation."""
    if isinstance(value, str) and value.lstrip().startswith(('=', '+', '-', '@')):
        return "'" + value
    return value


def _write_rows(stream, rows, columns):
    writer = csv.DictWriter(stream, fieldnames=columns)
    writer.writeheader()
    writer.writerows({key: safe_csv_value(row.get(key, '')) for key in columns} for row in rows)


def write_csv(path, rows, columns):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open('w', encoding='utf-8-sig', newline='') as stream:
        _write_rows(stream, rows, columns)
    return path


def export_bookings(service, token, path, **filters):
    """Permission is checked by the service BEFORE opening any output file."""
    bookings = service.search_bookings(token, **filters)
    columns = [field.name for field in fields(Booking)]
    return write_csv(path, [asdict(booking) for booking in bookings], columns)


def bookings_csv_text(service, token, **filters):
    """The same export as a string, for the web download. A BOM lets Excel read UTF-8."""
    bookings = service.search_bookings(token, **filters)
    stream = io.StringIO(newline='')
    _write_rows(stream, [asdict(booking) for booking in bookings], [field.name for field in fields(Booking)])
    return '﻿' + stream.getvalue()


def save_report(analytics, token, date_from, date_to, folder):
    """Compute authorised aggregate data, then render; no individual record export."""
    report = analytics.report(token, date_from, date_to)
    try:
        from matplotlib.figure import Figure
        from matplotlib.backends.backend_agg import FigureCanvasAgg
        from matplotlib.ticker import MaxNLocator
    except ImportError as error:
        raise RuntimeError('Charts need matplotlib. Run: python -m pip install -r requirements.txt') from error
    folder = Path(folder)
    folder.mkdir(parents=True, exist_ok=True)
    specs = [('resources', 'resource_name', 'Resource demand', 'resource_demand.png'),
             ('daily', 'date', 'Booking trend', 'booking_trend.png'),
             ('departments', 'department', 'Bookings by user department', 'department_demand.png'),
             ('hours', 'hour', 'Bookings by start hour', 'start_hours.png')]
    for key, label, title, filename in specs:
        rows = report[key]
        figure = Figure(figsize=(10, 5.5), layout='constrained')
        FigureCanvasAgg(figure)
        axis = figure.subplots()
        labels = [row[label] for row in rows]
        values = [row['booking_count'] for row in rows]
        if key == 'resources':
            axis.barh(labels[::-1], values[::-1], color='#176b87')
            axis.set_xlabel('Non-cancelled bookings (count)')
            axis.xaxis.set_major_locator(MaxNLocator(integer=True))
            axis.set_xlim(left=0, right=max(values, default=0) * 1.1 or 1)
        elif key == 'daily':
            # Use date objects so ticks scale sensibly for long report windows.
            from datetime import date
            axis.plot([date.fromisoformat(value) for value in labels], values, color='#176b87', marker='.')
            figure.autofmt_xdate(rotation=35)
            axis.set_ylabel('Non-cancelled bookings (count)')
            axis.yaxis.set_major_locator(MaxNLocator(integer=True))
            axis.set_ylim(bottom=0, top=max(values, default=0) * 1.15 or 1)
        else:
            axis.bar(labels, values, color='#176b87')
            axis.tick_params(axis='x', labelrotation=45)
            axis.set_ylabel('Non-cancelled bookings (count)')
            axis.yaxis.set_major_locator(MaxNLocator(integer=True))
            axis.set_ylim(bottom=0, top=max(values, default=0) * 1.15 or 1)
        axis.set_title(f'{title}\n{date_from} to {date_to}')
        axis.grid(axis='x' if key == 'resources' else 'y', alpha=0.2)
        figure.savefig(folder / filename, dpi=140)
        write_csv(folder / (key + '.csv'), rows, list(rows[0]) if rows else [label, 'booking_count'])
    write_csv(folder / 'courses.csv', report['courses'], ['course', 'booking_count'])
    (folder / 'report.json').write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding='utf-8')
    summary = report['summary']
    rate = 'N/A (no bookings)' if summary['cancellation_rate'] is None else f"{summary['cancellation_rate']:.1%}"
    descriptions = [f"Total bookings: {summary['total_bookings']}",
                    f"Non-cancelled bookings: {summary['effective_bookings']}",
                    f"Cancelled bookings: {summary['cancelled_bookings']}",
                    f"Booked hours: {summary['booked_hours']:.2f}", f'Cancellation rate: {rate}']
    sections = []
    for key, label, title, filename in specs:
        rows = report[key]
        table = '<table><tr><th>' + escape(label) + '</th><th>booking_count</th></tr>'
        table += ''.join('<tr><td>' + escape(str(row[label])) + '</td><td>' + str(row['booking_count']) + '</td></tr>' for row in rows)
        sections.append(f'<section><h2>{escape(title)}</h2><img src="{filename}" alt="{escape(title)}">'
                        '<details><summary>Read chart data as a table</summary>' + table + '</table></details></section>')
    page = '''<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Campus booking report</title>
<style>body{font:17px/1.6 system-ui;margin:30px auto;padding:0 20px;max-width:1050px;color:#17242b}
img{width:100%;height:auto}table{border-collapse:collapse}td,th{border:1px solid #bbb;padding:6px 12px;text-align:left}
section{margin:35px 0}h1,h2{line-height:1.25}</style><h1>Campus resource booking report</h1>'''
    page += '<p>' + escape(date_from + ' to ' + date_to) + '</p>'
    page += '<ul>' + ''.join('<li>' + escape(value) + '</li>' for value in descriptions) + '</ul>'
    page += '''<p>All filters use the scheduled booking date, not the record creation date.
Charts count confirmed and completed bookings. Cancelled bookings are excluded from demand charts
but included in the cancellation-rate denominator. Booked hours are not observed attendance.
Zero-booking and archived resources remain in the resource table. Hour groups use booking start hour,
not the number of people concurrently present. Small-group aggregates can still be sensitive.</p>'''
    page += ''.join(sections) + '</html>'
    (folder / 'report.html').write_text(page, encoding='utf-8')
    return folder / 'report.html'
