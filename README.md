# Sahih BE — LangGraph Agent (scope hackathon)

Implementasi `packages/agent` beserta tiga package yang ia butuhkan: `helpers` (H1–H8),
`chain` (viem + H9 + ABI), `db` (Drizzle). Tanpa test, sesuai permintaan.

Referensi: `BE-AI.md`, `BE-BC.md`, `BE-ERD.md`, `BE-FE.md`, dan kode kontrak di
`github.com/0xKeraSakti/sahih-contracts`.

---

## 1. Menjalankan

Untuk stack lokal lengkap (anvil + mock EAS + FE), ikuti **`README-LOCAL.md`**. Ringkasnya:

```bash
pnpm install
cp .env.example .env          # isi RPC, alamat kontrak, OPERATOR_PRIVATE_KEY, DEEPSEEK_API_KEY
docker compose up -d          # Postgres + Redis
pnpm db:generate && pnpm db:migrate
pnpm db:seed                  # periods 2025–2035
pnpm db:seed:demo             # data demo (opsional)
pnpm typecheck

pnpm agent:review 1                    # graph report_review untuk reportId = 1
pnpm agent:distribute UMKM-001 2026-W32

pnpm indexer:dev                        # terminal 1
pnpm worker:dev                         # terminal 2
pnpm api:dev                            # terminal 3
```

`AGENT_DRY_RUN=true` adalah default. Graph berjalan penuh sampai gerbang, mencatat apa yang
*akan* dikirim ke `agent_tool_calls.gate_verdict`, lalu berhenti tanpa mengirim transaksi.
Set `false` hanya kalau kamu memang siap membuat attestation permanen di testnet.

`pnpm db:seed` mengisi tabel `periods` (2025–2035, `code` zero-padded `2026-W05`) dan
`pnpm db:seed:demo` mengisi 3 UMKM beserta QRIS, laporan, dan purchase yang siap di-mint.
Keduanya idempoten. Data on-chain tidak ikut di-seed — itu selalu hasil job worker.

---

## 2. Scope 🟢 vs 🔒 yang benar-benar terpasang

| Bagian | Status di kode |
|---|---|
| §2.0 Agent tunggal | 🟢 satu agent, ekstraksi PDF divalidasi skema Zod |
| §3.1 Graph happy path | 🟢 `graphs/report-review.ts`, edge deterministik |
| §4.1 Whitelist method | 🟢 `gate/whitelist.ts`, plus daftar method ADMIN yang selalu ditolak |
| §4.5 Idempotency | 🟢 `gate/idempotency.ts`, cek state on-chain + status laporan di DB |
| §4.2 Hitung ulang | 🔒 terdaftar. Sebagian gratis: lihat §4 di bawah |
| §4.3 Batas nominal | 🔒 terdaftar di `gate/deferred.ts`, angka belum ditetapkan |
| §4.4 Batas deviasi | 🔒 terdaftar. Ambangnya ada di `helpers/h8` dan belum dijadikan pemblokir |
| §4.6 Urutan, §4.7 Struktur | 🔒 terdaftar. Struktur argumen sebagian sudah ditegakkan Zod di gerbang |
| §5 Prompt injection | 🔒 kecuali prompt ekstraksi yang menandai `containsInstructionLikeText` |
| §6 Audit trail | 🟢 versi ringan: `agent_runs`, `agent_tool_calls`, `agent_decisions` |
| §7 Circuit breaker | 🔒 kecuali dry-run |

Seluruh 🔒 tidak dihapus, tapi ikut tercatat di setiap `gate_verdict` dengan status
`deferred` beserta alasannya. Jadi saat naik produksi, daftar yang harus dipasang terbaca
langsung dari jejak audit, bukan dari ingatan.

---

## 3. Alur graph

**`report_review`**

```
loadReport → extractFromPdf → reviewAndDecide → buildArtifact → submitAttest → logDecision
   [det]         [LLM]            [LLM+tools]        [det]         [gate+H9]      [det]
```

- `loadReport` menaikkan status `submitted` → `under_review`.
- `extractFromPdf` membaca lampiran PDF dengan `unpdf`, dibatasi halaman dan panjang,
  hasilnya divalidasi `PdfExtractionSchema`. Kalau gagal parse, hasilnya `null` dan review
  tetap lanjut memakai form.
- `reviewAndDecide` memanggil tool dalam loop berbatas (`AGENT_MAX_TOOL_ITERATIONS`),
  lalu mengembalikan JSON keputusan. Gagal parse = `rejected`, bukan lolos diam-diam.
- `buildArtifact` menjalankan H1 → H8 → H2 secara deterministik, menyimpan artefak,
  menghitung `dataRefHash`, dan menulis hasil H8 ke `financial_reports`.
- `submitAttest` mengirim `attestVerification` lalu `attestScore` lewat gerbang. Kalau
  yang pertama ditolak gerbang, yang kedua tidak dikirim.
- `logDecision` menulis `agent_decisions` dan menaikkan status ke `attested` hanya kalau
  kedua transaksi benar-benar terkirim.

**`distribution`**

```
loadContext → pauseSales → computePlan → buildArtifact → fundContract
            → recordBatches → attestDistribution → resumeSales
```

Seluruhnya deterministik. `setPurchasePaused(true)` → `balancesAt` pada satu blok →
H3 → H4 → H6 → `calculationRefHash` → funding exact-amount → `recordDistribution` atau
`recordDistributionBatch` per batch → `attestDistribution` dengan hash yang sama →
`setPurchasePaused(false)`.

---

## 4. Keputusan implementasi yang berbeda dari dokumen

Empat hal, semuanya ke arah lebih ketat. Kalau kamu mau persis seperti dokumen, tiap poin
punya cara mengembalikannya.

**1. `z.bigint()` tidak bisa dipakai sebagai skema tool LLM.** JSON Schema tidak punya tipe
bigint, jadi contoh `PoolInput` di dokumen akan gagal saat DeepSeek memanggil tool. Solusi:
`Money` di `helpers/primitives.ts` berupa `z.preprocess` yang menerima `bigint`, integer,
atau string digit; skema tool memakai string. Konvensinya sama dengan §8.1 untuk JSON API,
jadi tetap satu sumber skema.

**2. Tool H1/H8/H2 tidak menerima nominal dari model.** Ketiganya berargumen kosong dan
membaca data dari konteks run yang dimuat node deterministik. Efeknya §4.2 poin 1 (salah
transkripsi) dan poin 2 (input keliru ke helper) hilang di jalur review, bukan diterima
sebagai risiko. Yang tersisa dari §4.2 hanyalah poin 3, dan itu tidak berlaku karena
argumen attestation tidak berasal dari model sama sekali (poin 3 di bawah).

**3. Argumen attestation dibangun `buildArtifact`, bukan diteruskan model.** Model hanya
menghasilkan `approved` / `rejected` beserta alasannya. `avgRevenue`, `volatilityIndex`,
`score`, dan `dataRefHash` berasal dari helper yang dijalankan ulang node deterministik.

**4. Tool tulis tidak di-bind ke model secara default.** `AGENT_EXPOSE_WRITE_TOOL=false`.
Attestation dikirim node `submitAttest` lewat gerbang yang sama. Set `true` kalau kamu mau
mendemokan pola "agent memegang tool tulis" persis seperti §1.2 — tool-nya sudah ada dan
tetap bergerbang, hanya tidak diberikan ke model.

**5. Graph distribusi tanpa LLM.** H3/H4/H6 murni dan tidak ada yang perlu ditafsirkan,
jadi model tidak dimasukkan ke jalur uang. Struktur node-nya sama dengan §3.2 sehingga
menambahkan simpul LLM nanti tidak mengubah bentuk graph.

---

## 5. Beda kontrak vs `BE-BC.md`, dibaca dari kode

Diverifikasi baris per baris terhadap `src/` di repo kontrak:

1. **`Distributed` punya field `batchIndex`** yang tidak disebut di §6.1:
   `Distributed(address indexed issuerContract, bytes32 indexed periodHash, string period, uint256 totalAmount, uint256 batchIndex, uint256 timestamp)`.
   Indexer wajib membacanya, kalau tidak batch kedua terlihat seperti duplikat batch pertama.
2. **`Factory.IssuerMeta` = `{ issuerId, deployedAt, active }`**, tanpa `contractAddress`.
   Dokumen §4.3 menyiratkan ada. Reverse lookup tetap jalan karena alamatnya adalah
   argumen pemanggilan.
3. **`paymentToken` adalah public state var** `IERC20`, bukan fungsi yang dideklarasikan di
   interface. ABI di `packages/chain/src/abi/distribution.ts` sudah menyesuaikan.
4. `IIssuerToken.InitParams` memakai `maxSupply`, sedangkan `Factory.CreateIssuerTokenParams`
   memakai `totalSupply` untuk nilai yang sama. Yang dipanggil BE adalah yang kedua.

---

## 6. ABI

`packages/chain/src/abi/*.ts` adalah fragmen `as const` berisi **hanya** fungsi dan event
yang dipanggil BE. `as const` wajib, tanpa itu inferensi tipe viem hilang dan `args`
menjadi `any`.

Kalau kamu ingin ABI penuh langsung dari hasil build Foundry, ganti tiap file dengan:

```ts
import artifact from '../../../contracts/out/Distribution.sol/Distribution.json'
export const distributionAbi = artifact.abi as const
```

lalu tambahkan langkah build `forge build` + copy. Fragmen manual dipakai di sini supaya
package ini bisa di-typecheck tanpa perlu repo kontrak ikut ter-build.

---

## 7. Rumus yang masih placeholder

Dokumen menyatakan rumus H1 (`avgRevenue`, `volatilityIndex`), H8 (ambang `flagged`), dan
H2 (bobot skor, rentang) **belum ditetapkan**. Kode memakai baseline v1.0 yang deterministik
dan bisa diaudit:

| Helper | Baseline v1.0 |
|---|---|
| H1 `avgRevenue` | rata-rata omzet QRIS harian dalam periode, floor |
| H1 `volatilityIndex` | koefisien variasi omzet harian dalam persen, di-clamp 0–100 |
| H8 `consistencyScore` | 100 − gapPct/2 − penalti under-report (maks 50) − penalti drift rasio (maks 30) |
| H8 `flagged` | under-report ≥ 10% atau drift rasio ≥ 40% |
| H2 `score` | consistency 50%, volatilitas 20%, band omzet 20%, tren 10%, skala 0–100 |

Ganti rumusnya = ganti satu file, dan **naikkan versinya**. `scoringMethodVersion` ikut
tercatat on-chain lewat `ScoreSchema`, jadi menaikkan versi H2 tanpa mengubah stringnya akan
membuat skor lama tidak bisa diinterpretasi ulang.

Ambang `flagged` di H8 harus satu angka yang sama dengan ambang di `BE-FE.md` dan dengan
§4.4 nanti. Sekarang angkanya hidup sebagai konstanta ter-ekspor di
`helpers/h8-report-consistency.ts` supaya tidak tersebar.

---

## 8. Indexer, worker, dan API

- `apps/indexer` (Ponder) dan `apps/worker` (BullMQ): **`README-INDEXER-WORKER.md`**
- `apps/api` (Hono, SIWE, 34 endpoint): **`README-API.md`**

Semua tulisan on-chain lewat satu pintu: queue `agent` berkonkurensi 1 di worker. API tidak
pernah memanggil `submitTransaction` sendiri.

## 9. Yang belum ada di paket ini

- Migrasi Drizzle hasil generate (`pnpm db:generate` yang membuatnya).
- Integrasi payment gateway asli. Konfirmasi pembayaran masih manual lewat endpoint admin.
- Rate limit masih in-memory, belum di Redis.
- Test, sesuai permintaan.
