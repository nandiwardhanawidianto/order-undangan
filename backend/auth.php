<?php
function publicUser(array $user): array {
    return [
        'id' => (int)$user['id'],
        'username' => $user['username'],
        'name' => $user['display_name'],
        'isAdmin' => (bool)$user['is_admin'],
        'mustChangePassword' => (bool)$user['must_change_password'],
    ];
}

function validUsername($value): bool {
    return is_string($value) && preg_match('/^[a-zA-Z0-9._-]{3,64}$/D', $value) === 1;
}

function validPassword($value): bool {
    return is_string($value) && strlen($value) >= 8 && strlen($value) <= 72 && strpos($value, "\0") === false;
}

function readSessionToken(): string {
    // A custom token header also works with PHP CGI/FastCGI hosting and Tauri.
    $token = $_SERVER['HTTP_X_ORDER_SESSION'] ?? '';
    return preg_match('/^[a-f0-9]{64}$/D', $token) ? $token : '';
}

function createSession(PDO $pdo, int $userId): string {
    $token = bin2hex(random_bytes(32));
    $stmt = $pdo->prepare('INSERT INTO order_board_sessions (token_hash, user_id, expires_at) VALUES (?, ?, UTC_TIMESTAMP() + INTERVAL 12 HOUR)');
    $stmt->execute([hash('sha256', $token), $userId]);
    return $token;
}

function requireUser(PDO $pdo): array {
    $token = readSessionToken();
    if (!$token) respond(['message' => 'Silakan login kembali.'], 401);
    $stmt = $pdo->prepare('SELECT u.* FROM order_board_sessions s JOIN order_board_users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > UTC_TIMESTAMP()');
    $stmt->execute([hash('sha256', $token)]);
    $user = $stmt->fetch();
    if (!$user) respond(['message' => 'Sesi berakhir. Silakan login kembali.'], 401);
    return $user;
}

function countLoginAttempt(PDO $pdo, string $key): int {
    $stmt = $pdo->prepare('INSERT INTO order_board_login_limits (limit_key, attempts, window_start) VALUES (?, 1, UTC_TIMESTAMP())
        ON DUPLICATE KEY UPDATE attempts = IF(window_start < UTC_TIMESTAMP() - INTERVAL 15 MINUTE, 1, attempts + 1),
        window_start = IF(window_start < UTC_TIMESTAMP() - INTERVAL 15 MINUTE, UTC_TIMESTAMP(), window_start)');
    $stmt->execute([$key]);
    $stmt = $pdo->prepare('SELECT attempts FROM order_board_login_limits WHERE limit_key = ?');
    $stmt->execute([$key]);
    return (int)$stmt->fetchColumn();
}

function login(PDO $pdo, array $body): void {
    $username = is_string($body['username'] ?? null) ? strtolower(trim($body['username'])) : '';
    $password = $body['password'] ?? '';
    $ipKey = hash('sha256', 'ip:' . ($_SERVER['REMOTE_ADDR'] ?? 'unknown'));
    $nameKey = hash('sha256', 'user:' . substr($username, 0, 64));
    if (countLoginAttempt($pdo, $ipKey) > 40 || countLoginAttempt($pdo, $nameKey) > 10) {
        respond(['message' => 'Terlalu banyak percobaan login. Coba lagi setelah 15 menit.'], 429);
    }
    if (!validUsername($username) || !validPassword($password)) respond(['message' => 'Username atau password salah.'], 401);
    $stmt = $pdo->prepare('SELECT * FROM order_board_users WHERE username = ?');
    $stmt->execute([$username]);
    $user = $stmt->fetch();
    // Use a dummy hash when the username is unknown, avoiding a fast user-existence check.
    $hash = $user ? $user['password_hash'] : '$2y$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2uheWG/igi.';
    if (!password_verify($password, $hash) || !$user) respond(['message' => 'Username atau password salah.'], 401);
    $pdo->prepare('DELETE FROM order_board_login_limits WHERE limit_key = ?')->execute([$nameKey]);
    $pdo->exec('DELETE FROM order_board_login_limits WHERE window_start < UTC_TIMESTAMP() - INTERVAL 1 DAY');
    $pdo->exec('DELETE FROM order_board_sessions WHERE expires_at <= UTC_TIMESTAMP()');
    // Re-read and lock the account so a concurrent password reset cannot issue a stale session.
    $pdo->beginTransaction();
    $stmt = $pdo->prepare('SELECT * FROM order_board_users WHERE id = ? FOR UPDATE');
    $stmt->execute([$user['id']]);
    $current = $stmt->fetch();
    if (!$current || $current['password_hash'] !== $user['password_hash']) {
        $pdo->rollBack();
        respond(['message' => 'Username atau password salah.'], 401);
    }
    $token = createSession($pdo, (int)$current['id']);
    $pdo->commit();
    respond(['user' => publicUser($current), 'token' => $token]);
}

function changePassword(PDO $pdo, array $user, array $body): void {
    $current = $body['currentPassword'] ?? '';
    $next = $body['password'] ?? '';
    if (!validPassword($current) || !validPassword($next)) respond(['message' => 'Password baru minimal 8 karakter, maksimal 72 byte.'], 422);
    $pdo->beginTransaction();
    $stmt = $pdo->prepare('SELECT * FROM order_board_users WHERE id = ? FOR UPDATE');
    $stmt->execute([$user['id']]);
    $locked = $stmt->fetch();
    if (!$locked || !password_verify($current, $locked['password_hash'])) {
        $pdo->rollBack();
        respond(['message' => 'Password saat ini salah.'], 422);
    }
    if ($current === $next) {
        $pdo->rollBack();
        respond(['message' => 'Gunakan password baru yang berbeda.'], 422);
    }
    $pdo->prepare('UPDATE order_board_users SET password_hash = ?, must_change_password = 0 WHERE id = ?')->execute([password_hash($next, PASSWORD_DEFAULT), $user['id']]);
    $pdo->prepare('DELETE FROM order_board_sessions WHERE user_id = ?')->execute([$user['id']]);
    $token = createSession($pdo, (int)$user['id']);
    $pdo->commit();
    $user['must_change_password'] = 0;
    respond(['user' => publicUser($user), 'token' => $token]);
}

function createStaff(PDO $pdo, array $body): void {
    $username = is_string($body['username'] ?? null) ? strtolower(trim($body['username'])) : '';
    $name = is_string($body['name'] ?? null) ? trim($body['name']) : '';
    $password = $body['password'] ?? '';
    if (!validUsername($username) || $name === '' || strlen($name) > 100 || !validPassword($password)) {
        respond(['message' => 'Isi nama, username (3–64 huruf/angka/titik/garis), dan password 8–72 byte.'], 422);
    }
    try {
        $pdo->prepare('INSERT INTO order_board_users (username, display_name, password_hash, is_admin, must_change_password, created_at) VALUES (?, ?, ?, 0, 1, UTC_TIMESTAMP())')
            ->execute([$username, $name, password_hash($password, PASSWORD_DEFAULT)]);
    } catch (PDOException $e) {
        if ($e->getCode() === '23000') respond(['message' => 'Username sudah dipakai.'], 422);
        throw $e;
    }
    respond(['message' => 'Akun dibuat.'], 201);
}

function resetStaffPassword(PDO $pdo, array $actor, int $id, array $body): void {
    if ($id === (int)$actor['id']) respond(['message' => 'Gunakan menu Ubah Password untuk akun sendiri.'], 422);
    $password = $body['password'] ?? '';
    if (!validPassword($password)) respond(['message' => 'Password sementara minimal 8 karakter, maksimal 72 byte.'], 422);
    $pdo->beginTransaction();
    $stmt = $pdo->prepare('SELECT id, is_admin FROM order_board_users WHERE id = ? FOR UPDATE');
    $stmt->execute([$id]);
    $target = $stmt->fetch();
    if (!$target || $target['is_admin']) {
        $pdo->rollBack();
        respond(['message' => 'Akun karyawan tidak ditemukan.'], 404);
    }
    $pdo->prepare('UPDATE order_board_users SET password_hash = ?, must_change_password = 1 WHERE id = ?')->execute([password_hash($password, PASSWORD_DEFAULT), $id]);
    $pdo->prepare('DELETE FROM order_board_sessions WHERE user_id = ?')->execute([$id]);
    $pdo->commit();
    respond(['message' => 'Password direset. Karyawan harus login dan mengganti password.']);
}
