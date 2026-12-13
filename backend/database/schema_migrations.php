<?php
declare(strict_types=1);

function schemaMigrationFiles(string $directory = __DIR__ . '/migrations'): array
{
    $files = glob($directory . '/*.sql') ?: [];
    sort($files, SORT_STRING);
    if (!$files) throw new RuntimeException('No schema migrations were deployed.');
    return $files;
}

function schemaMigrationRevision(): string
{
    $manifest = [hash_file('sha256', __FILE__)];
    foreach (schemaMigrationFiles() as $file) {
        $manifest[] = basename($file) . ':' . hash_file('sha256', $file);
    }
    return hash('sha256', implode("\n", $manifest));
}

function schemaMigrationStatements(string $file): array
{
    $sql = file_get_contents($file);
    if ($sql === false) throw new RuntimeException('Cannot read migration ' . basename($file));
    $body = preg_replace('/^\h*--[^\r\n]*$/m', '', $sql);
    return array_values(array_filter(array_map('trim', explode(';', $body)), fn($part) => $part !== ''));
}

/** Recognize only a single additive DDL operation. Never execute arbitrary SQL on deploy. */
function schemaMigrationOperation(string $sql, string $file): array
{
    $id = '[A-Za-z_][A-Za-z0-9_]*';
    $literal = "[-+]?[0-9]+(?:\\.[0-9]+)?|'[A-Za-z0-9 _.-]*'|NULL|CURRENT_TIMESTAMP";
    $type = "(?:TINYINT|SMALLINT|MEDIUMINT|INT|BIGINT|DECIMAL|FLOAT|DOUBLE|BIT|CHAR|VARCHAR|TEXT|MEDIUMTEXT|LONGTEXT|BLOB|MEDIUMBLOB|LONGBLOB|JSON|DATETIME|TIMESTAMP|DATE|TIME|BOOLEAN)(?:\\([0-9]+(?:,\\h*[0-9]+)?\\))?|ENUM\\('[A-Za-z0-9 _.-]*'(?:,\\h*'[A-Za-z0-9 _.-]*')*\\)";
    $column = "(?:$type)(?:\\s+UNSIGNED)?(?:\\s+(?:NOT\\s+)?NULL)?(?:\\s+DEFAULT\\s+(?:$literal))?";
    if (preg_match("~\\AALTER\\s+TABLE\\s+($id)\\s+ADD\\s+COLUMN\\s+($id)\\s+$column\\z~i", $sql, $matches)) {
        return ['column', $matches[1], $matches[2]];
    }

    if (preg_match("~\\AALTER\\s+TABLE\\s+($id)\\s+MODIFY\\s+COLUMN\\s+($id)\\s+$column\\z~i", $sql, $matches)) {
        return ['modify', $matches[1], $matches[2]];
    }

    $columns = "\\(\\s*$id(?:\\s*,\\s*$id)*\\s*\\)";
    if (preg_match("~\\A(?:CREATE\\s+INDEX\\s+($id)\\s+ON\\s+($id)\\s*$columns)\\z~i", $sql, $matches)) {
        return ['index', $matches[2], $matches[1]];
    }

    $definition = "(?:$id\\s+$column(?:\\s+AUTO_INCREMENT)?(?:\\s+PRIMARY\\s+KEY)?|PRIMARY\\s+KEY\\s*$columns|(?:UNIQUE\\s+)?KEY\\s+$id\\s*$columns)";
    $table = "\\ACREATE\\s+TABLE\\s+IF\\s+NOT\\s+EXISTS\\s+$id\\s*\\(";
    $engine = "\\)\\s+ENGINE=InnoDB\\s+DEFAULT\\s+CHARSET=utf8mb4\\z";
    if (preg_match("~$table\\s*$definition(?:\\s*,\\s*$definition)*\\s*$engine~i", $sql)) {
        return ['table', '', ''];
    }

    // The original, immutable bootstrap contains foreign keys and timestamp clauses.
    if (basename($file) === '001_relational_schema.sql'
        && hash_file('sha256', $file) === '75bd56f85b198baad0fd9f7e13981375f4dcd2c776410b7bcc179dee4639c062'
        && preg_match("~$table~i", $sql)) {
        return ['table', '', ''];
    }

    throw new RuntimeException('Migration ' . basename($file) . ' contains unsupported SQL.');
}

function schemaMigrationObjectExists(PDO $pdo, array $operation): bool
{
    [$kind, $table, $name] = $operation;
    if ($kind === 'table' || $kind === 'modify') return false;
    $source = $kind === 'column' ? 'COLUMNS' : 'STATISTICS';
    $field = $kind === 'column' ? 'COLUMN_NAME' : 'INDEX_NAME';
    $stmt = $pdo->prepare("SELECT 1 FROM information_schema.$source
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND $field = ? LIMIT 1");
    $stmt->execute([$table, $name]);
    return $stmt->fetchColumn() !== false;
}

function applySchemaMigrations(PDO $pdo, string $directory = __DIR__ . '/migrations'): array
{
    $files = schemaMigrationFiles($directory);
    $database = (string) $pdo->query('SELECT DATABASE()')->fetchColumn();
    $lock = 'signage-schema-' . substr(hash('sha256', $database), 0, 48);
    $acquire = $pdo->prepare('SELECT GET_LOCK(?, 10)');
    $acquire->execute([$lock]);
    if ((int) $acquire->fetchColumn() !== 1) throw new RuntimeException('Migration lock is busy.');

    try {
        $pdo->exec('CREATE TABLE IF NOT EXISTS migrations (
            id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
            migration VARCHAR(255) NOT NULL UNIQUE,
            applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4');

        $applied = array_fill_keys($pdo->query('SELECT migration FROM migrations')->fetchAll(PDO::FETCH_COLUMN), true);
        $pending = [];
        foreach ($files as $file) {
            $name = basename($file);
            if (isset($applied[$name])) continue;
            $statements = schemaMigrationStatements($file);
            if (!$statements) throw new RuntimeException('Empty migration ' . $name);
            foreach ($statements as $sql) $pending[$name][] = [$sql, schemaMigrationOperation($sql, $file)];
        }

        $record = $pdo->prepare('INSERT INTO migrations (migration) VALUES (?)');
        foreach ($pending as $name => $operations) {
            foreach ($operations as [$sql, $operation]) {
                if (!schemaMigrationObjectExists($pdo, $operation)) $pdo->exec($sql);
            }
            $record->execute([$name]);
        }
        return array_keys($pending);
    } finally {
        $release = $pdo->prepare('SELECT RELEASE_LOCK(?)');
        $release->execute([$lock]);
        $release->closeCursor();
    }
}
