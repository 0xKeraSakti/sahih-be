# Indexer (Ponder) dan Worker

Dokumen ini melengkapi `README.md`. Fokusnya pada `apps/indexer`, `apps/worker`, dan
`apps/api` yang minimal.

---

## 1. Pembagian pemilik data (Opsi B)

```
chain
  │
  ▼
apps/indexer (Ponder)          schema: ponder_dev, views: indexer
  tabel milik Ponder: issuer_token, holder_balance, transfer_event,
                      purchase_event, distributed_event, attestation_event
  │
  │  job sync, HANYA blok yang sudah final
  ▼
apps/worker
  │
  ▼
tabel aplikasi (public)        holdings, indexed_events, dan sisanya sesuai BE-ERD.md
```

Ponder memiliki tabelnya sendiri dan boleh me-rollback saat reorg. Job sinkron hanya
menyalin data yang sudah final, jadi tabel aplikasi tidak pernah memuat blok yang masih
bisa dibatalkan. ERD kamu tetap utuh.

Satu Postgres, dua schema. Tidak ada container tambahan di `docker-compose.yml`.

---

## 2. Menjalankan

Urutannya penting karena `apps/indexer` mengimpor ABI dari `@sahih/chain/abi` lewat
`exports` yang menunjuk ke `dist`.

```bash
pnpm install
pnpm build:packages                    # WAJIB dulu, indexer resolve @sahih/chain/abi dari dist

docker compose up -d
pnpm db:generate && pnpm db:migrate

cd apps/indexer
cp .env.local.example .env.local       # isi alamat kontrak dan start block
pnpm codegen                           # menulis ponder-env.d.ts, commit hasilnya
cd ../..

pnpm indexer:dev                        # terminal 1, port 42069
pnpm worker:dev                         # terminal 2
pnpm api:dev                            # terminal 3, port 3000
```

**`FACTORY_START_BLOCK` sebaiknya diisi blok deploy Factory**, bukan 0. Dengan 0, Ponder
mem-backfill dari blok nol Base Sepolia dan itu menghabiskan kuota RPC tanpa guna.

Untuk produksi, `ponder start` dijalankan dengan `--views-schema indexer` supaya schema
`indexer` selalu menunjuk ke deployment terbaru. Tanpa itu, setiap deployment baru memakai
schema berbeda dan job sinkron akan membaca tabel deployment lama.

---

## 3. Kenapa tidak ada Docker image Ponder

Tidak ada image resmi. Ponder adalah paket npm, dan dokumentasi self-hosting mereka
menyatakan hosting aplikasi Ponder pada dasarnya sama dengan hosting server Node.js biasa.
Kalau nanti perlu container, tulis `Dockerfile` sendiri dari `node:22-alpine`, jalankan
`ponder start`, lalu pakai `/health` untuk liveness dan `/ready` untuk readiness probe.

Requirement yang relevan: Node.js 22 atau lebih baru, PostgreSQL 14 sampai 17.

---

## 4. Job di `apps/worker`

| Queue | Job | Jadwal | Isi |
|---|---|---|---|
| `sync` | `sync-onchain` | tiap `SYNC_INTERVAL_MS` | Salin data final dari schema `indexer` ke `holdings` dan `indexed_events` |
| `sync` | `reconcile` | tiap `RECONCILE_INTERVAL_MS` | Periksa `onchain_transactions` yang macet di `queued`/`submitted` |
| `schedule` | `weekly-verification` | cron | Cari laporan periode terakhir, masukkan ke queue `agent` |
| `schedule` | `weekly-distribution` | cron | Cari issuer dengan laporan disetujui, masukkan ke queue `agent` |
| `agent` | `review-report`, `run-distribution` | event | Jalankan graph, **konkurensi 1** |

### ⚠️ Titik serialisasi nonce pindah ke queue `agent`

`BE-BC.md` §10.7 dan `BE.md` §6.2 mengasumsikan ada `tx-queue` berkonkurensi 1. Tapi graph
agent memanggil H9 `submitTransaction` secara inline di dalam node, bukan lewat queue. Jadi
`tx-queue` sendiri tidak akan menyelesaikan apapun: dua graph paralel tetap mengambil nonce
yang sama karena keduanya memanggil `writeContract` langsung.

Yang dilakukan di sini: **queue `agent` berkonkurensi 1**, sehingga tidak ada dua graph yang
pernah menulis ke chain bersamaan. Efeknya sama dengan yang dimaksud §10.7, satu tingkat
lebih tinggi.

Kalau nanti mau `tx-queue` yang sesungguhnya, H9 harus diubah jadi memasukkan job lalu
menunggu hasilnya, dan barulah konkurensi graph boleh dinaikkan. Jangan naikkan konkurensi
`agent` sebelum itu dikerjakan. Ada komentar penanda di `apps/worker/src/index.ts`.

### Kenapa job sinkron menunggu blok final

`sync-onchain` melakukan tiga hal sebelum menyalin apapun:

1. Cek `PONDER_READY_URL`. Endpoint `/ready` mengembalikan 200 hanya setelah indexing
   mencapai realtime, dan 503 selama backfill. Kalau bukan 200, job berhenti tanpa menulis.
2. Ambil `getBlock({ blockTag: 'finalized' })` dan tidak menyalin apapun di atas blok itu.
3. Maju maksimal `SYNC_BATCH_BLOCKS` blok per putaran, dengan kursor di `indexer_cursors`.

Ini yang membuat `holdings` tidak pernah memuat balance dari blok yang masih bisa
di-reorg, dan itu penting karena H4 memakai `holdings` sebagai daftar holder untuk snapshot.

---

## 5. Perubahan pada yang sudah ada

**`indexer_cursors` tetap dipakai, tapi artinya berubah.** Sebelumnya saya bilang tabel ini
bisa dihapus karena Ponder melacak progresnya sendiri. Itu benar untuk progres indexing,
tapi keliru untuk progres **sinkronisasi**. Job sinkron butuh kursornya sendiri, dan
`indexer_cursors` cocok apa adanya. Sekarang isinya satu baris, `stream = 'app-sync'`.

**`packages/chain` dapat export subpath `./abi`.** Barrel utamanya menarik `env.ts`,
`clients.ts`, dan `submit-transaction.ts` yang bergantung pada `@sahih/db` dan `postgres`.
Tanpa subpath, proses indexer ikut membuka koneksi database aplikasi dan menuntut
`OPERATOR_PRIVATE_KEY` yang tidak ia perlukan.

**`issuerTokenAbi` sekarang memuat event `Transfer`.** Ini yang sebenarnya menentukan
balance, bukan `Purchase`. Mint memancarkan `Transfer` dari alamat nol, dan transfer antar
alamat whitelist tetap mungkin walau `transferRestricted` aktif. Kalau balance dihitung dari
`Purchase` saja, holder yang menerima token lewat transfer tidak akan pernah muncul di
`holdings` dan dia tidak kebagian bagi hasil.

**viem dinaikkan ke `^2.37.12`.** Ponder 0.17 menuntut `viem >= 2.35` sebagai peer
dependency. Pin lama `^2.21.44` akan membuat pnpm memasang dua versi viem, dan tipe
`Address` dari dua instance viem tidak saling kompatibel.

---

## 6. Keputusan yang perlu kamu ketahui

**Job sinkron membuat baris `accounts` untuk holder yang belum terdaftar.** Kolom
`holdings.account_id` bersifat `NOT NULL` dan mereferensi `accounts`. Indexer bisa menemukan
holder yang belum pernah login lewat SIWE, misalnya penerima transfer. Job sinkron
melakukan upsert `accounts` dengan `role = 'investor'` dan `wallet_verified_at` kosong,
sehingga alamat tersebut punya baris tanpa pernah dianggap terverifikasi.

Alternatifnya adalah melewatkan holder yang belum punya akun, tapi itu berarti holder
tersebut hilang dari snapshot H4 dan tidak kebagian distribusi walaupun tokennya sah.

**`holdings.balance` ditulis sebagai nilai absolut dari Ponder, bukan delta.** Ponder yang
mengakumulasi `Transfer`, job sinkron hanya menyalin hasil akhirnya. Jadi kalau `holdings`
sempat salah, cukup reset kursor `app-sync` ke 0 dan biarkan job menyalin ulang.

**`purchaseTotal` di endpoint `/stats` masih 0.** Tabel `purchases` belum ada di
`packages/db`, dan angka itu semestinya berasal dari sana atau dari `purchase_event` milik
Ponder. H7 sudah menerima parameternya, jadi ini tinggal disambungkan.

---

## 7. API yang tersedia (minimal)

| Method | Path | Catatan |
|---|---|---|
| GET | `/health` | |
| GET | `/issuers` | |
| GET | `/issuers/:issuerId` | Skor, attestation, riwayat distribusi |
| POST | `/issuers/:issuerId/reports` | Submit laporan, nominal berupa string |
| GET | `/investors/:address/portfolio` | Holding dan riwayat payout |
| GET | `/stats` | H7 |
| POST | `/internal/agent/review/:reportId` | Masukkan ke queue `agent` |
| POST | `/internal/agent/distribute` | Masukkan ke queue `agent` |

### ⚠️ Belum ada autentikasi sama sekali

Tidak ada SIWE, tidak ada sesi, tidak ada otorisasi. Siapapun bisa submit laporan atas nama
issuer manapun dan memicu job agent. Ini konsekuensi dari "API minimal", dan aman hanya
selama API-nya di localhost.

Sebelum dipakai orang lain, minimal yang harus ada: SIWE (`BE-FE.md` §2.3) dengan alamat
selalu dibaca dari sesi dan bukan dari body, pemeriksaan bahwa `issuerId` di path memang
milik sesi yang sedang login, dan `/internal/*` dibatasi ke role admin. Endpoint upload
lampiran juga belum ada, jadi `extractFromPdf` di graph review akan selalu melewati
langkah PDF sampai lampiran bisa masuk.

Nominal keluar sebagai string di seluruh respons, mengikuti konvensi `BE.md` §8.1.
