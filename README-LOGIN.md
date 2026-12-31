# Login dan riwayat Order Board

Versi ini untuk web dan Windows dari branch `desktop-windows`.
Semua karyawan tetap boleh melihat, mengedit, memindah status, menetapkan penanggung jawab, dan menghapus semua order. Admin hanya memiliki hak ekstra untuk membuat akun dan mereset password karyawan.

## Urutan update (jangan langsung upload backend baru)

1. Backup database order yang sedang digunakan, serta folder aplikasi lama. Jangan mengimpor database kosong, menghapus tabel order, atau mengganti `backend/config.php`.
2. Di phpMyAdmin, pilih **database order yang sama**. Periksa tabel `wedding_orders` sudah menggunakan engine InnoDB (diperlukan untuk transaksi atomik antara order dan log). Jika belum, backup dan konsultasikan perubahan engine sebelum melanjutkan.
3. Import `database/001_order_accounts.sql` **satu kali**. SQL menambahkan tabel akun, sesi, login limit, log, serta lima kolom nullable di tabel order. Tidak ada DELETE, DROP, atau perubahan nilai order lama. Jika import terhenti, periksa kolom yang sudah ada sebelum mengulangi ALTER; jangan jalankan reset database.
4. Upload `backend/db.php`, `backend/auth.php`, dan `backend/create-admin.php` ke folder backend yang sama. Buat akun admin pertama lewat terminal hosting/SSH, dari document root:

   ```sh
   php backend/create-admin.php nandi "Nandi"
   ```

   Masukkan password kuat saat diminta (minimal 8 karakter, maksimal 72 byte). Script hanya berjalan lewat CLI, bukan browser. Tidak ada username/password default dalam kode. Buat admin sebelum mengganti API aktif. Jika hosting tidak menyediakan terminal, buat hash menggunakan PHP CLI di komputer sendiri, lalu masukkan akun admin melalui phpMyAdmin; jangan pernah memasukkan password mentah ke database.

5. Build frontend di komputer:

   ```sh
   cd frontend
   npm ci
   npm run build
   ```

6. Dalam satu jadwal pemeliharaan, upload `backend/api.php` baru dan ISI `frontend/dist` ke document root order. Pertahankan config database yang sudah ada. Website harus memakai HTTPS. API lama yang tidak memakai login tidak boleh dibiarkan online di lokasi alternatif.
7. Build ulang EXE Windows (GitHub Actions **Build Windows Desktop**, pilih branch hasil update pada Run workflow). Aplikasi web dan PC wajib diperbarui bersamaan: klien versi lama tidak bisa mengakses API baru tanpa token.
8. Login admin, klik nama akun > **Akun karyawan**, buat username dan password sementara untuk tiap karyawan. Karyawan login dan wajib membuat password pribadinya. Admin dapat mereset password sementara jika lupa. Tidak ada registrasi publik.

## Cara pakai

- Saat tambah pesanan, penanggung jawab otomatis akun yang sedang login; bisa dipilih orang lain.
- Pilih filter karyawan di toolbar. Kolom penanggung jawab menampilkan pemilik dan nama pengupdate terakhir.
- Klik Edit untuk melihat pembuat, tanggal/jam WIB, update terakhir, serta riwayat perubahan (100 terbaru di UI). Log tersimpan di database, termasuk penghapusan; log pesanan terhapus tidak terlihat di daftar order.
- Order lama tidak diberi nama pembuat atau pengupdate palsu. Tanggal lama tetap utuh dalam database; pilih penanggung jawab jika diperlukan.
- Sesi login berlaku 12 jam; tetap ada saat refresh pada tab yang sama. Logout, perubahan password, atau reset password mencabut sesi terkait di server. Password disimpan sebagai hash; identitas pencatat berasal dari sesi server, tidak dari input frontend.

## Pemeriksaan sebelum dipakai semua karyawan

- Login admin + dua karyawan, cek tanpa login API /orders ditolak.
- Tambah order dari karyawan A, edit order yang sama dari B, pindahkan status, ganti penanggung jawab; pastikan nama dan jam WIB sesuai.
- Pastikan order lama masih ada dan tidak terhapus, pencarian/sort/dua nomor pesanan/warna varian tetap berjalan.
- Reset password staf, pastikan sesi lama tidak berlaku. Coba login dari web dan EXE Windows.
- GitHub Actions Test Order Board menjalankan build, PHP lint, serta pengujian alur akun dan perubahan order menggunakan database MySQL sementara, bukan database produksi.

## Rollback

Jika frontend/backend baru bermasalah, hentikan akses publik dan perbaiki versi login terlebih dahulu. Jangan membuka kembali API lama tanpa autentikasi. Kolom dan tabel tambahan tidak perlu dihapus, sehingga order serta log baru tidak hilang.
