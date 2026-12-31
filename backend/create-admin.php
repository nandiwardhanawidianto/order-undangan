<?php
// CLI only: never expose an initialization endpoint on the public website.
if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}
require __DIR__ . '/db.php';
require __DIR__ . '/auth.php';
if ($argc !== 3 || !validUsername($argv[1]) || trim($argv[2]) === '' || strlen($argv[2]) > 100) {
    fwrite(STDERR, "Usage: php backend/create-admin.php username \"Nama Admin\"\n");
    exit(1);
}
fwrite(STDOUT, "Masukkan password admin (8–72 byte): ");
$password = rtrim((string)fgets(STDIN), "\r\n");
if (!validPassword($password)) {
    fwrite(STDERR, "Password tidak valid.\n");
    exit(1);
}
try {
    $pdo = orderBoardDb();
    $stmt = $pdo->prepare('INSERT INTO order_board_users (username, display_name, password_hash, is_admin, must_change_password, created_at) VALUES (?, ?, ?, 1, 0, UTC_TIMESTAMP())');
    $stmt->execute([strtolower($argv[1]), trim($argv[2]), password_hash($password, PASSWORD_DEFAULT)]);
    fwrite(STDOUT, "Akun admin dibuat.\n");
} catch (Throwable $e) {
    fwrite(STDERR, "Gagal membuat admin. Periksa migrasi, konfigurasi, dan username unik.\n");
    exit(1);
}
