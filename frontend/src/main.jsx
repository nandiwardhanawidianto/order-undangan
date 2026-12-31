import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Plus,
  Search,
  Trash2,
  Pencil,
  X,
  ClipboardList,
  RefreshCw,
  AlertCircle,
  List,
  Settings,
  ArrowDownAZ,
  ArrowUpAZ,
  ExternalLink,
  Wifi,
  WifiOff,
  UserRound,
  LogOut,
  KeyRound,
  Users,
} from 'lucide-react';

import './styles.css';
import { LoginScreen, ForcedPassword, PasswordForm, Dialog, AccountManager, OrderActivity, formatWib } from './auth.jsx';

const STATUS = [
  'Orderan Masuk',
  'Revisi',
  'Antri Cetak',
  'Proses Cetak',
  'Selesai Cetak',
  'Pending',
  'Sudah Dikirim',
];

const ALL_TAB = 'Semua List';
const TYPE = ['Digital', 'Cetak'];
const API_STORAGE_KEY = 'rwi-order-board-api-url';
const DEFAULT_REMOTE_API = 'https://order.royalweddinginvitiation.com/backend/api.php';

const MONTHS = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];

function isDesktopRuntime() {
  return window.location.protocol === 'tauri:' || window.location.hostname === 'tauri.localhost';
}

function getDefaultApiUrl() {
  const saved = window.localStorage.getItem(API_STORAGE_KEY);
  if (saved) return saved;
  if (isDesktopRuntime()) return DEFAULT_REMOTE_API;
  return import.meta.env.VITE_API_URL || './backend/api.php';
}

function normalizeApiUrl(value) {
  return value.trim().replace(/\/$/, '');
}

function parseOrderDate(orderNo) {
  const match = String(orderNo || '').match(/(?:^|\D)(\d{2})(\d{2})(\d{2})/);
  if (!match) return null;

  const year = 2000 + Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;

  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null;

  return { date, label: `${String(day).padStart(2, '0')} ${MONTHS[month - 1]}` };
}

function splitOrderNumbers(value) {
  const text = String(value || '').trim();
  if (!text) return [];
  const parts = text.split(/[\n,;]+/).map((item) => item.trim()).filter(Boolean);
  return parts.length ? parts : [text];
}

function getOrderDateInfo(orderNo) {
  const parsed = splitOrderNumbers(orderNo).map(parseOrderDate).filter(Boolean);
  if (!parsed.length) return null;
  return { primary: parsed[0], labels: [...new Set(parsed.map((item) => item.label))] };
}

function getOrderTimestamp(order) {
  const info = getOrderDateInfo(order.orderNo);
  if (info?.primary?.date) return info.primary.date.getTime();
  const created = new Date(order.createdAt || 0).getTime();
  return Number.isNaN(created) ? 0 : created;
}

function variantClass(value) {
  const variant = String(value || '').toLowerCase();
  if (variant.includes('merah') || variant.includes('red')) return 'variant-red';
  if (variant.includes('biru') || variant.includes('blue')) return 'variant-blue';
  if (variant.includes('hijau') || variant.includes('green') || variant.includes('sage')) return 'variant-green';
  if (variant.includes('coklat') || variant.includes('brown')) return 'variant-brown';
  if (variant.includes('pink')) return 'variant-pink';
  if (variant.includes('hitam') || variant.includes('black')) return 'variant-black';
  return 'variant-neutral';
}

function validateApiUrl(baseUrl) {
  const url = new URL(normalizeApiUrl(baseUrl), window.location.href);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if ((!local && url.protocol !== 'https:') || !['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.hash) {
    throw new Error('Gunakan koneksi HTTPS yang valid.');
  }
  return url;
}

async function requestApi(baseUrl, path = '', options = {}, token = '') {
  const url = validateApiUrl(baseUrl);
  url.searchParams.set('path', path);
  let response;
  try {
    response = await fetch(url.toString(), {
      ...options,
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', ...(options.headers || {}), ...(token ? { 'X-Order-Session': token } : {}) },
    });
  } catch {
    throw new Error('Koneksi ke server gagal. Coba lagi.');
  }
  let body = null;
  try { body = await response.json(); } catch {}
  if (!response.ok || !body) {
    const error = new Error(response.status >= 500 || !body ? 'Server belum tersedia. Hubungi admin.' : body.message || 'Permintaan gagal.');
    error.status = response.status;
    throw error;
  }
  return body;
}

function sessionKey(url) { return 'rwi-order-session:' + normalizeApiUrl(url); }
function loadToken(url) {
  try { return window.sessionStorage.getItem(sessionKey(url)); } catch { return null; }
}
function storeToken(url, token) {
  try {
    if (token) window.sessionStorage.setItem(sessionKey(url), token);
    else window.sessionStorage.removeItem(sessionKey(url));
  } catch {}
}

function ConnectionDialog({ apiUrl, onClose, onSave }) {
  const [draft, setDraft] = useState(apiUrl);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [ok, setOk] = useState(false);
  async function test() {
    setBusy(true); setFeedback(''); setOk(false);
    try { await requestApi(draft, '/health'); setOk(true); setFeedback('Koneksi berhasil.'); }
    catch (err) { setFeedback(err.message); }
    finally { setBusy(false); }
  }
  function submit(event) {
    event.preventDefault();
    try { validateApiUrl(draft); onSave(normalizeApiUrl(draft)); }
    catch (err) { setOk(false); setFeedback(err.message); }
  }
  return <Dialog title="Pengaturan Koneksi" onClose={onClose}><form className="settings-form" onSubmit={submit}>
    <label><span>URL backend</span><input value={draft} onChange={e => { setDraft(e.target.value); setFeedback(''); }} required /></label>
    <p>Jika alamat server berubah, kamu harus login ulang.</p>
    {feedback && <p className={ok ? 'success-message' : 'inline-error'} role="status">{feedback}</p>}
    <div className="settings-actions"><button type="button" className="secondary-btn" disabled={busy} onClick={test}>{busy ? 'Menguji...' : 'Tes Koneksi'}</button><button className="primary-btn">Simpan</button></div>
  </form></Dialog>;
}

function App() {
  const [apiUrl, setApiUrl] = useState(getDefaultApiUrl);
  const [session, setSession] = useState(null);
  const [checking, setChecking] = useState(true);
  const [authError, setAuthError] = useState('');
  const [settingsOpen, setSettingsOpen] = useState(false);
  useEffect(() => {
    let active = true;
    const token = loadToken(apiUrl);
    setChecking(true);
    setSession(null);
    if (!token) { setChecking(false); return; }
    requestApi(apiUrl, '/auth/me', {}, token).then(result => {
      if (active) setSession({ token, user: result.user });
    }).catch(err => {
      if (!active) return;
      if (err.status === 401) storeToken(apiUrl, null);
      setAuthError(err.message);
    }).finally(() => { if (active) setChecking(false); });
    return () => { active = false; };
  }, [apiUrl]);

  const acceptSession = useCallback(result => {
    storeToken(apiUrl, result.token);
    setSession({ token: result.token, user: result.user });
    setAuthError('');
  }, [apiUrl]);

  const api = useCallback(async (path, options = {}) => {
    const token = session?.token;
    try { return await requestApi(apiUrl, path, options, token); }
    catch (err) {
      if (err.status === 401 && token) {
        if (loadToken(apiUrl) === token) storeToken(apiUrl, null);
        setSession(current => current?.token === token ? null : current);
        setAuthError('Sesi berakhir. Silakan login kembali.');
      }
      throw err;
    }
  }, [apiUrl, session?.token]);

  async function login(username, password) {
    const result = await requestApi(apiUrl, '/auth/login', { method: 'POST', body: JSON.stringify({ username, password }) });
    acceptSession(result);
  }

  async function logout() {
    let message = '';
    if (session?.token) {
      try { await requestApi(apiUrl, '/auth/logout', { method: 'POST' }, session.token); }
      catch (err) { if (err.status !== 401) message = 'Keluar dari perangkat ini. Sesi server akan kedaluwarsa otomatis.'; }
    }
    storeToken(apiUrl, null);
    setSession(null);
    setAuthError(message);
  }

  async function changeServer(url) {
    if (url !== apiUrl) {
      await logout();
      window.localStorage.setItem(API_STORAGE_KEY, url);
      setApiUrl(url);
      setAuthError('');
    }
    setSettingsOpen(false);
  }

  const showSettings = isDesktopRuntime() ? () => setSettingsOpen(true) : null;
  return <>
    {checking || !session ? <LoginScreen loading={checking} error={authError} onLogin={login} onSettings={showSettings} />
      : session.user.mustChangePassword ? <ForcedPassword api={api} onChanged={acceptSession} onLogout={logout} />
      : <Board key={session.user.id} api={api} user={session.user} onLogout={logout} onPasswordChanged={acceptSession} onSettings={showSettings} />}
    {settingsOpen && <ConnectionDialog apiUrl={apiUrl} onClose={() => setSettingsOpen(false)} onSave={changeServer} />}
  </>;
}

const emptyForm = {
  orderNo: '', type: 'Digital', variant: '', qty: 1, couple: '', status: 'Orderan Masuk', notes: '', assignedToUserId: null,
};

function Board({ api, user, onLogout, onPasswordChanged, onSettings }) {
  const [orders, setOrders] = useState([]);
  const [activeTab, setActiveTab] = useState('Orderan Masuk');
  const [search, setSearch] = useState('');
  const [sortDirection, setSortDirection] = useState('desc');
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [users, setUsers] = useState([]);
  const [ownerFilter, setOwnerFilter] = useState('all');
  const [accountMenu, setAccountMenu] = useState(false);
  const [accountManagerOpen, setAccountManagerOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [changingOrder, setChangingOrder] = useState(null);
  const requestVersion = useRef(0);
  const mutationPending = useRef(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [connectionOk, setConnectionOk] = useState(false);
  const [lastSync, setLastSync] = useState(null);

  async function loadOrders(silent = false) {
    if (mutationPending.current) return;
    const version = ++requestVersion.current;
    if (!silent) setLoading(true);
    if (!silent) setError('');
    try {
      const [result, staff] = await Promise.all([api('/orders'), api('/users')]);
      if (version !== requestVersion.current) return;
      setUsers(staff.data || []);
      setOrders((result?.data || []).map((order) => ({ ...order, type: order.type === 'Digital + Cetak' ? 'Cetak' : order.type })));
      setConnectionOk(true);
      setLastSync(new Date());
    } catch (err) {
      if (version !== requestVersion.current) return;
      setConnectionOk(false);
      setError(err.message);
    } finally {
      if (version === requestVersion.current) setLoading(false);
    }
  }

  useEffect(() => {
    loadOrders();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') loadOrders(true);
    }, 30000);
    return () => { ++requestVersion.current; window.clearInterval(timer); };
  }, [api]);

  const counts = useMemo(() => {
    const statusCounts = STATUS.reduce((acc, status) => {
      acc[status] = orders.filter((order) => order.status === status).length;
      return acc;
    }, {});
    statusCounts[ALL_TAB] = orders.length;
    return statusCounts;
  }, [orders]);

  const visibleOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders
      .filter((order) => q || activeTab === ALL_TAB || order.status === activeTab)
      .filter((order) => ownerFilter === 'all' || (ownerFilter === 'unassigned' ? !order.assignedToUserId : String(order.assignedToUserId) === ownerFilter))
      .filter((order) => !q || [order.orderNo, order.type, order.variant, order.couple, order.status, order.notes, order.assignedTo, order.updatedBy].join(' ').toLowerCase().includes(q))
      .sort((a, b) => {
        const delta = getOrderTimestamp(b) - getOrderTimestamp(a);
        return sortDirection === 'desc' ? delta : -delta;
      });
  }, [orders, activeTab, search, sortDirection, ownerFilter]);

  const pageTitle = search.trim() ? 'Hasil Pencarian' : activeTab;

  function openAdd() {
    setError('');
    setEditingId(null);
    setForm({ ...emptyForm, assignedToUserId: user.id, status: activeTab === ALL_TAB ? 'Orderan Masuk' : activeTab });
    setModalOpen(true);
  }

  function openEdit(order) {
    setError('');
    setEditingId(order.id);
    setForm({
      orderNo: order.orderNo,
      type: order.type === 'Digital + Cetak' ? 'Cetak' : order.type,
      variant: order.variant || '', qty: order.qty, couple: order.couple,
      status: order.status, notes: order.notes || '', assignedToUserId: order.assignedToUserId,
    });
    setModalOpen(true);
  }

  function openOrderInStatus(order) {
    setActiveTab(order.status);
    setSearch('');
  }

  async function saveOrder(event) {
    event.preventDefault();
    if (!form.orderNo.trim() || !form.couple.trim()) return;
    if (mutationPending.current) return;
    mutationPending.current = true; ++requestVersion.current; setLoading(false);
    setSaving(true);
    setError('');
    try {
      const payload = { ...form, type: TYPE.includes(form.type) ? form.type : 'Digital', qty: Number(form.qty) || 1 };
      const result = editingId
        ? await api(`/orders/${editingId}`, { method: 'PUT', body: JSON.stringify(payload) })
        : await api('/orders', { method: 'POST', body: JSON.stringify(payload) });
      setOrders((previous) => editingId
        ? previous.map((order) => order.id === editingId ? result.data : order)
        : [result.data, ...previous]);
      setModalOpen(false);
      setForm(emptyForm);
      setEditingId(null);
      setConnectionOk(true);
      setLastSync(new Date());
    } catch (err) {
      setConnectionOk(false);
      setError(err.message);
    } finally { mutationPending.current = false; setSaving(false); }
  }

  async function changeStatus(id, status) {
    if (mutationPending.current) return;
    mutationPending.current = true; ++requestVersion.current; setLoading(false);
    setChangingOrder(id); setError('');
    try {
      const result = await api(`/orders/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) });
      setOrders(previous => previous.map(order => order.id === id ? result.data : order));
      setConnectionOk(true); setLastSync(new Date());
    } catch (err) { setConnectionOk(false); setError(err.message); }
    finally { mutationPending.current = false; setChangingOrder(null); }
  }

  async function removeOrder(id) {
    if (mutationPending.current || !window.confirm('Hapus order ini?')) return;
    mutationPending.current = true; ++requestVersion.current; setLoading(false);
    setChangingOrder(id); setError('');
    try {
      await api(`/orders/${id}`, { method: 'DELETE' });
      setOrders(previous => previous.filter(order => order.id !== id));
      setConnectionOk(true); setLastSync(new Date());
    } catch (err) { setConnectionOk(false); setError(err.message); }
    finally { mutationPending.current = false; setChangingOrder(null); }
  }

  const editingOrder = orders.find(order => order.id === editingId);
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand"><div className="brand-icon"><ClipboardList size={20} /></div><div><strong>Royal Wedding</strong><span>Order Board</span></div></div>
        <nav className="tabs">
          <button onClick={() => setActiveTab(ALL_TAB)} className={activeTab === ALL_TAB && !search.trim() ? 'active' : ''}>
            <span className="tab-label"><List size={15} />{ALL_TAB}</span><b>{counts[ALL_TAB] || 0}</b>
          </button>
          {STATUS.map((status) => (
            <button key={status} onClick={() => setActiveTab(status)} className={activeTab === status && !search.trim() ? 'active' : ''}>
              <span>{status}</span><b>{counts[status] || 0}</b>
            </button>
          ))}
        </nav>
        <div className="sidebar-footer">
          <div className={connectionOk ? 'connection ok' : 'connection'}>{connectionOk ? <Wifi size={14} /> : <WifiOff size={14} />}<span>{connectionOk ? 'Database terhubung' : 'Tidak terhubung'}</span></div>
          {onSettings && <button className="settings-btn" onClick={onSettings}><Settings size={15} />Pengaturan koneksi</button>}
        </div>
      </aside>

      <main className="main">
        <header className="topbar"><div><p className="eyebrow">WORKSPACE</p><h1>{pageTitle}</h1>{search.trim() && <p className="search-context">Pencarian global dari seluruh status</p>}</div><div className="header-actions"><button className="primary-btn" onClick={openAdd} disabled={saving || changingOrder !== null}><Plus size={18} />Tambah Order</button>
          <div className="account-menu"><button className="account-trigger" onClick={() => setAccountMenu(value => !value)} aria-expanded={accountMenu}><UserRound size={16} /><span>{user.name}</span></button>
          {accountMenu && <div className="account-dropdown"><button onClick={() => { setAccountMenu(false); setPasswordOpen(true); }}><KeyRound size={15} />Ubah password</button>{user.isAdmin && <button onClick={() => { setAccountMenu(false); setAccountManagerOpen(true); }}><Users size={15} />Akun karyawan</button>}<button onClick={() => { setAccountMenu(false); onLogout(); }}><LogOut size={15} />Keluar</button></div>}</div></div></header>
        {error && <div className="error-banner"><AlertCircle size={17} /><span>{error}</span></div>}
        <section className="toolbar">
          <div className="search-box"><Search size={17} /><input placeholder="Cari global: no pesanan, mempelai, varian, status..." value={search} onChange={(e) => setSearch(e.target.value)} />{search && <button className="clear-search" onClick={() => setSearch('')}><X size={14} /></button>}</div>
          <div className="toolbar-actions">
            <select className="owner-filter" aria-label="Filter penanggung jawab" value={ownerFilter} onChange={e => setOwnerFilter(e.target.value)}><option value="all">Semua karyawan</option><option value="unassigned">Belum ditugaskan</option>{users.map(staff => <option key={staff.id} value={String(staff.id)}>{staff.name}{staff.id === user.id ? ' (saya)' : ''}</option>)}</select>
            <button className="sort-btn" onClick={() => setSortDirection((current) => current === 'desc' ? 'asc' : 'desc')}>{sortDirection === 'desc' ? <ArrowDownAZ size={16} /> : <ArrowUpAZ size={16} />}{sortDirection === 'desc' ? 'Terbaru' : 'Terlama'}</button>
            <button className="refresh-btn" onClick={() => loadOrders(false)} title="Refresh data"><RefreshCw size={16} /></button>
            <div className="total"><strong>{visibleOrders.length}</strong> order{lastSync && <span>Sync {lastSync.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}</span>}</div>
          </div>
        </section>

        <section className="table-card"><div className="table-wrap"><table><thead><tr><th>No Pesanan</th><th>Jenis</th><th>Varian + Jumlah</th><th>Nama Mempelai</th><th>Status</th><th>Catatan</th><th>Penanggung jawab</th><th></th></tr></thead><tbody>
          {loading ? <tr><td colSpan="8"><div className="empty-state">Mengambil data order...</div></td></tr> : visibleOrders.length === 0 ? <tr><td colSpan="8"><div className="empty-state">{search.trim() ? 'Tidak ada order yang cocok dengan pencarian.' : 'Belum ada order di bagian ini.'}</div></td></tr> : visibleOrders.map((order) => {
            const dateInfo = getOrderDateInfo(order.orderNo);
            const numbers = splitOrderNumbers(order.orderNo);
            return <tr key={order.id}>
              <td><div className="order-number-cell">{numbers.map((number, index) => <span className="mono" key={`${number}-${index}`}>{number}</span>)}{dateInfo && <span className="order-date">{dateInfo.labels.join(' • ')}</span>}</div></td>
              <td><span className="pill">{order.type}</span></td>
              <td><div className="stacked"><strong className="variant-label"><i className={`variant-dot ${variantClass(order.variant)}`} />{order.variant || '-'}</strong><span>{order.qty} pcs</span></div></td>
              <td><strong>{order.couple}</strong></td>
              <td><select className="status-select" disabled={changingOrder !== null || saving} value={order.status} onChange={(e) => changeStatus(order.id, e.target.value)}>{STATUS.map((status) => <option key={status} value={status}>{status}</option>)}</select></td>
              <td className="notes-cell">{order.notes || '-'}</td>
              <td><div className="owner-cell"><strong>{order.assignedTo || 'Belum ditugaskan'}</strong>{order.updatedBy && <><small>Update: {order.updatedBy}</small><small>{formatWib(order.updatedByAt)}</small></>}</div></td>
              <td><div className="actions">{search.trim() && <button title={`Buka di ${order.status}`} onClick={() => openOrderInStatus(order)}><ExternalLink size={15} /></button>}<button title="Edit" disabled={changingOrder !== null || saving} onClick={() => openEdit(order)}><Pencil size={16} /></button><button title="Hapus" disabled={changingOrder !== null || saving} onClick={() => removeOrder(order.id)}><Trash2 size={16} /></button></div></td>
            </tr>;
          })}
        </tbody></table></div></section>
      </main>

      {modalOpen && <div className="modal-backdrop" onMouseDown={() => !saving && setModalOpen(false)}><div className="modal" onMouseDown={(e) => e.stopPropagation()}><div className="modal-head"><div><p className="eyebrow">ORDER</p><h2>{editingId ? 'Edit Order' : 'Tambah Order'}</h2></div><button className="icon-btn" disabled={saving} onClick={() => setModalOpen(false)}><X size={18} /></button></div><form onSubmit={saveOrder} className="form-grid">
        <label className="full"><span>No Pesanan</span><textarea rows="2" value={form.orderNo} onChange={(e) => setForm({ ...form, orderNo: e.target.value })} placeholder={'Contoh: 2609026M0UKNFM\nJika ada 2 nomor, pisahkan dengan Enter atau koma'} required /><small>Tanggal masuk dibaca otomatis dari 6 angka awal: YYMMDD.</small></label>
        <label><span>Jenis Order</span><select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>{TYPE.map((type) => <option key={type} value={type}>{type}</option>)}</select></label>
        <label><span>Varian</span><input value={form.variant} onChange={(e) => setForm({ ...form, variant: e.target.value })} placeholder="Contoh: Merah / Biru / Sage" /></label>
        <label><span>Jumlah</span><input type="number" min="1" value={form.qty} onChange={(e) => setForm({ ...form, qty: e.target.value })} /></label>
        <label><span>Status</span><select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>{STATUS.map((status) => <option key={status} value={status}>{status}</option>)}</select></label>
        <label className="full"><span>Nama Mempelai</span><input value={form.couple} onChange={(e) => setForm({ ...form, couple: e.target.value })} placeholder="Contoh: Bayu & Winda" required /></label>
        <label className="full"><span>Penanggung jawab</span><select value={form.assignedToUserId ?? ''} onChange={e => setForm({ ...form, assignedToUserId: e.target.value ? Number(e.target.value) : null })}><option value="">Belum ditugaskan</option>{users.map(staff => <option key={staff.id} value={staff.id}>{staff.name}{staff.id === user.id ? ' (saya)' : ''}</option>)}</select></label>
        <label className="full"><span>Catatan</span><textarea rows="4" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Catatan produksi / revisi / detail lainnya" /></label>
        {editingOrder && <OrderActivity key={editingOrder.id} order={editingOrder} api={api} />}
        {error && <p className="inline-error full" role="alert">{error}</p>}
        <div className="form-actions full"><button type="button" className="secondary-btn" disabled={saving} onClick={() => setModalOpen(false)}>Batal</button><button type="submit" className="primary-btn" disabled={saving}>{saving ? 'Menyimpan...' : 'Simpan Order'}</button></div>
      </form></div></div>}

      {accountManagerOpen && user.isAdmin && <AccountManager api={api} onClose={() => setAccountManagerOpen(false)} onUsersChanged={setUsers} />}
      {passwordOpen && <Dialog title="Ubah Password" onClose={() => setPasswordOpen(false)}><PasswordForm api={api} onChanged={result => { onPasswordChanged(result); setPasswordOpen(false); }} /></Dialog>}
    </div>
  );
}

createRoot(document.getElementById('root')).render(<React.StrictMode><App /></React.StrictMode>);

