from datetime import date, timedelta

from flask import abort, g, jsonify, request, session
from werkzeug.security import generate_password_hash

from auth import (
    current_user,
    login_required,
    new_csrf_token,
    public_user,
    verify_password,
)
from database import db_cursor

VALID_ROLES = {"admin", "teacher"}
VALID_ATTENDANCE_STATUSES = {"Present", "Absent", "Late"}
MAX_PAGE_SIZE = 500


def json_body():
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        abort(400, description="A JSON object is required")
    return payload


def required_text(payload, name, maximum):
    value = payload.get(name)
    if not isinstance(value, str) or not value.strip():
        abort(400, description=f"{name} is required")
    value = value.strip()
    if len(value) > maximum:
        abort(400, description=f"{name} must be {maximum} characters or fewer")
    return value


def parse_id(value, name):
    if isinstance(value, bool) or not isinstance(value, (int, str)):
        abort(400, description=f"{name} must be a positive integer")
    try:
        parsed = int(value)
    except (TypeError, ValueError):
        abort(400, description=f"{name} must be a positive integer")
    if parsed < 1:
        abort(400, description=f"{name} must be a positive integer")
    return parsed


def parse_date(value, name):
    if not value:
        abort(400, description=f"{name} is required")
    try:
        parsed = date.fromisoformat(value)
    except (TypeError, ValueError):
        abort(400, description=f"{name} must use YYYY-MM-DD format")
    if parsed.isoformat() != value:
        abort(400, description=f"{name} must use YYYY-MM-DD format")
    return parsed


def class_access_sql(user, class_column="c.id"):
    if user["role"] == "admin":
        return "", []
    return (
        f" AND {class_column} IN "
        "(SELECT class_id FROM teacher_classes WHERE teacher_id = %s)",
        [user["id"]],
    )


def ensure_class_access(cursor, user, class_id):
    if user["role"] == "admin":
        return
    cursor.execute(
        """
        SELECT 1
        FROM teacher_classes
        WHERE teacher_id = %s AND class_id = %s
        """,
        (user["id"], class_id),
    )
    if cursor.fetchone() is None:
        abort(403, description="You do not have access to this class")


def student_select_sql():
    return """
        SELECT s.id, s.roll_number, s.full_name, s.gender, s.class_id,
               s.is_active, s.created_at,
               c.class_name, c.section, c.academic_year
        FROM students s
        LEFT JOIN classes c ON c.id = s.class_id
    """


def student_public_fields(student):
    return {
        "id": student["id"],
        "roll_number": student["roll_number"],
        "full_name": student["full_name"],
        "gender": student["gender"],
        "class_id": student["class_id"],
        "class_name": student["class_name"],
        "section": student["section"],
        "academic_year": student["academic_year"],
        "is_active": bool(student["is_active"]),
        "created_at": student["created_at"].isoformat()
        if student["created_at"]
        else None,
    }


def class_exists(cursor, class_id):
    cursor.execute("SELECT id FROM classes WHERE id = %s", (class_id,))
    return cursor.fetchone() is not None


def validate_password(password):
    if not isinstance(password, str) or len(password) < 10:
        abort(400, description="Password must be at least 10 characters long")
    if len(password) > 256:
        abort(400, description="Password must be 256 characters or fewer")
    return password


def validate_role(value):
    if not isinstance(value, str) or value.strip().lower() not in VALID_ROLES:
        abort(400, description="role must be admin or teacher")
    return value.strip().lower()


def register_routes(app):
    @app.get("/api/auth/csrf")
    def csrf_token():
        token = session.get("csrf_token") or new_csrf_token()
        return jsonify({"csrf_token": token})

    @app.post("/api/auth/login")
    def login():
        payload = json_body()
        username = required_text(payload, "username", 50)
        password = payload.get("password")
        if not isinstance(password, str) or not password:
            abort(400, description="password is required")

        with db_cursor() as (_, cursor):
            cursor.execute(
                """
                SELECT id, full_name, username, password, role, is_active
                FROM users
                WHERE username = %s
                """,
                (username,),
            )
            user = cursor.fetchone()

        if (
            not user
            or not user["is_active"]
            or not user["role"]
            or user["role"].lower() not in VALID_ROLES
            or not verify_password(user, password)
        ):
            abort(401, description="Invalid username or password")

        session.clear()
        session.permanent = True
        session["user_id"] = user["id"]
        token = new_csrf_token()
        return jsonify({"user": public_user(user), "csrf_token": token})

    @app.get("/api/auth/me")
    @login_required()
    def me():
        return jsonify({"user": public_user(g.current_user)})

    @app.post("/api/auth/logout")
    @login_required()
    def logout():
        session.clear()
        return "", 204

    @app.get("/api/profile")
    @login_required()
    def profile():
        user = g.current_user
        with db_cursor() as (_, cursor):
            cursor.execute(
                """
                SELECT c.id, c.class_name, c.section, c.academic_year
                FROM classes c
                JOIN teacher_classes tc ON tc.class_id = c.id
                WHERE tc.teacher_id = %s
                ORDER BY c.class_name, c.section
                """,
                (user["id"],),
            )
            assigned_classes = cursor.fetchall() if user["role"] == "teacher" else []
        return jsonify({"user": public_user(user), "classes": assigned_classes})

    @app.get("/api/dashboard")
    @login_required()
    def dashboard():
        target_date = parse_date(
            request.args.get("date") or date.today().isoformat(), "date"
        )
        week_start = target_date - timedelta(days=target_date.weekday())
        week_end = week_start + timedelta(days=6)
        user = g.current_user
        scope, scope_params = class_access_sql(user, "s.class_id")

        with db_cursor() as (_, cursor):
            cursor.execute(
                f"""
                SELECT COUNT(*) AS total_students,
                       COALESCE(SUM(a.status = 'Present'), 0) AS present,
                       COALESCE(SUM(a.status = 'Late'), 0) AS late,
                       COALESCE(SUM(a.status = 'Absent'), 0) AS absent
                FROM students s
                LEFT JOIN attendance a
                    ON a.student_id = s.id AND a.attendance_date = %s
                WHERE s.is_active = TRUE{scope}
                """,
                [target_date, *scope_params],
            )
            stats = cursor.fetchone()
            total = stats["total_students"]
            attended = stats["present"] + stats["late"]
            stats["not_marked"] = max(
                total - stats["present"] - stats["late"] - stats["absent"], 0
            )
            stats["attendance_rate"] = (
                round(attended * 100 / total, 1) if total else 0
            )

            cursor.execute(
                f"""
                SELECT a.attendance_date AS day,
                       SUM(a.status = 'Present') AS present,
                       SUM(a.status = 'Late') AS late,
                       SUM(a.status = 'Absent') AS absent,
                       COUNT(*) AS marked
                FROM attendance a
                JOIN students s ON s.id = a.student_id
                WHERE a.attendance_date BETWEEN %s AND %s
                  AND s.is_active = TRUE{scope}
                GROUP BY a.attendance_date
                ORDER BY a.attendance_date
                """,
                [week_start, week_end, *scope_params],
            )
            by_day = {row["day"]: row for row in cursor.fetchall()}
            weekly = []
            for offset in range(7):
                day = week_start + timedelta(days=offset)
                row = by_day.get(day, {})
                marked = row.get("marked", 0)
                attending = row.get("present", 0) + row.get("late", 0)
                weekly.append(
                    {
                        "date": day.isoformat(),
                        "label": day.strftime("%a"),
                        "present": row.get("present", 0),
                        "late": row.get("late", 0),
                        "absent": row.get("absent", 0),
                        "marked": marked,
                        "attendance_rate": round(attending * 100 / total, 1)
                        if total
                        else 0,
                    }
                )

            class_scope, class_params = class_access_sql(user, "c.id")
            cursor.execute(
                f"""
                SELECT c.id, c.class_name, c.section, c.academic_year,
                       COALESCE(st.total_students, 0) AS total_students,
                       COALESCE(at.present, 0) AS present,
                       COALESCE(at.late, 0) AS late,
                       COALESCE(at.absent, 0) AS absent
                FROM classes c
                LEFT JOIN (
                    SELECT class_id, COUNT(*) AS total_students
                    FROM students
                    WHERE is_active = TRUE
                    GROUP BY class_id
                ) st ON st.class_id = c.id
                LEFT JOIN (
                    SELECT s.class_id,
                           SUM(a.status = 'Present') AS present,
                           SUM(a.status = 'Late') AS late,
                           SUM(a.status = 'Absent') AS absent
                    FROM attendance a
                    JOIN students s ON s.id = a.student_id
                    WHERE a.attendance_date = %s AND s.is_active = TRUE
                    GROUP BY s.class_id
                ) at ON at.class_id = c.id
                WHERE 1 = 1{class_scope}
                ORDER BY c.class_name, c.section
                """,
                [target_date, *class_params],
            )
            class_summaries = cursor.fetchall()
            for item in class_summaries:
                item["attendance_rate"] = round(
                    (item["present"] + item["late"]) * 100 / item["total_students"], 1
                ) if item["total_students"] else 0

            recent_scope, recent_params = class_access_sql(user, "s.class_id")
            cursor.execute(
                f"""
                SELECT a.id, a.student_id, a.attendance_date, a.status,
                       a.created_at, s.full_name, s.roll_number,
                       s.class_id, c.class_name, c.section,
                       u.full_name AS marked_by_name
                FROM attendance a
                JOIN students s ON s.id = a.student_id
                LEFT JOIN classes c ON c.id = s.class_id
                LEFT JOIN users u ON u.id = a.marked_by
                WHERE a.attendance_date = %s{recent_scope}
                ORDER BY a.created_at DESC, a.id DESC
                LIMIT 10
                """,
                [target_date, *recent_params],
            )
            recent = cursor.fetchall()

            cursor.execute(
                "SELECT setting_value FROM school_settings WHERE setting_key = 'school_name'"
            )
            setting = cursor.fetchone()

        return jsonify(
            {
                "date": target_date.isoformat(),
                "school_name": setting["setting_value"] if setting else None,
                "stats": stats,
                "weekly_attendance": weekly,
                "class_summaries": class_summaries,
                "recent_attendance": [
                    {
                        **item,
                        "attendance_date": item["attendance_date"].isoformat(),
                        "created_at": item["created_at"].isoformat()
                        if item["created_at"]
                        else None,
                    }
                    for item in recent
                ],
            }
        )

    @app.get("/api/settings")
    @login_required()
    def get_settings():
        with db_cursor() as (_, cursor):
            cursor.execute(
                "SELECT setting_key, setting_value FROM school_settings"
            )
            settings = {row["setting_key"]: row["setting_value"] for row in cursor}
        return jsonify({"settings": settings})

    @app.put("/api/settings")
    @login_required(roles={"admin"})
    def update_settings():
        payload = json_body()
        school_name = required_text(payload, "school_name", 120)
        with db_cursor() as (connection, cursor):
            cursor.execute(
                """
                INSERT INTO school_settings (setting_key, setting_value)
                VALUES ('school_name', %s)
                ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)
                """,
                (school_name,),
            )
            connection.commit()
        return jsonify({"settings": {"school_name": school_name}})

    @app.get("/api/classes")
    @login_required()
    def list_classes():
        target_date = parse_date(
            request.args.get("date") or date.today().isoformat(), "date"
        )
        scope, params = class_access_sql(g.current_user, "c.id")
        with db_cursor() as (_, cursor):
            cursor.execute(
                f"""
                SELECT c.id, c.class_name, c.section, c.academic_year,
                       COALESCE(st.student_count, 0) AS student_count,
                       COALESCE(at.present, 0) AS present,
                       COALESCE(at.late, 0) AS late,
                       COALESCE(at.absent, 0) AS absent
                FROM classes c
                LEFT JOIN (
                    SELECT class_id, COUNT(*) AS student_count
                    FROM students
                    WHERE is_active = TRUE
                    GROUP BY class_id
                ) st ON st.class_id = c.id
                LEFT JOIN (
                    SELECT s.class_id,
                           SUM(a.status = 'Present') AS present,
                           SUM(a.status = 'Late') AS late,
                           SUM(a.status = 'Absent') AS absent
                    FROM attendance a
                    JOIN students s ON s.id = a.student_id
                    WHERE a.attendance_date = %s AND s.is_active = TRUE
                    GROUP BY s.class_id
                ) at ON at.class_id = c.id
                WHERE 1 = 1{scope}
                ORDER BY c.class_name, c.section
                """,
                [target_date, *params],
            )
            items = cursor.fetchall()
        for item in items:
            item["attendance_rate"] = round(
                (item["present"] + item["late"]) * 100 / item["student_count"], 1
            ) if item["student_count"] else 0
        return jsonify({"items": items})

    @app.get("/api/classes/<int:class_id>")
    @login_required()
    def get_class(class_id):
        with db_cursor() as (_, cursor):
            ensure_class_access(cursor, g.current_user, class_id)
            cursor.execute(
                """
                SELECT c.id, c.class_name, c.section, c.academic_year,
                       COUNT(s.id) AS student_count
                FROM classes c
                LEFT JOIN students s ON s.class_id = c.id AND s.is_active = TRUE
                WHERE c.id = %s
                GROUP BY c.id
                """,
                (class_id,),
            )
            item = cursor.fetchone()
        if item is None:
            abort(404, description="Class not found")
        return jsonify({"item": item})

    @app.post("/api/classes")
    @login_required(roles={"admin"})
    def create_class():
        payload = json_body()
        class_name = required_text(payload, "class_name", 20)
        section = required_text(payload, "section", 10)
        academic_year = required_text(payload, "academic_year", 20)
        with db_cursor() as (connection, cursor):
            cursor.execute(
                """
                SELECT id FROM classes
                WHERE class_name = %s AND section = %s AND academic_year = %s
                """,
                (class_name, section, academic_year),
            )
            if cursor.fetchone():
                abort(409, description="This class section already exists")
            cursor.execute(
                """
                INSERT INTO classes (class_name, section, academic_year)
                VALUES (%s, %s, %s)
                """,
                (class_name, section, academic_year),
            )
            class_id = cursor.lastrowid
            connection.commit()
        return jsonify({"id": class_id}), 201

    @app.patch("/api/classes/<int:class_id>")
    @login_required(roles={"admin"})
    def update_class(class_id):
        payload = json_body()
        fields = {
            "class_name": ("class_name", 20),
            "section": ("section", 10),
            "academic_year": ("academic_year", 20),
        }
        updates = {
            column: required_text(payload, key, maximum)
            for key, (column, maximum) in fields.items()
            if key in payload
        }
        if not updates:
            abort(400, description="Provide at least one class field to update")
        with db_cursor() as (connection, cursor):
            cursor.execute("SELECT id FROM classes WHERE id = %s", (class_id,))
            if cursor.fetchone() is None:
                abort(404, description="Class not found")
            query = ", ".join(f"{column} = %s" for column in updates)
            cursor.execute(
                f"UPDATE classes SET {query} WHERE id = %s",
                [*updates.values(), class_id],
            )
            connection.commit()
        return jsonify({"message": "Class updated"})

    @app.delete("/api/classes/<int:class_id>")
    @login_required(roles={"admin"})
    def delete_class(class_id):
        with db_cursor() as (connection, cursor):
            cursor.execute("SELECT id FROM classes WHERE id = %s", (class_id,))
            if cursor.fetchone() is None:
                abort(404, description="Class not found")
            cursor.execute(
                """
                SELECT EXISTS(SELECT 1 FROM students WHERE class_id = %s)
                    OR EXISTS(SELECT 1 FROM teacher_classes WHERE class_id = %s)
                    AS in_use
                """,
                (class_id, class_id),
            )
            if cursor.fetchone()["in_use"]:
                abort(409, description="Move students and teachers before deleting this class")
            cursor.execute("DELETE FROM classes WHERE id = %s", (class_id,))
            connection.commit()
        return "", 204

    @app.get("/api/students")
    @login_required()
    def list_students():
        filters = ["1 = 1"]
        params = []
        class_id = request.args.get("class_id")
        search = request.args.get("q", "").strip()
        active_filter = request.args.get("active", "true").lower()
        if active_filter not in {"true", "false", "all"}:
            abort(400, description="active must be true, false, or all")
        if g.current_user["role"] == "teacher" and active_filter != "true":
            abort(403, description="Teachers can only view active students")
        if active_filter != "all":
            filters.append("s.is_active = %s")
            params.append(active_filter == "true")
        if class_id:
            class_id = parse_id(class_id, "class_id")
            filters.append("s.class_id = %s")
            params.append(class_id)
        if search:
            if len(search) > 100:
                abort(400, description="Search text must be 100 characters or fewer")
            filters.append(
                "(s.full_name LIKE %s OR s.roll_number LIKE %s)"
            )
            params.extend([f"%{search}%", f"%{search}%"])
        scope, scope_params = class_access_sql(g.current_user, "s.class_id")
        with db_cursor() as (_, cursor):
            if class_id:
                ensure_class_access(cursor, g.current_user, class_id)
            cursor.execute(
                student_select_sql()
                + " WHERE "
                + " AND ".join(filters)
                + scope
                + " ORDER BY s.full_name",
                [*params, *scope_params],
            )
            items = [student_public_fields(row) for row in cursor.fetchall()]
        return jsonify({"items": items, "total": len(items)})

    @app.get("/api/students/<int:student_id>")
    @login_required()
    def get_student(student_id):
        with db_cursor() as (_, cursor):
            cursor.execute(
                student_select_sql() + " WHERE s.id = %s",
                (student_id,),
            )
            student = cursor.fetchone()
            if student is None:
                abort(404, description="Student not found")
            if g.current_user["role"] == "teacher" and student["class_id"] is None:
                abort(404, description="Student not found")
            if student["class_id"] is not None:
                ensure_class_access(cursor, g.current_user, student["class_id"])
        return jsonify({"item": student_public_fields(student)})

    @app.post("/api/students")
    @login_required(roles={"admin"})
    def create_student():
        payload = json_body()
        roll_number = required_text(payload, "roll_number", 20)
        full_name = required_text(payload, "full_name", 100)
        class_id = parse_id(payload.get("class_id"), "class_id")
        gender = payload.get("gender")
        if gender is not None and (
            not isinstance(gender, str) or len(gender.strip()) > 20
        ):
            abort(400, description="gender must be 20 characters or fewer")
        with db_cursor() as (connection, cursor):
            if not class_exists(cursor, class_id):
                abort(400, description="The selected class does not exist")
            cursor.execute(
                """
                INSERT INTO students (roll_number, full_name, gender, class_id)
                VALUES (%s, %s, %s, %s)
                """,
                (roll_number, full_name, gender.strip() if gender else None, class_id),
            )
            student_id = cursor.lastrowid
            connection.commit()
        return jsonify({"id": student_id}), 201

    @app.patch("/api/students/<int:student_id>")
    @login_required(roles={"admin"})
    def update_student(student_id):
        payload = json_body()
        allowed = {"roll_number", "full_name", "gender", "class_id", "is_active"}
        if not payload or set(payload) - allowed:
            abort(400, description="Provide valid student fields to update")
        updates = {}
        if "roll_number" in payload:
            updates["roll_number"] = required_text(payload, "roll_number", 20)
        if "full_name" in payload:
            updates["full_name"] = required_text(payload, "full_name", 100)
        if "gender" in payload:
            gender = payload["gender"]
            if gender is not None and (
                not isinstance(gender, str) or len(gender.strip()) > 20
            ):
                abort(400, description="gender must be 20 characters or fewer")
            updates["gender"] = gender.strip() if gender else None
        if "class_id" in payload:
            class_id = parse_id(payload["class_id"], "class_id")
            updates["class_id"] = class_id
        if "is_active" in payload:
            if not isinstance(payload["is_active"], bool):
                abort(400, description="is_active must be a boolean")
            updates["is_active"] = payload["is_active"]
        with db_cursor() as (connection, cursor):
            cursor.execute("SELECT id FROM students WHERE id = %s", (student_id,))
            if cursor.fetchone() is None:
                abort(404, description="Student not found")
            if "class_id" in updates and not class_exists(cursor, updates["class_id"]):
                abort(400, description="The selected class does not exist")
            assignments = ", ".join(f"{field} = %s" for field in updates)
            cursor.execute(
                f"UPDATE students SET {assignments} WHERE id = %s",
                [*updates.values(), student_id],
            )
            connection.commit()
        return jsonify({"message": "Student updated"})

    @app.delete("/api/students/<int:student_id>")
    @login_required(roles={"admin"})
    def delete_student(student_id):
        with db_cursor() as (connection, cursor):
            cursor.execute(
                "UPDATE students SET is_active = FALSE WHERE id = %s",
                (student_id,),
            )
            if cursor.rowcount == 0:
                cursor.execute("SELECT id FROM students WHERE id = %s", (student_id,))
                if cursor.fetchone() is None:
                    abort(404, description="Student not found")
            connection.commit()
        return "", 204

    @app.get("/api/users")
    @login_required(roles={"admin"})
    def list_users():
        role = request.args.get("role")
        active = request.args.get("active", "true").lower()
        if active not in {"true", "false", "all"}:
            abort(400, description="active must be true, false, or all")
        filters = []
        params = []
        if role:
            role = validate_role(role)
            filters.append("u.role = %s")
            params.append(role)
        if active != "all":
            filters.append("u.is_active = %s")
            params.append(active == "true")
        where = " WHERE " + " AND ".join(filters) if filters else ""
        with db_cursor() as (_, cursor):
            cursor.execute(
                f"""
                SELECT u.id, u.full_name, u.username, u.role, u.is_active,
                       u.created_at, COUNT(tc.class_id) AS assigned_classes
                FROM users u
                LEFT JOIN teacher_classes tc ON tc.teacher_id = u.id
                {where}
                GROUP BY u.id
                ORDER BY u.full_name
                """,
                params,
            )
            items = [
                {
                    **{key: row[key] for key in ("id", "full_name", "username", "role")},
                    "role": row["role"].lower(),
                    "is_active": bool(row["is_active"]),
                    "created_at": row["created_at"].isoformat()
                    if row["created_at"]
                    else None,
                    "assigned_classes": row["assigned_classes"],
                }
                for row in cursor.fetchall()
            ]
        return jsonify({"items": items})

    @app.post("/api/users")
    @login_required(roles={"admin"})
    def create_user():
        payload = json_body()
        full_name = required_text(payload, "full_name", 100)
        username = required_text(payload, "username", 50)
        password = validate_password(payload.get("password"))
        role = validate_role(payload.get("role"))
        raw_class_ids = payload.get("class_ids", [])
        if role != "teacher" and raw_class_ids:
            abort(400, description="Only teacher accounts can be assigned classes")
        if not isinstance(raw_class_ids, list):
            abort(400, description="class_ids must be an array")
        class_ids = [parse_id(value, "class_id") for value in raw_class_ids]
        if len(set(class_ids)) != len(class_ids):
            abort(400, description="class_ids must not contain duplicates")
        with db_cursor() as (connection, cursor):
            if class_ids:
                placeholders = ", ".join(["%s"] * len(class_ids))
                cursor.execute(
                    f"SELECT id FROM classes WHERE id IN ({placeholders})",
                    class_ids,
                )
                if len(cursor.fetchall()) != len(class_ids):
                    abort(400, description="One or more classes do not exist")
            cursor.execute(
                """
                INSERT INTO users (full_name, username, password, role, is_active)
                VALUES (%s, %s, %s, %s, TRUE)
                """,
                (full_name, username, generate_password_hash(password), role),
            )
            user_id = cursor.lastrowid
            if class_ids:
                cursor.executemany(
                    "INSERT INTO teacher_classes (teacher_id, class_id) VALUES (%s, %s)",
                    [(user_id, class_id) for class_id in class_ids],
                )
            connection.commit()
        return jsonify({"id": user_id}), 201

    @app.patch("/api/users/<int:user_id>")
    @login_required(roles={"admin"})
    def update_user(user_id):
        payload = json_body()
        allowed = {"full_name", "username", "password", "role", "is_active"}
        if not payload or set(payload) - allowed:
            abort(400, description="Provide valid account fields to update")
        updates = {}
        if "full_name" in payload:
            updates["full_name"] = required_text(payload, "full_name", 100)
        if "username" in payload:
            updates["username"] = required_text(payload, "username", 50)
        if "password" in payload:
            updates["password"] = generate_password_hash(
                validate_password(payload["password"])
            )
        if "role" in payload:
            updates["role"] = validate_role(payload["role"])
        if "is_active" in payload:
            if not isinstance(payload["is_active"], bool):
                abort(400, description="is_active must be a boolean")
            updates["is_active"] = payload["is_active"]

        with db_cursor() as (connection, cursor):
            cursor.execute(
                "SELECT id, role, is_active FROM users WHERE id = %s FOR UPDATE",
                (user_id,),
            )
            current = cursor.fetchone()
            if current is None:
                abort(404, description="Account not found")
            becoming_inactive_admin = (
                current["role"].lower() == "admin"
                and (
                    updates.get("role", "admin") != "admin"
                    or updates.get("is_active", True) is False
                )
                and current["is_active"]
            )
            if becoming_inactive_admin:
                cursor.execute(
                    "SELECT COUNT(*) AS count FROM users WHERE role = 'admin' AND is_active = TRUE"
                )
                if cursor.fetchone()["count"] <= 1:
                    abort(409, description="The last active admin cannot be disabled or demoted")
            if "role" in updates and updates["role"] != current["role"].lower():
                cursor.execute(
                    "DELETE FROM teacher_classes WHERE teacher_id = %s", (user_id,)
                )
            assignments = ", ".join(f"{field} = %s" for field in updates)
            cursor.execute(
                f"UPDATE users SET {assignments} WHERE id = %s",
                [*updates.values(), user_id],
            )
            connection.commit()
        if user_id == g.current_user["id"] and (
            updates.get("is_active") is False
            or updates.get("role", "admin") != "admin"
        ):
            session.clear()
        return jsonify({"message": "Account updated"})

    @app.delete("/api/users/<int:user_id>")
    @login_required(roles={"admin"})
    def deactivate_user(user_id):
        with db_cursor() as (connection, cursor):
            cursor.execute(
                "SELECT id, role, is_active FROM users WHERE id = %s FOR UPDATE",
                (user_id,),
            )
            user = cursor.fetchone()
            if user is None:
                abort(404, description="Account not found")
            if user["role"].lower() == "admin" and user["is_active"]:
                cursor.execute(
                    "SELECT COUNT(*) AS count FROM users WHERE role = 'admin' AND is_active = TRUE"
                )
                if cursor.fetchone()["count"] <= 1:
                    abort(409, description="The last active admin cannot be disabled")
            cursor.execute(
                "UPDATE users SET is_active = FALSE WHERE id = %s", (user_id,)
            )
            connection.commit()
        if user_id == g.current_user["id"]:
            session.clear()
        return "", 204

    @app.put("/api/users/<int:user_id>/classes")
    @login_required(roles={"admin"})
    def set_teacher_classes(user_id):
        payload = json_body()
        class_ids = payload.get("class_ids")
        if not isinstance(class_ids, list):
            abort(400, description="class_ids must be an array")
        parsed_ids = [parse_id(value, "class_id") for value in class_ids]
        if len(set(parsed_ids)) != len(parsed_ids):
            abort(400, description="class_ids must not contain duplicates")
        with db_cursor() as (connection, cursor):
            cursor.execute("SELECT role FROM users WHERE id = %s", (user_id,))
            user = cursor.fetchone()
            if user is None:
                abort(404, description="Account not found")
            if user["role"].lower() != "teacher":
                abort(400, description="Classes can only be assigned to teacher accounts")
            if parsed_ids:
                placeholders = ", ".join(["%s"] * len(parsed_ids))
                cursor.execute(
                    f"SELECT id FROM classes WHERE id IN ({placeholders})",
                    parsed_ids,
                )
                if len(cursor.fetchall()) != len(parsed_ids):
                    abort(400, description="One or more classes do not exist")
            cursor.execute(
                "DELETE FROM teacher_classes WHERE teacher_id = %s", (user_id,)
            )
            if parsed_ids:
                cursor.executemany(
                    "INSERT INTO teacher_classes (teacher_id, class_id) VALUES (%s, %s)",
                    [(user_id, class_id) for class_id in parsed_ids],
                )
            connection.commit()
        return jsonify({"message": "Teacher class assignments updated"})

    @app.get("/api/users/<int:user_id>/classes")
    @login_required(roles={"admin"})
    def get_teacher_classes(user_id):
        with db_cursor() as (_, cursor):
            cursor.execute("SELECT role FROM users WHERE id = %s", (user_id,))
            user = cursor.fetchone()
            if user is None:
                abort(404, description="Account not found")
            if user["role"].lower() != "teacher":
                abort(400, description="Class assignments are only available for teachers")
            cursor.execute(
                "SELECT class_id FROM teacher_classes WHERE teacher_id = %s ORDER BY class_id",
                (user_id,),
            )
            class_ids = [row["class_id"] for row in cursor.fetchall()]
        return jsonify({"class_ids": class_ids})

    @app.get("/api/attendance")
    @login_required()
    def list_attendance():
        single_date = request.args.get("date")
        start_value = request.args.get("start_date")
        end_value = request.args.get("end_date")
        filters = []
        params = []
        if single_date and (start_value or end_value):
            abort(400, description="Use date or a start_date/end_date range, not both")
        if single_date:
            filters.append("a.attendance_date = %s")
            params.append(parse_date(single_date, "date"))
        elif start_value or end_value:
            start_date = parse_date(start_value, "start_date")
            end_date = parse_date(end_value, "end_date")
            if end_date < start_date:
                abort(400, description="end_date must not be before start_date")
            if end_date - start_date > timedelta(days=366):
                abort(400, description="Date range cannot exceed 366 days")
            filters.append("a.attendance_date BETWEEN %s AND %s")
            params.extend([start_date, end_date])
        else:
            filters.append("a.attendance_date = %s")
            params.append(date.today())
        class_id = request.args.get("class_id")
        if class_id:
            class_id = parse_id(class_id, "class_id")
            filters.append("s.class_id = %s")
            params.append(class_id)
        status = request.args.get("status")
        if status:
            if status not in VALID_ATTENDANCE_STATUSES:
                abort(400, description="status must be Present, Absent, or Late")
            filters.append("a.status = %s")
            params.append(status)
        search = request.args.get("q", "").strip()
        if search:
            filters.append("(s.full_name LIKE %s OR s.roll_number LIKE %s)")
            params.extend([f"%{search}%", f"%{search}%"])
        scope, scope_params = class_access_sql(g.current_user, "s.class_id")
        try:
            limit = min(max(int(request.args.get("limit", 100)), 1), MAX_PAGE_SIZE)
            offset = max(int(request.args.get("offset", 0)), 0)
        except ValueError:
            abort(400, description="limit and offset must be integers")
        where = " AND ".join(filters) + scope
        with db_cursor() as (_, cursor):
            if class_id:
                ensure_class_access(cursor, g.current_user, class_id)
            cursor.execute(
                """
                SELECT COUNT(*) AS total
                FROM attendance a
                JOIN students s ON s.id = a.student_id
                WHERE
                """ + where,
                [*params, *scope_params],
            )
            total = cursor.fetchone()["total"]
            cursor.execute(
                """
                SELECT a.id, a.student_id, a.attendance_date, a.status,
                       a.marked_by, a.created_at, s.full_name, s.roll_number,
                       s.class_id, c.class_name, c.section, u.full_name AS marked_by_name
                FROM attendance a
                JOIN students s ON s.id = a.student_id
                LEFT JOIN classes c ON c.id = s.class_id
                LEFT JOIN users u ON u.id = a.marked_by
                WHERE
                """ + where + " ORDER BY a.attendance_date DESC, a.created_at DESC LIMIT %s OFFSET %s",
                [*params, *scope_params, limit, offset],
            )
            items = cursor.fetchall()
        for item in items:
            item["attendance_date"] = item["attendance_date"].isoformat()
            item["created_at"] = item["created_at"].isoformat() if item["created_at"] else None
        return jsonify({"items": items, "total": total, "limit": limit, "offset": offset})

    @app.post("/api/attendance/bulk")
    @login_required(roles={"admin", "teacher"})
    def mark_attendance():
        payload = json_body()
        class_id = parse_id(payload.get("class_id"), "class_id")
        attendance_date = parse_date(payload.get("date"), "date")
        records = payload.get("records")
        if not isinstance(records, list) or not records or len(records) > MAX_PAGE_SIZE:
            abort(400, description=f"records must contain between 1 and {MAX_PAGE_SIZE} items")
        normalized = []
        for record in records:
            if not isinstance(record, dict):
                abort(400, description="Each attendance record must be an object")
            student_id = parse_id(record.get("student_id"), "student_id")
            status = record.get("status")
            if status not in VALID_ATTENDANCE_STATUSES:
                abort(400, description="status must be Present, Absent, or Late")
            normalized.append((student_id, status))
        ids = [student_id for student_id, _ in normalized]
        if len(set(ids)) != len(ids):
            abort(400, description="A student can appear only once in each attendance submission")
        with db_cursor() as (connection, cursor):
            ensure_class_access(cursor, g.current_user, class_id)
            placeholders = ", ".join(["%s"] * len(ids))
            cursor.execute(
                f"""
                SELECT id FROM students
                WHERE class_id = %s AND is_active = TRUE
                  AND id IN ({placeholders})
                """,
                [class_id, *ids],
            )
            if len(cursor.fetchall()) != len(ids):
                abort(400, description="Every student must belong to this class and be active")
            created = updated = 0
            for student_id, status in normalized:
                cursor.execute(
                    """
                    SELECT id FROM attendance
                    WHERE student_id = %s AND attendance_date = %s
                    FOR UPDATE
                    """,
                    (student_id, attendance_date),
                )
                existing = cursor.fetchone()
                if existing:
                    cursor.execute(
                        """
                        UPDATE attendance
                        SET status = %s, marked_by = %s
                        WHERE id = %s
                        """,
                        (status, g.current_user["id"], existing["id"]),
                    )
                    updated += 1
                else:
                    cursor.execute(
                        """
                        INSERT INTO attendance
                            (student_id, attendance_date, status, marked_by)
                        VALUES (%s, %s, %s, %s)
                        """,
                        (student_id, attendance_date, status, g.current_user["id"]),
                    )
                    created += 1
            connection.commit()
        return jsonify({"created": created, "updated": updated}), 200

    @app.patch("/api/attendance/<int:attendance_id>")
    @login_required()
    def update_attendance(attendance_id):
        payload = json_body()
        status = payload.get("status")
        if status not in VALID_ATTENDANCE_STATUSES:
            abort(400, description="status must be Present, Absent, or Late")
        with db_cursor() as (connection, cursor):
            cursor.execute(
                """
                SELECT s.class_id
                FROM attendance a
                JOIN students s ON s.id = a.student_id
                WHERE a.id = %s
                """,
                (attendance_id,),
            )
            row = cursor.fetchone()
            if row is None:
                abort(404, description="Attendance record not found")
            ensure_class_access(cursor, g.current_user, row["class_id"])
            cursor.execute(
                "UPDATE attendance SET status = %s, marked_by = %s WHERE id = %s",
                (status, g.current_user["id"], attendance_id),
            )
            connection.commit()
        return jsonify({"message": "Attendance updated"})

    @app.delete("/api/attendance/<int:attendance_id>")
    @login_required(roles={"admin"})
    def delete_attendance(attendance_id):
        with db_cursor() as (connection, cursor):
            cursor.execute("DELETE FROM attendance WHERE id = %s", (attendance_id,))
            if cursor.rowcount == 0:
                abort(404, description="Attendance record not found")
            connection.commit()
        return "", 204

    @app.get("/api/reports/attendance")
    @login_required()
    def attendance_report():
        start_date = parse_date(request.args.get("start_date"), "start_date")
        end_date = parse_date(request.args.get("end_date"), "end_date")
        if end_date < start_date:
            abort(400, description="end_date must not be before start_date")
        if end_date - start_date > timedelta(days=366):
            abort(400, description="Date range cannot exceed 366 days")
        group_by = request.args.get("group_by", "day")
        if group_by not in {"day", "month"}:
            abort(400, description="group_by must be day or month")
        date_group = (
            "DATE_FORMAT(a.attendance_date, '%Y-%m')"
            if group_by == "month"
            else "DATE_FORMAT(a.attendance_date, '%Y-%m-%d')"
        )
        class_id = request.args.get("class_id")
        filters = ["a.attendance_date BETWEEN %s AND %s"]
        params = [start_date, end_date]
        if class_id:
            class_id = parse_id(class_id, "class_id")
            filters.append("s.class_id = %s")
            params.append(class_id)
        scope, scope_params = class_access_sql(g.current_user, "s.class_id")
        with db_cursor() as (_, cursor):
            if class_id:
                ensure_class_access(cursor, g.current_user, class_id)
            cursor.execute(
                f"""
                SELECT {date_group} AS period, s.class_id,
                       c.class_name, c.section,
                       COUNT(*) AS marked,
                       SUM(a.status = 'Present') AS present,
                       SUM(a.status = 'Late') AS late,
                       SUM(a.status = 'Absent') AS absent
                FROM attendance a
                JOIN students s ON s.id = a.student_id
                LEFT JOIN classes c ON c.id = s.class_id
                WHERE {' AND '.join(filters)}{scope}
                GROUP BY period, s.class_id, c.class_name, c.section
                ORDER BY period, c.class_name, c.section
                """,
                [*params, *scope_params],
            )
            items = cursor.fetchall()
        for item in items:
            item["attendance_rate"] = round(
                (item["present"] + item["late"]) * 100 / item["marked"], 1
            ) if item["marked"] else 0
        return jsonify(
            {
                "start_date": start_date.isoformat(),
                "end_date": end_date.isoformat(),
                "group_by": group_by,
                "items": items,
            }
        )
