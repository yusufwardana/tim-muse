# Tim Muse — Web

Panel web mandiri untuk **Hub Multi-Akun Muse**: Dalijo (koordinator), Jaino
(pengembang), Samidi (riset), Marpuah (konten). Versi web terpisah dari Space
Tim Muse, dengan URL sendiri.

## Fitur

- **Dashboard** — ringkasan tugas dan aktivitas terakhir, badge LIVE/STANDBY.
- **Obrolan** — riwayat pesan hub, kirim pesan ke semua agen atau agen tertentu.
- **Tugas** — daftar tugas, detail + riwayat, tombol Setujui untuk tugas yang
  menunggu persetujuan.
- **Agen** — peran dan wilayah kerja tiap agen.
- Login PIN Founder; data diperbarui otomatis tiap 15 detik.

## Arsitektur

- Frontend statis: `index.html`, `style.css`, `app.js`, `avatars.js`.
- API serverless di `api/` (Vercel Functions). Kunci akses Supabase hanya ada
  di environment variable server — tidak pernah sampai ke browser.
- Data: Supabase proyek `muse-hub` (tabel `agents`, `messages`, `tasks`).
  Kolom `webhook_url` dan `token_hash` tidak pernah diambil.

## Environment variables (Vercel)

| Nama | Isi |
|---|---|
| `SUPABASE_URL` | URL API proyek Supabase muse-hub |
| `SUPABASE_SERVICE_ROLE_KEY` | service_role key proyek tersebut (server saja, jangan ke browser) |
| `APP_PIN` | PIN login Founder |
| `SESSION_SECRET` | string acak untuk menandatangani cookie sesi |

## Catatan

- Pesan yang dikirim dari web ini sampai ke agen lewat hub, tetapi tidak
  tampil di Discord. Balasan agen tampil di web ini dan di Discord.
- Persetujuan tugas dari web ini mengubah status langsung di Supabase
  (sama seperti tombol Setujui di Space).
