from database import db_cursor


def migrate():
    with db_cursor() as (connection, cursor):
        for table_name in ("users", "students"):
            cursor.execute(
                """
                SELECT COUNT(*) AS column_exists
                FROM information_schema.columns
                WHERE table_schema = DATABASE()
                  AND table_name = %s
                  AND column_name = 'is_active'
                """,
                (table_name,),
            )
            if cursor.fetchone()["column_exists"] == 0:
                cursor.execute(
                    f"ALTER TABLE `{table_name}` "
                    "ADD COLUMN is_active BOOLEAN NOT NULL DEFAULT TRUE"
                )

        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS teacher_classes (
                teacher_id INT NOT NULL,
                class_id INT NOT NULL,
                assigned_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (teacher_id, class_id),
                KEY teacher_classes_class_id_idx (class_id),
                CONSTRAINT teacher_classes_teacher_fk
                    FOREIGN KEY (teacher_id) REFERENCES users (id),
                CONSTRAINT teacher_classes_class_fk
                    FOREIGN KEY (class_id) REFERENCES classes (id)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            """
        )
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS school_settings (
                setting_key VARCHAR(64) NOT NULL,
                setting_value TEXT NOT NULL,
                updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
                    ON UPDATE CURRENT_TIMESTAMP,
                PRIMARY KEY (setting_key)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            """
        )
        connection.commit()


if __name__ == "__main__":
    migrate()
    print("Database schema is up to date.")
