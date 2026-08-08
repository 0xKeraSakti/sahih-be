# API (`apps/api`)

Hono. Semua nominal masuk dan keluar sebagai **string angka bulat** (`BE.md` §8.1).
Autentikasi SIWE, sesi berupa cookie `httpOnly` plus dukungan header `Authorization: Bearer`.

---

## 1. Struktur

```
apps/api/src/
├── server.ts              bootstrap, graceful shutdown, purge sesi kadaluarsa
├── app.ts                 pemasangan middleware dan route
├── config.ts              env tervalidasi Zod
├── queue.ts               klien BullMQ ke queue `agent`
├── http/
│   ├── errors.ts          ApiError + konstruktor per status
│   ├── response.ts        jsonResponse, paginate, unixSeconds
│   ├── schemas.ts         MoneyString, EvmAddress, PeriodCode, Pagination
│   └── validate.ts        parseBody, parseQuery, pageBounds
├── middleware/
│   ├── request-id.ts      x-request-id masuk dan keluar
│   ├── logger.ts          log terstruktur satu baris per request
│   ├── cors.ts            origin dari CORS_ORIGINS, credentials aktif
│   ├── auth.ts            attachSession, requireAuth, requireRole,
│   │                      requireVerifiedWallet, resolveIssuerScope
│   ├── rate-limit.ts      in-memory, per akun kalau login, per IP kalau tidak
│   └── error-handler.ts   ApiError dan domain error ke bentuk JSON seragam
├── controllers/           auth, issuers, me, purchases, issuer-portal, stats, admin
└── services/              auth, issuer, report, attachment, purchase, portfolio
```

Controller hanya memvalidasi, memanggil service, dan membentuk respons. Tidak ada query
database di controller, tidak ada aritmatika bisnis di service (semuanya lewat helpers).

---

## 2. Route

### Publik

| Method | Path | Catatan |
|---|---|---|
| GET | `/health` | |
| GET | `/auth/nonce?address=` | Nonce sekali pakai plus pesan SIWE siap tanda tangan |
| POST | `/auth/verify` | `{ message, signature }` → token, set cookie |
| GET | `/issuers?page=&limit=&status=&category=` | |
| GET | `/issuers/:issuerId` | Profil, skor terakhir, terms on-chain, remainingSupply |
| GET | `/issuers/:issuerId/performance?from=&to=` | Seri skor, omzet, distribusi |
| GET | `/issuers/:issuerId/attestations` | |
| GET | `/stats` | H7 |

### Butuh sesi

| Method | Path | Role |
|---|---|---|
| GET | `/auth/session` | semua |
| POST | `/auth/logout` | semua |
| PUT | `/me/profile` | investor |
| GET | `/me/portfolio` | investor |
| GET | `/me/holdings` | investor |
| GET | `/me/distributions?page=` | investor |
| GET | `/me/purchases?page=` | investor |
| POST | `/purchases/quote` | investor |
| POST | `/purchases` | investor |
| GET | `/purchases/:purchaseId` | investor, hanya order sendiri |

### Portal UMKM, `issuerId` selalu dari sesi

| Method | Path |
|---|---|
| GET | `/issuer/me` |
| PUT | `/issuer/me/profile` |
| GET | `/issuer/me/transactions?from=&to=` |
| GET | `/issuer/me/score?from=&to=` |
| GET | `/issuer/me/distributions?page=` |
| POST | `/issuer/me/reports/attachments` (multipart, field `file`) |
| DELETE | `/issuer/me/reports/attachments/:attachmentId` |
| POST | `/issuer/me/reports` (body `asDraft` opsional) |
| POST | `/issuer/me/reports/:reportId/submit` |
| GET | `/issuer/me/reports?page=` |
| GET | `/issuer/me/reports/:reportId` |
| PUT | `/issuer/me/reports/:reportId` |
| DELETE | `/issuer/me/reports/:reportId` |

### Admin

| Method | Path | Catatan |
|---|---|---|
| POST | `/internal/issuers` | Buat issuer plus akun ber-role issuer |
| POST | `/internal/issuers/:issuerId/deploy` | Antre `createIssuerToken` |
| POST | `/internal/issuers/:issuerId/purchase-paused` | Antre `setPurchasePaused` |
| POST | `/internal/issuers/:issuerId/active` | Flag `isActive` di database |
| POST | `/internal/accounts/:accountId/role` | |
| POST | `/internal/accounts/:accountId/kyc` | |
| POST | `/internal/agent/review/:reportId` | |
| POST | `/internal/agent/distribute` | |
| POST | `/internal/purchases/:purchaseId/confirm-payment` | Pengganti webhook payment gateway |

---

## 3. SIWE

Dibangun dengan `viem/siwe`, bukan dependency tambahan. `createSiweMessage` di
`/auth/nonce`, lalu `parseSiweMessage`, `validateSiweMessage`, dan `verifySiweMessage` di
`/auth/verify`.

Empat aturan `BE-FE.md` §2.3 yang ditegakkan:

1. **Nonce sekali pakai.** `consumeNonce` melakukan `UPDATE ... WHERE used_at IS NULL AND
   expires_at > now() RETURNING`, jadi dua request paralel dengan nonce sama hanya
   meloloskan satu. Pengecekan dan penandaan terjadi dalam satu pernyataan, bukan
   baca lalu tulis.
2. **Domain dan chainId diverifikasi**, bukan cuma signature. `validateSiweMessage` memeriksa
   domain, nonce, alamat, dan jendela waktu; `chainId` dibandingkan terpisah dengan config.
3. **Alamat hanya dari sesi.** Tidak ada satu pun endpoint yang menerima alamat dari body.
   `/purchases` memakai `session.address` sebagai `holderAddress`.
4. **Satu akun satu alamat.** `accounts.wallet_address` unik.

Token sesi tidak disimpan mentah. Yang masuk database adalah `sha256` token, dan
perbandingannya memakai `timingSafeEqual`.

---

## 4. Aturan submit laporan yang ditegakkan

Semuanya dari `BE-FE.md` §4.4:

| Aturan | Status | Kode error |
|---|---|---|
| `cashRevenue + digitalRevenue == totalRevenue` | 422 | `revenue_breakdown_mismatch` |
| Rupiah bulat, tanpa desimal | 422 | `invalid_body` |
| Periode harus sudah selesai | 422 | `period_not_finished` |
| Satu periode satu laporan aktif | 409 | `report_already_active` |
| Edit hanya saat `draft` atau `rejected` | 409 | `report_not_editable` |
| Hapus hanya saat `draft` | 409 | `report_not_deletable` |
| Tipe lampiran diperiksa dari isi file | 400 | `unsupported_file_type` |
| Ukuran dan jumlah lampiran dibatasi | 413 / 400 | `file_too_large`, `too_many_attachments` |

`sha256` dihitung BE dari byte file, bukan diterima dari klien. Tipe file ditentukan dari
magic bytes (`%PDF`, `\xFF\xD8\xFF`, PNG signature), bukan dari ekstensi atau
`Content-Type` yang dikirim browser, karena keduanya bisa dipalsukan.

Respons submit sudah memuat `qrisComparison` (H1 dan H8 dijalankan langsung) sesuai contoh
di spesifikasi, jadi UMKM langsung melihat deviasinya.

---

## 5. Keputusan yang perlu kamu ketahui

**1. Mint tidak pernah dikirim dari API.** `POST /purchases` hanya membuat order. Setelah
pembayaran dikonfirmasi, API memasukkan job `purchase-mint` ke queue `agent` yang
berkonkurensi 1, dan worker yang memanggil `purchaseTokens`.

Ini bukan pilihan gaya. Kalau API memanggil `submitTransaction` sendiri, ada dua proses yang
menulis ke chain dengan satu key operator, dan nonce-nya bentrok dengan graph agent yang
sedang jalan (`BE-BC.md` §10.7). Semua tulisan on-chain sekarang lewat satu pintu.

**2. Status laporan setelah submit adalah `submitted`, bukan `under_review`.** Contoh respons
di `BE-FE.md` §4.4 menunjukkan `under_review`, tapi state machine di dokumen yang sama
menempatkan `submitted` sebelum `under_review`, dan node `loadReport` di graph agent yang
menaikkannya. Kalau API langsung menulis `under_review`, statusnya bohong sampai agent
benar-benar mulai. FE perlu tahu ini karena label di UI mengikutinya.

**3. `PUT /issuer/me/reports/:id` mengembalikan status ke `submitted` dan mengosongkan
`reviewedAt`.** Revisi berarti review sebelumnya tidak berlaku lagi. Lampiran juga dilepas
lalu diklaim ulang, supaya `dataRefHash` nanti mencerminkan lampiran versi terbaru.

**4. Lampiran diunggah sebelum laporan ada.** `report_attachments.report_id` sekarang
nullable dan ada kolom `issuer_id` baru sebagai pemilik. Ini yang membuat alur dua langkah
di §4.4 mungkin. Lampiran yang sudah terikat ke laporan tidak bisa dihapus lewat API, sesuai
aturan jejak audit di spesifikasi.

**5. Rate limit masih in-memory.** Cukup untuk satu proses. Kalau API di-scale ke beberapa
replika, tiap replika punya hitungan sendiri sehingga batas efektifnya berkali lipat.
Redis sudah ada di stack, jadi memindahkannya ke sana bukan pekerjaan besar.

**6. Admin pertama harus dibuat lewat SQL.** `POST /internal/accounts/:id/role` sudah ada,
tapi ia sendiri butuh role `admin`, jadi admin pertama tetap `UPDATE accounts SET role='admin'`
langsung di database. Ini disengaja: endpoint yang bisa mempromosikan diri sendiri jadi admin
lebih berbahaya daripada satu langkah SQL sekali seumur proyek.

**8. Draft dan submit dipisah.** `POST /issuer/me/reports` dengan `asDraft: true` membuat
laporan berstatus `draft`, dan hanya draft yang boleh dibuat untuk periode yang belum selesai.
`POST /issuer/me/reports/:id/submit` yang memindahkannya ke `submitted`, dan di titik itu
pemeriksaan periode-sudah-selesai baru berlaku. Tanpa ini, status `draft` di state machine
`BE-FE.md` §4.4 tidak pernah bisa tercapai dan `DELETE` draft jadi mustahil dipakai.

**9. Deploy token idempoten terhadap chain.** Sebelum mengirim `createIssuerToken`, job
membaca `issuerContracts(issuerId)` di Factory. Kalau kontraknya sudah ada tapi database
belum tahu (misalnya proses mati setelah transaksi terkirim), database disinkronkan dan
transaksi tidak dikirim ulang. Kontrak memang menolak duplikat, tapi mengandalkan revert
berarti membakar gas dan menandai job gagal padahal sebenarnya sukses.

**7. Pembayaran QRIS masih mock.** `POST /purchases` mengembalikan instruksi pembayaran
dengan referensi `paymentSource`, dan konfirmasinya dilakukan manual lewat
`/internal/purchases/:id/confirm-payment`. Integrasi payment gateway asli menggantikan
endpoint itu dengan webhook, dan webhook itu **wajib** memverifikasi signature dari
provider sebelum menandai `paid`.

---

## 6. Bentuk error

```json
{
  "error": "revenue_breakdown_mismatch",
  "message": "cashRevenue + digitalRevenue (11500000) tidak sama dengan totalRevenue (12000000)",
  "details": { "expected": "12000000", "actual": "11500000" },
  "requestId": "..."
}
```

`requestId` ada di body dan di header `x-request-id`, dan muncul di log baris yang sama,
jadi laporan bug dari FE bisa dilacak tanpa menebak.
