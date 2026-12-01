"""Small immutable output objects. Persistence and validation live elsewhere."""
from dataclasses import dataclass


@dataclass(frozen=True)
class Actor:
    user_id: int
    display_name: str
    role: str


@dataclass(frozen=True)
class Booking:
    booking_id: int
    user_id: int
    user_name: str
    resource_id: int
    resource_name: str
    resource_type: str
    booking_date: str
    start_time: str
    end_time: str
    status: str
    department: str
    course: str
    reason: str
    created_by: int

    def __str__(self):
        return (f'#{self.booking_id} | {self.resource_name} | {self.booking_date} '
                f'{self.start_time}-{self.end_time} | {self.status} | {self.user_name}')
