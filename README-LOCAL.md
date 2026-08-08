# Menjalankan stack lokal (anvil + docker compose)

Semua yang dibutuhkan untuk menjalankan BE, indexer, worker, dan ketiga aplikasi FE di satu
mesin, tanpa Base Sepolia dan tanpa EAS asli.

---

## 1. Yang perlu terpasang

| Alat | Dipakai untuk |
|---|---|
| Docker | Postgres 16 + Redis 7 |
| Foundry (`anvil`, `forge`, `cast`) | rantai lokal dan deploy kontrak |
| Node ≥ 20.11 + pnpm 9 | seluruh workspace |

---

## 2. Urutan menjalankan

Tiap langkah di terminal sendiri kalau prosesnya berjalan terus.

```bash
# (1) rantai lokal — HARUS pakai --chain-id 84532, lihat §4
anvil --port 8545 --chain-id 84532 --block-time 2

# (2) Postgres + Redis
cd sahih-be && docker compose up -d

# (3) deploy kontrak + mock EAS + mock payment token ke anvil
cd ../sahih-contracts
ADMIN_ADDRESS=0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266 \
OPERATOR_ADDRESS=0x70997970C51812dc3A010C7d01b50e0d17dc79C8 \
forge script script/DeployLocal.s.sol:DeployLocal \
  --rpc-url http://127.0.0.1:8545 \
  --private-key 0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80 \
  --broadcast

# (4) salin alamat hasil deploy ke sahih-be/.env
cd ../sahih-be
cp .env.example .env    # lalu isi alamat kontrak + schema UID dari output langkah 3

# (5) skema database dan data
pnpm install
pnpm db:migrate         # tabel
pnpm db:seed            # periods 2025–2035 (data referensi, wajib)
pnpm db:seed:demo       # 3 UMKM + QRIS + laporan + purchase (opsional, untuk demo)

# (6) tiga service
pnpm indexer:start      # Ponder, port 42069
pnpm worker:dev         # BullMQ
pnpm api:dev            # Hono, port 3000

# (7) frontend
cd ../sahih-fe && pnpm install
PORT=5173 pnpm dev:investor
PORT=5174 pnpm dev:issuer
PORT=5175 pnpm dev:admin
```

Cek semuanya hidup:

```bash
curl http://localhost:3000/health      # {"ok":true,...}
curl -o /dev/null -w '%{http_code}\n' http://localhost:42069/ready   # 200
```

`http://localhost:3000/docs` menampilkan Swagger UI untuk 34 endpoint.

---

## 3. Deploy token dan mint lewat worker

Data on-chain **tidak** ikut di-seed. `db:seed:demo` hanya mengisi baris off-chain;
`issuers.contract_address`, `holdings`, `distributions`, dan `attestations` selalu berasal dari
job worker, supaya isi database tidak pernah berbeda dengan isi rantai.

```bash
pnpm worker:enqueue agent deploy-issuer-token \
  '{"issuerId":"UMKM-001","tokenName":"Warung Bu Sri Token","tokenSymbol":"WBS"}'

pnpm worker:enqueue agent purchase-mint '{"purchaseId":"1"}'

pnpm worker:enqueue sync sync-onchain '{}'     # indexer → tabel aplikasi
```

`worker:enqueue` menunggu sampai job selesai dan mencetak hasilnya. Antrean yang tersedia:
`agent`, `sync`, `schedule`.

Graph agent bisa dijalankan langsung:

```bash
pnpm agent:review 2                      # butuh DEEPSEEK_API_KEY yang bersaldo
AGENT_DRY_RUN=false pnpm agent:review 2  # sampai kirim attestation ke rantai

pnpm agent:distribute UMKM-001 2026-W31  # tanpa LLM sama sekali
```

`AGENT_DRY_RUN=true` (default) menjalankan graph sampai gerbang lalu berhenti tanpa mengirim
transaksi.

---

## 4. Kenapa anvil harus `--chain-id 84532`

`packages/chain/src/clients.ts` memilih objek chain viem dari `CHAIN_ID`: `base` kalau 8453,
selain itu `baseSepolia` (84532). viem menolak menulis kalau id chain yang dipakai client
berbeda dengan id yang dilaporkan RPC. Kalau anvil dibiarkan di 31337 default-nya, setiap
`writeContract` gagal dengan `ChainMismatchError`.

Menjalankan anvil dengan `--chain-id 84532` menyelesaikan ini tanpa mengubah kode, dan `.env`
lokal jadi persis sebentuk `.env` Base Sepolia.

Konsekuensinya:

- `VITE_EXPLORER_URL` dan `VITE_EAS_EXPLORER_URL` di FE menunjuk ke explorer Base Sepolia asli,
  jadi tautan transaksi lokal akan 404. Kosmetik saja.
- FE harus diberi `VITE_RPC_URL=http://127.0.0.1:8545`. Tanpa itu wagmi memakai RPC publik
  Base Sepolia — id chain-nya cocok, tapi kontraknya tidak ada di sana.

---

## 5. EAS dan payment token di lokal

Base Sepolia punya EAS; anvil tidak. `script/DeployLocal.s.sol` karena itu ikut men-deploy:

- **`MockEAS`** (`test/mocks/MockEAS.sol`) — mencatat attestation di memori dan mengembalikan UID.
  Tidak memvalidasi schema, jadi schema UID diturunkan langsung dari `keccak256` string schema
  yang sama dengan `RegisterSchema.s.sol`.
- **`MockToken`** — ERC20 sebagai pengganti IDRX, di-mint ke admin dan operator saat deploy.

Selain dua itu, kontrak yang dipakai sama persis dengan yang dipakai di testnet.

---

## 6. Akun anvil

Mnemonic `test test test test test test test test test test test junk`, sama di semua mesin.
Private key-nya ada di `.env` dengan nama `ADMIN_PRIVATE_KEY`, `DEMO_ISSUER1_PRIVATE_KEY`, dst.,
supaya bisa langsung diimpor ke MetaMask untuk klik-klik di FE.

| # | Alamat | Peran |
|---|---|---|
| 0 | `0xf39Fd6e5…92266` | admin, deployer |
| 1 | `0x70997970…dc79C8` | operator — semua transaksi BE ditandatangani wallet ini |
| 2 | `0x3C44CdDd…4293BC` | issuer UMKM-001 |
| 3 | `0x90F79bf6…93b906` | investor A |
| 4 | `0x15d34AAf…2C6A65` | issuer UMKM-002 |
| 5 | `0x9965507D…B0A4dc` | investor B |
| 6 | `0x976EA740…3a0aa9` | issuer UMKM-003 |
| 7 | `0x14dC7996…3d9955` | investor C |

Tambahkan jaringan di MetaMask: RPC `http://127.0.0.1:8545`, chain id `84532`.

---

## 7. Mengulang dari nol

```bash
# hentikan indexer, worker, api, lalu:
docker compose down -v          # buang volume Postgres + Redis
# restart anvil (rantai baru), ulangi deploy, lalu:
pnpm db:migrate && pnpm db:seed && pnpm db:seed:demo
```

Alamat hasil deploy tetap sama selama deployer dan urutan transaksinya sama, jadi `.env`
biasanya tidak perlu diubah.

Kalau hanya indexer yang mau diulang:

```sql
DROP SCHEMA IF EXISTS ponder_dev CASCADE;
DROP SCHEMA IF EXISTS indexer CASCADE;
DELETE FROM indexer_cursors WHERE stream = 'app-sync';
DELETE FROM indexed_events;
```

---

## 8. Catatan operasional

- **Jalankan hanya satu instance Ponder.** Dua proses pada schema yang sama saling menimpa
  checkpoint dan langsung mati dengan `Encountered unrecoverable reorg`. Di Windows, menutup
  terminal tidak selalu mematikan proses cucu — pastikan port 42069 benar-benar bebas sebelum
  start ulang.
- **`pnpm indexer:dev` butuh terminal sungguhan.** TUI-nya keluar sendiri kalau stdin bukan TTY.
  Untuk dijalankan di background pakai `pnpm indexer:start`.
- Semua script root dibungkus `dotenv -e .env --`, jadi `.env` terbaca tanpa perlu meng-export
  variabel di shell.
