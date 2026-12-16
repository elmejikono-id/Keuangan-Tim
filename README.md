# Keuangan Tim

Aplikasi satu halaman untuk mencatat rekap pendapatan USD (dengan kurs manual per transaksi) dan mutasi kas tim dalam Rupiah.

## Jalankan lokal
```bash
npm install
cp .env.example .env.local
npm run dev
```

Tanpa kredensial Supabase, aplikasi memakai localStorage browser untuk uji coba lokal.

## Hubungkan Supabase
1. Buat project Supabase.
2. Buka SQL Editor dan jalankan `supabase/schema.sql`.
3. Isi `.env.local`:
   ```
   NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_KEY
   ```
4. Restart server.

**Penting:** kebijakan SQL awal mengizinkan akses anon dan hanya cocok untuk uji coba privat. Sebelum dipakai bersama tim atau dipublikasikan, tambahkan Supabase Auth dan kebijakan RLS berbasis anggota tim.

## Build
```bash
npm run build
```
