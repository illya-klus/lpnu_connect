from enum import Enum


class Role(str, Enum):
    STUDENT = "student"
    MODERATOR = "moderator"
    ADMIN = "admin"


class PostScope(str, Enum):
    GLOBAL = "global"
    FACULTY = "faculty"
    GROUP = "group"
    COMMUNITY = "community"


class CommunityType(str, Enum):
    FACULTY = "faculty"
    DORM = "dorm"
    CLUB = "club"
    COURSE = "course"
    CUSTOM = "custom"


class MemberRole(str, Enum):
    OWNER = "owner"
    MODERATOR = "moderator"
    MEMBER = "member"


class ReportStatus(str, Enum):
    PENDING = "pending"
    RESOLVED = "resolved"
    DISMISSED = "dismissed"


class ReportEntityType(str, Enum):
    POST = "post"
    COMMENT = "comment"
    USER = "user"


class LabRequestStatus(str, Enum):
    OPEN = "open"
    CLOSED = "closed"


class CalendarItemKind(str, Enum):
    EVENT = "event"
    DEADLINE = "deadline"
