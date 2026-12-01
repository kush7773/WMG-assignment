"""Domain errors: the interface can explain these without hiding coding bugs."""


class BookingError(Exception):
    """Base class for expected application errors."""


class ValidationError(BookingError):
    pass


class ConflictError(BookingError):
    pass


class NotFoundError(BookingError):
    pass


class AuthenticationError(BookingError):
    pass


class PermissionDenied(BookingError):
    pass
