import React, { useEffect, useState } from 'react';
import { ClipboardList, LogOut, Settings, X } from 'lucide-react';

export function Brand() {
  return <div className="brand"><div className="brand-icon"><ClipboardList size={20} /></div><div><strong>Royal Wedding</strong><span>Order Board</span></div></div>;
}

export function LoginScreen({ onLogin, onSettings, error: initialError, loading }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try { await onLogin(username.trim(), password); }
    catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }
  return <main className="auth-page"><section className="auth-card">
    <Brand />
    {loading ? <p className="auth-subtitle">Memeriksa sesi...</p> : <>
      <h1>Masuk</h1><p className="auth-subtitle">Gunakan akun karyawan untuk membuka Order Board.</p>
      <form className="auth-form" onSubmit={submit}>
        <label><span>Username</span><input autoComplete="username" value={username} onChange={e => setUsername(e.target.value)} required autoFocus /></label>
        <label><span>Password</span><input type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} required /></label>
        {(error || initialError) && <p className="inline-error" role="alert">{error || initialError}</p>}
        <button className="primary-btn" disabled={busy}>{busy ? 'Memproses...' : 'Masuk'}</button>
        {onSettings && <button className="settings-btn auth-settings" type="button" disabled={busy} onClick={onSettings}><Settings size={15} />Pengaturan koneksi</button>}
      </form>
    </>}
  </section></main>;
}

export function PasswordForm({ api, onChanged, forced = false }) {
  const [currentPassword, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event) {
    event.preventDefault();
    if (password !== confirmPassword) { setError('Konfirmasi password tidak sama.'); return; }
    setBusy(true); setError('');
    try {
      const result = await api('/auth/password', { method: 'POST', body: JSON.stringify({ currentPassword, password }) });
      onChanged(result);
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }
  return <form onSubmit={submit} className={forced ? 'auth-form' : 'settings-form'}>
    <label><span>Password saat ini</span><input type="password" autoComplete="current-password" value={currentPassword} onChange={e => setCurrent(e.target.value)} required /></label>
    <label><span>Password baru</span><input type="password" autoComplete="new-password" value={password} minLength={8} maxLength={72} onChange={e => setPassword(e.target.value)} required /></label>
    <label><span>Ulangi password baru</span><input type="password" autoComplete="new-password" value={confirmPassword} onChange={e => setConfirm(e.target.value)} required /></label>
    {error && <p className="inline-error" role="alert">{error}</p>}
    <button className="primary-btn" disabled={busy}>{busy ? 'Menyimpan...' : 'Ubah Password'}</button>
  </form>;
}

export function ForcedPassword({ api, onChanged, onLogout }) {
  return <main className="auth-page"><section className="auth-card"><Brand /><h1>Ubah password</h1>
    <p className="auth-subtitle">Buat password pribadi untuk menggantikan password sementara dari admin.</p>
    <PasswordForm api={api} onChanged={onChanged} forced />
    <button className="settings-btn auth-settings" onClick={onLogout}><LogOut size={15} />Keluar</button>
  </section></main>;
}

export function Dialog({ title, children, onClose }) {
  return <div className="modal-backdrop" onMouseDown={onClose}><section className="modal settings-modal" role="dialog" aria-modal="true" aria-label={title} onMouseDown={e => e.stopPropagation()}>
    <div className="modal-head"><h2>{title}</h2><button className="icon-btn" aria-label="Tutup" onClick={onClose}><X size={18} /></button></div>{children}
  </section></div>;
}

export function AccountManager({ api, onClose, onUsersChanged }) {
  const [users, setUsers] = useState([]);
  const [form, setForm] = useState({ username: '', name: '', password: '' });
  const [resetId, setResetId] = useState(null);
  const [resetPassword, setResetPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  async function load() {
    const result = await api('/users');
    setUsers(result.data || []);
    onUsersChanged(result.data || []);
  }
  useEffect(() => { load().catch(err => setError(err.message)); }, [api]);
  async function create(event) {
    event.preventDefault(); setBusy(true); setError(''); setMessage('');
    try {
      await api('/users', { method: 'POST', body: JSON.stringify(form) });
      setForm({ username: '', name: '', password: '' });
      setMessage('Akun karyawan berhasil dibuat.');
      await load();
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }
  async function reset(event) {
    event.preventDefault(); setBusy(true); setError(''); setMessage('');
    try {
      await api('/users/' + resetId + '/reset-password', { method: 'POST', body: JSON.stringify({ password: resetPassword }) });
      setResetId(null); setResetPassword(''); setMessage('Password sementara berhasil disimpan.');
      await load();
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }
  return <Dialog title="Akun Karyawan" onClose={onClose}>
    <div className="account-list">
      {users.map(user => <div className="account-row" key={user.id}><div><strong>{user.name}</strong><small>{user.username}{user.isAdmin ? ' · Admin' : ''}</small></div>
        {!user.isAdmin && <button className="secondary-btn compact-btn" disabled={busy} onClick={() => { setResetId(user.id); setResetPassword(''); setError(''); setMessage(''); }}>Reset password</button>}
      </div>)}
      {resetId !== null && <form className="auth-form reset-form" onSubmit={reset}>
        <label><span>Password sementara untuk {users.find(user => user.id === resetId)?.name}</span><input type="password" autoComplete="new-password" value={resetPassword} onChange={e => setResetPassword(e.target.value)} minLength={8} maxLength={72} required /></label>
        <div className="settings-actions"><button type="button" className="secondary-btn" onClick={() => { setResetId(null); setResetPassword(''); }}>Batal</button><button className="primary-btn" disabled={busy}>Reset</button></div>
      </form>}
      {message && <p className="success-message" role="status">{message}</p>}
      {error && <p className="inline-error" role="alert">{error}</p>}
    </div>
    <form className="settings-form add-account-form" onSubmit={create}>
      <h3>Tambah karyawan</h3>
      <label><span>Nama</span><input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} maxLength={100} required /></label>
      <label><span>Username</span><input autoComplete="off" value={form.username} onChange={e => setForm({ ...form, username: e.target.value })} pattern="[a-zA-Z0-9._\\-]{3,64}" required /></label>
      <label><span>Password sementara</span><input type="password" autoComplete="new-password" value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} minLength={8} maxLength={72} required /></label>
      <p>Karyawan wajib mengganti password sementara saat login pertama.</p>
      <button className="primary-btn" disabled={busy}>Buat Akun</button>
    </form>
  </Dialog>;
}

export function formatWib(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(date) + ' WIB';
}

export function OrderActivity({ order, api }) {
  const [open, setOpen] = useState(false);
  const [activity, setActivity] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true); setError('');
    api('/orders/' + order.id + '/activity').then(result => { if (active) setActivity(result.data || []); })
      .catch(err => { if (active) setError(err.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [open, order.id, order.updatedByAt, api]);
  const labels = { created: 'Membuat order', edited: 'Mengedit order', status_changed: 'Mengubah status', deleted: 'Menghapus order' };
  return <section className="order-activity full">
    <div className="order-meta">
      <div><small>Dibuat oleh</small><strong>{order.createdBy || 'Tidak diketahui'}</strong><span>{order.createdByAt ? formatWib(order.createdByAt) : order.createdAt ? order.createdAt + ' (waktu server lama)' : 'Waktu belum tercatat'}</span></div>
      <div><small>Terakhir diperbarui</small><strong>{order.updatedBy || 'Tidak diketahui'}</strong><span>{order.updatedByAt ? formatWib(order.updatedByAt) : order.updatedAt ? order.updatedAt + ' (waktu server lama)' : 'Belum ada update tercatat'}</span></div>
    </div>
    <button type="button" className="history-toggle" onClick={() => setOpen(!open)} aria-expanded={open}>{open ? '− Sembunyikan' : '+ Lihat'} riwayat perubahan</button>
    {open && <div className="history-list">
      {loading ? <p>Memuat riwayat...</p> : error ? <p className="inline-error">{error}</p> : activity.length === 0 ? <p>Belum ada riwayat yang tercatat.</p> : activity.map(item => <article key={item.id}><div><strong>{item.actor}</strong><span>{formatWib(item.at)}</span></div><p>{labels[item.action] || 'Memperbarui order'}</p>{item.details.map((detail, index) => <small key={index}>{detail}</small>)}</article>)}
    </div>}
  </section>;
}
