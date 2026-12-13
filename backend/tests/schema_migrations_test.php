<?php
declare(strict_types=1);

require dirname(__DIR__) . '/database/schema_migrations.php';

foreach (schemaMigrationFiles() as $file) {
    foreach (schemaMigrationStatements($file) as $statement) {
        schemaMigrationOperation($statement, $file);
    }
}

$file = '006_test.sql';
foreach ([
    'ALTER TABLE screen_layout_meta ADD COLUMN example DECIMAL(8, 2) NOT NULL DEFAULT 0',
    'CREATE INDEX idx_example ON screen_layout_meta (id, revision)',
    'CREATE TABLE IF NOT EXISTS example (id INT UNSIGNED PRIMARY KEY) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4',
] as $statement) {
    schemaMigrationOperation($statement, $file);
}

foreach ([
    'DELETE FROM screen_layout_meta',
    'DROP TABLE screen_layout_meta',
    'TRUNCATE TABLE screen_layout_meta',
    'UPDATE screen_layout_meta SET player_volume = NULL',
    'ALTER TABLE screen_layout_meta DROP COLUMN player_volume',
    'ALTER TABLE screen_layout_meta ADD COLUMN example INT, DROP COLUMN player_volume',
    'ALTER TABLE screen_layout_meta ADD COLUMN example INT; DELETE FROM screen_layout_meta',
    'ALTER TABLE screen_layout_meta ADD COLUMN example INT /*! , DROP COLUMN player_volume */',
    'CREATE TABLE IF NOT EXISTS example (id INT) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 AS SELECT id FROM screen_layout_meta',
] as $statement) {
    try {
        schemaMigrationOperation($statement, $file);
    } catch (RuntimeException) {
        continue;
    }
    throw new LogicException('A non-additive statement passed migration validation.');
}

echo "Schema migration validation passed.\n";
