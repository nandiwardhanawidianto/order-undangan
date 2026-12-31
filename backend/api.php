<?php
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
// No cookies or ambient credentials: only the explicit random session token is accepted.
// Wildcard CORS preserves the existing Tauri/local frontend integration.
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Headers: Content-Type, Accept, X-Order-Session');
header('Access-Control-Allow-Methods: GET, POST, PUT, PATCH, DELETE, OPTIONS');
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { http_response_code(204); exit; }
ini_set('display_errors', '0');

function respond($data, int $status = 200): void {
    http_response_code($status);
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE);
    exit;
}

require __DIR__ . '/db.php';
require __DIR__ . '/auth.php';

function normalizeLegacyType(?string $type): string {
    return $type === 'Digital + Cetak' ? 'Cetak' : (string)$type;
}

function utcIso($value): ?string {
    return $value ? str_replace(' ', 'T', $value) . 'Z' : null;
}

function mapOrder(array $row): array {
    return [
        'id' => (int)$row['id'],
        'orderNo' => $row['order_no'],
        'type' => normalizeLegacyType($row['order_type'] ?? ''),
        'variant' => $row['variant'],
        'qty' => (int)$row['quantity'],
        'couple' => $row['couple_name'],
        'status' => $row['status'],
        'notes' => $row['notes'],
        'createdAt' => $row['created_at'],
        'updatedAt' => $row['updated_at'],
        'createdBy' => $row['creator_name'],
        'createdByAt' => utcIso($row['created_by_at']),
        'assignedToUserId' => $row['assigned_to_user_id'] === null ? null : (int)$row['assigned_to_user_id'],
        'assignedTo' => $row['assignee_name'],
        'updatedBy' => $row['editor_name'],
        'updatedByAt' => utcIso($row['updated_by_at']),
    ];
}

function orderSelect(): string {
    return 'SELECT o.*, c.display_name AS creator_name, a.display_name AS assignee_name, e.display_name AS editor_name
        FROM wedding_orders o
        LEFT JOIN order_board_users c ON c.id = o.created_by_user_id
        LEFT JOIN order_board_users a ON a.id = o.assigned_to_user_id
        LEFT JOIN order_board_users e ON e.id = o.updated_by_user_id';
}

function fetchOrder(PDO $pdo, int $id): array {
    $stmt = $pdo->prepare(orderSelect() . ' WHERE o.id = ?');
    $stmt->execute([$id]);
    $row = $stmt->fetch();
    if (!$row) respond(['message' => 'Order tidak ditemukan.'], 404);
    return $row;
}

function lockOrder(PDO $pdo, int $id): array {
    $stmt = $pdo->prepare('SELECT * FROM wedding_orders WHERE id = ? FOR UPDATE');
    $stmt->execute([$id]);
    $row = $stmt->fetch();
    if (!$row) {
        $pdo->rollBack();
        respond(['message' => 'Order tidak ditemukan.'], 404);
    }
    return $row;
}

function validateOrder(array $body, array $statuses, array $types): array {
    $orderNo = trim((string)($body['orderNo'] ?? ''));
    $type = normalizeLegacyType((string)($body['type'] ?? ''));
    $variant = trim((string)($body['variant'] ?? ''));
    $qty = max(1, (int)($body['qty'] ?? 1));
    $couple = trim((string)($body['couple'] ?? ''));
    $status = (string)($body['status'] ?? 'Orderan Masuk');
    $notes = trim((string)($body['notes'] ?? ''));
    if ($orderNo === '' || $couple === '') respond(['message' => 'No pesanan dan nama mempelai wajib diisi.'], 422);
    if (!in_array($type, $types, true)) respond(['message' => 'Jenis order tidak valid.'], 422);
    if (!in_array($status, $statuses, true)) respond(['message' => 'Status tidak valid.'], 422);
    return [
        'order_no' => $orderNo, 'order_type' => $type, 'variant' => $variant === '' ? null : $variant,
        'quantity' => $qty, 'couple_name' => $couple, 'status' => $status, 'notes' => $notes === '' ? null : $notes,
    ];
}

function resolveAssignee(PDO $pdo, $value): ?int {
    if ($value === null || $value === '') return null;
    if (!is_int($value) && !(is_string($value) && ctype_digit($value))) respond(['message' => 'Penanggung jawab tidak valid.'], 422);
    $id = (int)$value;
    $stmt = $pdo->prepare('SELECT id FROM order_board_users WHERE id = ?');
    $stmt->execute([$id]);
    if (!$stmt->fetchColumn()) respond(['message' => 'Penanggung jawab tidak ditemukan.'], 422);
    return $id;
}

function userName(PDO $pdo, $id): string {
    if (!$id) return 'Belum ditugaskan';
    $stmt = $pdo->prepare('SELECT display_name FROM order_board_users WHERE id = ?');
    $stmt->execute([$id]);
    return $stmt->fetchColumn() ?: 'Belum diketahui';
}

function addActivity(PDO $pdo, array $order, array $actor, string $action, array $details): void {
    $stmt = $pdo->prepare('INSERT INTO order_board_activity (order_id, order_no, actor_id, actor_name, action, details, occurred_at) VALUES (?, ?, ?, ?, ?, ?, UTC_TIMESTAMP())');
    $stmt->execute([$order['id'], $order['order_no'], $actor['id'], $actor['display_name'], $action,
        json_encode($details, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE | JSON_THROW_ON_ERROR)]);
}

function describeChanges(PDO $pdo, array $before, array $after): array {
    $labels = ['order_no' => 'No pesanan', 'order_type' => 'Jenis order', 'variant' => 'Varian', 'quantity' => 'Jumlah', 'couple_name' => 'Nama mempelai', 'notes' => 'Catatan'];
    $details = [];
    foreach ($labels as $field => $label) {
        $old = $field === 'order_type' ? normalizeLegacyType($before[$field]) : (string)$before[$field];
        if ($old !== (string)$after[$field]) $details[] = $label . ' diubah';
    }
    if ($before['status'] !== $after['status']) $details[] = 'Status: ' . $before['status'] . ' → ' . $after['status'];
    if ((int)$before['assigned_to_user_id'] !== (int)$after['assigned_to_user_id']) {
        $details[] = 'Penanggung jawab: ' . userName($pdo, $before['assigned_to_user_id']) . ' → ' . userName($pdo, $after['assigned_to_user_id']);
    }
    return $details;
}

$pdo = null;
try {
    $pdo = orderBoardDb();
    $statuses = ['Orderan Masuk', 'Revisi', 'Antri Cetak', 'Proses Cetak', 'Selesai Cetak', 'Pending', 'Sudah Dikirim'];
    $types = ['Digital', 'Cetak'];
    $method = $_SERVER['REQUEST_METHOD'];
    $path = '/' . trim((string)($_GET['path'] ?? '/orders'), '/');
    $raw = file_get_contents('php://input');
    $body = $raw === '' ? [] : json_decode($raw, true);
    if (!is_array($body)) respond(['message' => 'Data tidak valid.'], 400);

    if ($method === 'GET' && $path === '/health') {
        $pdo->query('SELECT id FROM order_board_users LIMIT 1');
        $pdo->query('SELECT created_by_user_id FROM wedding_orders LIMIT 1');
        respond(['ok' => true]);
    }
    if ($method === 'POST' && $path === '/auth/login') login($pdo, $body);
    $actor = requireUser($pdo);
    if ($method === 'GET' && $path === '/auth/me') respond(['user' => publicUser($actor)]);
    if ($method === 'POST' && $path === '/auth/logout') {
        $pdo->prepare('DELETE FROM order_board_sessions WHERE token_hash = ?')->execute([hash('sha256', readSessionToken())]);
        respond(['message' => 'Berhasil logout.']);
    }
    if ($method === 'POST' && $path === '/auth/password') changePassword($pdo, $actor, $body);
    if ($actor['must_change_password']) respond(['message' => 'Ganti password sementara terlebih dahulu.'], 403);

    if ($method === 'GET' && $path === '/users') {
        $rows = $pdo->query('SELECT id, username, display_name, is_admin, must_change_password FROM order_board_users ORDER BY display_name, id')->fetchAll();
        respond(['data' => array_map('publicUser', $rows)]);
    }
    if ($method === 'POST' && $path === '/users') {
        if (!$actor['is_admin']) respond(['message' => 'Hanya admin yang dapat membuat akun.'], 403);
        createStaff($pdo, $body);
    }
    if ($method === 'POST' && preg_match('#^/users/(\d+)/reset-password$#', $path, $m)) {
        if (!$actor['is_admin']) respond(['message' => 'Hanya admin yang dapat mereset password.'], 403);
        resetStaffPassword($pdo, $actor, (int)$m[1], $body);
    }

    if ($method === 'GET' && $path === '/orders') {
        $rows = $pdo->query(orderSelect() . ' ORDER BY o.id DESC')->fetchAll();
        respond(['data' => array_map('mapOrder', $rows)]);
    }
    if ($method === 'POST' && $path === '/orders') {
        $values = validateOrder($body, $statuses, $types);
        $assignee = array_key_exists('assignedToUserId', $body) ? resolveAssignee($pdo, $body['assignedToUserId']) : (int)$actor['id'];
        $pdo->beginTransaction();
        $stmt = $pdo->prepare('INSERT INTO wedding_orders (order_no, order_type, variant, quantity, couple_name, status, notes, created_at, updated_at, created_by_user_id, assigned_to_user_id, updated_by_user_id, created_by_at, updated_by_at) VALUES (?, ?, ?, ?, ?, ?, ?, NOW(), NOW(), ?, ?, ?, UTC_TIMESTAMP(), UTC_TIMESTAMP())');
        $stmt->execute(array_merge(array_values($values), [$actor['id'], $assignee, $actor['id']]));
        $id = (int)$pdo->lastInsertId();
        $row = fetchOrder($pdo, $id);
        addActivity($pdo, $row, $actor, 'created', ['Status: ' . $row['status'], 'Penanggung jawab: ' . userName($pdo, $assignee)]);
        $pdo->commit();
        respond(['data' => mapOrder($row)], 201);
    }
    if ($method === 'GET' && preg_match('#^/orders/(\d+)/activity$#', $path, $m)) {
        // Logs are preserved even if the order is deleted; no cascade to order table.
        $stmt = $pdo->prepare('SELECT id, actor_name, action, details, occurred_at FROM order_board_activity WHERE order_id = ? ORDER BY id DESC LIMIT 100');
        $stmt->execute([(int)$m[1]]);
        $activity = array_map(function ($row) {
            return ['id' => (int)$row['id'], 'actor' => $row['actor_name'], 'action' => $row['action'],
                'details' => json_decode($row['details'], true) ?: [], 'at' => utcIso($row['occurred_at'])];
        }, $stmt->fetchAll());
        respond(['data' => $activity]);
    }
    if (preg_match('#^/orders/(\d+)$#', $path, $m)) {
        $id = (int)$m[1];
        if ($method === 'PUT') {
            $values = validateOrder($body, $statuses, $types);
            $hasAssignee = array_key_exists('assignedToUserId', $body);
            $assignee = $hasAssignee ? resolveAssignee($pdo, $body['assignedToUserId']) : null;
            $pdo->beginTransaction();
            $before = lockOrder($pdo, $id);
            $values['assigned_to_user_id'] = $hasAssignee ? $assignee : $before['assigned_to_user_id'];
            $changes = describeChanges($pdo, $before, $values);
            if ($changes) {
                $stmt = $pdo->prepare('UPDATE wedding_orders SET order_no=?, order_type=?, variant=?, quantity=?, couple_name=?, status=?, notes=?, assigned_to_user_id=?, updated_at=NOW(), updated_by_user_id=?, updated_by_at=UTC_TIMESTAMP() WHERE id=?');
                $stmt->execute(array_merge(array_values($values), [$actor['id'], $id]));
                $row = fetchOrder($pdo, $id);
                addActivity($pdo, $row, $actor, 'edited', $changes);
            } else {
                $row = fetchOrder($pdo, $id);
            }
            $pdo->commit();
            respond(['data' => mapOrder($row)]);
        }
        if ($method === 'DELETE') {
            $pdo->beginTransaction();
            $before = lockOrder($pdo, $id);
            addActivity($pdo, $before, $actor, 'deleted', ['Order dihapus']);
            $pdo->prepare('DELETE FROM wedding_orders WHERE id = ?')->execute([$id]);
            $pdo->commit();
            respond(['message' => 'Order dihapus.']);
        }
    }
    if ($method === 'PATCH' && preg_match('#^/orders/(\d+)/status$#', $path, $m)) {
        $id = (int)$m[1];
        $status = (string)($body['status'] ?? '');
        if (!in_array($status, $statuses, true)) respond(['message' => 'Status tidak valid.'], 422);
        $pdo->beginTransaction();
        $before = lockOrder($pdo, $id);
        if ($before['status'] !== $status) {
            $pdo->prepare('UPDATE wedding_orders SET status=?, updated_at=NOW(), updated_by_user_id=?, updated_by_at=UTC_TIMESTAMP() WHERE id=?')->execute([$status, $actor['id'], $id]);
            $row = fetchOrder($pdo, $id);
            addActivity($pdo, $row, $actor, 'status_changed', ['Status: ' . $before['status'] . ' → ' . $status]);
        } else {
            $row = fetchOrder($pdo, $id);
        }
        $pdo->commit();
        respond(['data' => mapOrder($row)]);
    }
    respond(['message' => 'Endpoint tidak ditemukan.'], 404);
} catch (Throwable $e) {
    if ($pdo && $pdo->inTransaction()) $pdo->rollBack();
    if ($e instanceof PDOException && $e->getCode() === '23000') respond(['message' => 'Data berbenturan dengan order atau akun yang sudah ada.'], 422);
    // No database credentials, paths, URLs, or internal exceptions in the client response.
    error_log('Order Board backend error: ' . get_class($e) . ' (' . $e->getCode() . ')');
    respond(['message' => 'Server belum tersedia. Hubungi admin.'], 500);
}
