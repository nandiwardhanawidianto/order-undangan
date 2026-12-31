import assert from 'node:assert/strict';
const base = process.env.ORDER_TEST_URL || 'http://127.0.0.1:8123/backend/api.php';
async function call(path, method = 'GET', payload, token, expected = 200) {
  const url = new URL(base);
  url.searchParams.set('path', path);
  const response = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { 'X-Order-Session': token } : {}) },
    ...(payload !== undefined ? { body: JSON.stringify(payload) } : {}),
  });
  const text = await response.text();
  assert.equal(response.status, expected, method + ' ' + path + ': ' + text);
  return JSON.parse(text);
}
const health = await call('/health');
assert.equal(health.ok, true);
await call('/orders', 'GET', undefined, undefined, 401);
await call('/orders', 'POST', {}, undefined, 401);
await call('/auth/login', 'POST', { username: 'admin', password: 'incorrect-password' }, undefined, 401);
const admin = await call('/auth/login', 'POST', { username: 'admin', password: 'admin-test-password' });
assert.equal(admin.user.isAdmin, true);
assert.ok(!('password_hash' in admin.user));
await call('/users', 'POST', { username: 'staff', name: 'Staff Test', password: 'staff-temp-password' }, admin.token, 201);
const temporary = await call('/auth/login', 'POST', { username: 'staff', password: 'staff-temp-password' });
assert.equal(temporary.user.mustChangePassword, true);
await call('/orders', 'GET', undefined, temporary.token, 403);
const staff = await call('/auth/password', 'POST', { currentPassword: 'staff-temp-password', password: 'staff-new-password' }, temporary.token);
assert.equal(staff.user.mustChangePassword, false);
await call('/auth/me', 'GET', undefined, temporary.token, 401);
await call('/users', 'POST', { username: 'blocked', name: 'Blocked', password: 'blocked-password' }, staff.token, 403);
const legacy = (await call('/orders', 'GET', undefined, staff.token)).data.find(order => order.orderNo === '260902LEGACY');
assert.equal(legacy.assignedToUserId, null);
assert.equal(legacy.createdBy, null);
assert.equal(legacy.createdAt, '2026-09-02 10:00:00');
const order = (await call('/orders', 'POST', { orderNo: '261231TEST', type: 'Cetak', qty: 100, couple: 'Pasangan Test', status: 'Orderan Masuk', createdBy: 'fake', updatedBy: 'fake' }, staff.token, 201)).data;
assert.equal(order.createdBy, 'Staff Test');
assert.equal(order.assignedToUserId, staff.user.id);
assert.equal(order.updatedBy, 'Staff Test');
assert.match(order.createdByAt, /Z$/);
const changed = (await call('/orders/' + order.id, 'PUT', { ...order, qty: 200, assignedToUserId: admin.user.id, updatedBy: 'fake' }, admin.token)).data;
assert.equal(changed.qty, 200);
assert.equal(changed.createdBy, 'Staff Test');
assert.equal(changed.updatedBy, admin.user.name);
assert.equal(changed.assignedToUserId, admin.user.id);
const moved = (await call('/orders/' + order.id + '/status', 'PATCH', { status: 'Revisi' }, staff.token)).data;
assert.equal(moved.status, 'Revisi');
assert.equal(moved.updatedBy, 'Staff Test');
assert.equal(moved.assignedToUserId, admin.user.id);
await call('/orders/' + order.id + '/status', 'PATCH', { status: 'Revisi' }, staff.token);
const history = (await call('/orders/' + order.id + '/activity', 'GET', undefined, staff.token)).data;
assert.deepEqual(history.map(item => item.action), ['status_changed', 'edited', 'created']);
assert.equal(history[1].actor, admin.user.name);
assert.ok(history[1].details.some(detail => detail.includes('Penanggung jawab:')));
await call('/orders/' + order.id, 'DELETE', undefined, staff.token);
const deleted = (await call('/orders/' + order.id + '/activity', 'GET', undefined, admin.token)).data;
assert.equal(deleted[0].action, 'deleted');
assert.equal(deleted[0].actor, 'Staff Test');
await call('/users/' + staff.user.id + '/reset-password', 'POST', { password: 'new-temp-password' }, admin.token);
await call('/auth/me', 'GET', undefined, staff.token, 401);
const reset = await call('/auth/login', 'POST', { username: 'staff', password: 'new-temp-password' });
assert.equal(reset.user.mustChangePassword, true);
await call('/auth/logout', 'POST', undefined, admin.token);
await call('/auth/me', 'GET', undefined, admin.token, 401);
console.log('Order account flow passed: authorization, legacy rows, actors, time, ownership, history, reset, logout.');
