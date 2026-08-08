// Demo data for local development. Idempotent: safe to run repeatedly.
//
// Seeds only off-chain rows — accounts, issuers, QRIS transactions, financial reports and paid
// purchases. Everything chain-derived (issuers.contract_address, holdings, distributions,
// attestations) is left to the worker jobs so the seed can never disagree with the chain:
//
//   pnpm db:seed && pnpm db:seed:demo
//   pnpm worker:enqueue agent deploy-issuer-token '{"issuerId":"UMKM-001",...}'
//   pnpm worker:enqueue agent purchase-mint '{"purchaseId":"1"}'
//
// Wallets are anvil accounts #2..#7, so every seeded address can actually sign locally.
import { and, eq, inArray } from 'drizzle-orm'

import { closeDb, getDb } from './client.js'
import { purchases } from './schema/auth.js'
import { accounts, issuers, periods, qrisTransactions } from './schema/core.js'
import { financialReports } from './schema/reports.js'

const WEEKS_OF_HISTORY = 6
const MS_PER_DAY = 86_400_000
const MS_PER_HOUR = 3_600_000
const DAYS_PER_WEEK = 7
const SUNDAY = 0
const SATURDAY = 6
const ISO_DATE_LENGTH = 10
const SALES_HOUR = 10
const HOURS_BETWEEN_SLOTS = 3
const TXN_PER_DAY = 3
const RUPIAH_ROUNDING = 500
const WEEKEND_LIFT = 1.25
const JSON_INDENT = 2

// FNV-1a, used only to make the demo numbers reproducible — never for anything security related.
const FNV_OFFSET_BASIS = 2_166_136_261
const FNV_PRIME = 16_777_619
const NOISE_BUCKETS = 10_000
const NOISE_MIDPOINT = 0.5
const NOISE_RANGE = 2

interface IssuerSeed {
  issuerId: string
  businessName: string
  category: string
  province: string
  city: string
  description: string
  issuerWallet: string
  profitSharingRatio: number
  pricePerUnit: bigint
  maxSupply: bigint
  /** Baseline daily QRIS turnover, in rupiah. */
  dailyRevenue: number
  /** How much day-to-day turnover swings, as a fraction of the baseline. */
  volatility: number
  /** Share of total turnover that goes through QRIS; the rest is cash. */
  qrisShare: number
}

interface InvestorSeed {
  wallet: string
  issuerId: string
  units: bigint
}

// Every address column in this database is stored lowercase: SIWE login lowercases before it
// looks an account up (services/auth.ts), the API lowercases every address it parses
// (http/schemas.ts EvmAddressInput), and the indexer emits lowercase. Seeding a checksummed
// address creates a *second* account row for the same wallet, and the login then lands on the
// wrong one — which silently strips the seeded role.
function wallet(address: string): string {
  return address.toLowerCase()
}

const ADMIN_WALLET = wallet('0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266')

const ISSUER_SEEDS: IssuerSeed[] = [
  {
    issuerId: 'UMKM-001',
    businessName: 'Warung Bu Sri',
    category: 'kuliner',
    province: 'Jawa Barat',
    city: 'Bandung',
    description: 'Warung makan rumahan dengan pelanggan tetap pekerja kantoran.',
    issuerWallet: wallet('0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC'),
    profitSharingRatio: 30,
    pricePerUnit: 100_000n,
    maxSupply: 10_000n,
    dailyRevenue: 1_800_000,
    volatility: 0.12,
    qrisShare: 0.65,
  },
  {
    issuerId: 'UMKM-002',
    businessName: 'Kopi Tepi Sawah',
    category: 'kuliner',
    province: 'DI Yogyakarta',
    city: 'Sleman',
    description: 'Kedai kopi dengan omzet akhir pekan jauh di atas hari kerja.',
    issuerWallet: wallet('0x15d34AAf54267DB7D7c367839AAf71A00a2C6A65'),
    profitSharingRatio: 25,
    pricePerUnit: 50_000n,
    maxSupply: 20_000n,
    dailyRevenue: 2_400_000,
    volatility: 0.35,
    qrisShare: 0.8,
  },
  {
    issuerId: 'UMKM-003',
    businessName: 'Batik Sekar Ayu',
    category: 'kerajinan',
    province: 'Jawa Tengah',
    city: 'Surakarta',
    description: 'Produsen batik tulis, penjualan grosir dan eceran.',
    issuerWallet: wallet('0x976EA74026E726554dB657fA54763abd0C3a0aa9'),
    profitSharingRatio: 20,
    pricePerUnit: 250_000n,
    maxSupply: 4_000n,
    dailyRevenue: 3_100_000,
    volatility: 0.2,
    qrisShare: 0.45,
  },
]

const INVESTOR_SEEDS: InvestorSeed[] = [
  { wallet: wallet('0x90F79bf6EB2c4f870365E785982E1f101E93b906'), issuerId: 'UMKM-001', units: 50n },
  { wallet: wallet('0x9965507D1a55bcC2695C58ba16FB37d819B0A4dc'), issuerId: 'UMKM-002', units: 120n },
  { wallet: wallet('0x14dC79964da2C08b23698B3D3cc7Ca32193d9955'), issuerId: 'UMKM-003', units: 8n },
  { wallet: wallet('0x90F79bf6EB2c4f870365E785982E1f101E93b906'), issuerId: 'UMKM-002', units: 40n },
]

/**
 * Deterministic pseudo-random in [0, 1). Seeded per issuer and day so re-running the seed
 * against a fresh database reproduces exactly the same numbers.
 */
function noise(seed: string): number {
  let hash: number = FNV_OFFSET_BASIS
  for (let index = 0; index < seed.length; index += 1) {
    hash ^= seed.charCodeAt(index)
    hash = Math.imul(hash, FNV_PRIME)
  }
  return ((hash >>> 0) % NOISE_BUCKETS) / NOISE_BUCKETS
}

function isoWeekStart(date: Date): Date {
  const weekday = date.getUTCDay() === SUNDAY ? DAYS_PER_WEEK : date.getUTCDay()
  return new Date(date.getTime() - (weekday - 1) * MS_PER_DAY)
}

function isoDate(date: Date): string {
  return date.toISOString().slice(0, ISO_DATE_LENGTH)
}

/** Monday of each of the last `WEEKS_OF_HISTORY` complete weeks, oldest first. */
function recentWeekStarts(): Date[] {
  const thisMonday = isoWeekStart(new Date())
  return Array.from(
    { length: WEEKS_OF_HISTORY },
    (_unused, index) =>
      new Date(thisMonday.getTime() - (WEEKS_OF_HISTORY - index) * DAYS_PER_WEEK * MS_PER_DAY),
  )
}

function dailyRevenueOf(issuer: IssuerSeed, day: Date): number {
  const swing =
    (noise(`${issuer.issuerId}:${isoDate(day)}`) - NOISE_MIDPOINT) * NOISE_RANGE * issuer.volatility
  const isWeekend = day.getUTCDay() === SUNDAY || day.getUTCDay() === SATURDAY
  const raw = issuer.dailyRevenue * (1 + swing) * (isWeekend ? WEEKEND_LIFT : 1)
  return Math.round(raw / RUPIAH_ROUNDING) * RUPIAH_ROUNDING
}

async function upsertAccount(wallet: string, role: 'investor' | 'issuer' | 'admin'): Promise<bigint> {
  const database = getDb()
  await database
    .insert(accounts)
    .values({ walletAddress: wallet, role, walletVerifiedAt: new Date() })
    .onConflictDoNothing({ target: accounts.walletAddress })

  const [row] = await database
    .select({ id: accounts.id })
    .from(accounts)
    .where(eq(accounts.walletAddress, wallet))
    .limit(1)

  if (row === undefined) throw new Error(`account_seed_failed:${wallet}`)
  return row.id
}

async function upsertIssuer(seed: IssuerSeed): Promise<bigint> {
  const database = getDb()
  const accountId = await upsertAccount(seed.issuerWallet, 'issuer')

  await database
    .insert(issuers)
    .values({
      issuerId: seed.issuerId,
      accountId,
      issuerWallet: seed.issuerWallet,
      businessName: seed.businessName,
      category: seed.category,
      province: seed.province,
      city: seed.city,
      description: seed.description,
      profitSharingRatio: seed.profitSharingRatio,
      pricePerUnit: seed.pricePerUnit,
      maxSupply: seed.maxSupply,
    })
    .onConflictDoNothing({ target: issuers.issuerId })

  const [row] = await database
    .select({ id: issuers.id })
    .from(issuers)
    .where(eq(issuers.issuerId, seed.issuerId))
    .limit(1)

  if (row === undefined) throw new Error(`issuer_seed_failed:${seed.issuerId}`)
  return row.id
}

interface WeekTotals {
  periodId: bigint
  periodCode: string
  qrisRevenue: bigint
  startDate: string
}

async function seedQrisWeek(
  issuerRowId: bigint,
  seed: IssuerSeed,
  monday: Date,
): Promise<WeekTotals | null> {
  const database = getDb()
  const startDate = isoDate(monday)

  const [period] = await database
    .select({ id: periods.id, code: periods.code })
    .from(periods)
    .where(eq(periods.startDate, startDate))
    .limit(1)

  if (period === undefined) return null

  let qrisRevenue = 0n
  const rows = []

  for (let offset = 0; offset < DAYS_PER_WEEK; offset += 1) {
    const day = new Date(monday.getTime() + offset * MS_PER_DAY)
    const dayTotal = dailyRevenueOf(seed, day)
    const qrisTotal = Math.round((dayTotal * seed.qrisShare) / RUPIAH_ROUNDING) * RUPIAH_ROUNDING

    // Split the day into a few transactions so the daily aggregation in H1 has something to chew on.
    let remaining = qrisTotal
    for (let slot = 0; slot < TXN_PER_DAY; slot += 1) {
      const last = slot === TXN_PER_DAY - 1
      const amount = last ? remaining : Math.round(qrisTotal / TXN_PER_DAY / RUPIAH_ROUNDING) * RUPIAH_ROUNDING
      if (amount <= 0) continue
      remaining -= amount

      const occurredAt = new Date(
        day.getTime() + (SALES_HOUR + slot * HOURS_BETWEEN_SLOTS) * MS_PER_HOUR,
      )
      rows.push({
        issuerId: issuerRowId,
        occurredAt,
        amount: BigInt(amount),
        externalRef: `QRIS-${seed.issuerId}-${isoDate(day)}-${String(slot)}`,
      })
      qrisRevenue += BigInt(amount)
    }
  }

  if (rows.length > 0) {
    await database
      .insert(qrisTransactions)
      .values(rows)
      .onConflictDoNothing({ target: qrisTransactions.externalRef })
  }

  return { periodId: period.id, periodCode: period.code, qrisRevenue, startDate }
}

async function seedReport(
  issuerRowId: bigint,
  seed: IssuerSeed,
  week: WeekTotals,
  isLatest: boolean,
): Promise<void> {
  const database = getDb()

  const existing = await database
    .select({ id: financialReports.id })
    .from(financialReports)
    .where(
      and(
        eq(financialReports.issuerId, issuerRowId),
        eq(financialReports.periodId, week.periodId),
      ),
    )
    .limit(1)

  if (existing.length > 0) return

  // The issuer reports total turnover; QRIS is only the digital slice of it.
  const digitalRevenue = week.qrisRevenue
  const totalRevenue = BigInt(
    Math.round(Number(week.qrisRevenue) / seed.qrisShare / RUPIAH_ROUNDING) * RUPIAH_ROUNDING,
  )
  const cashRevenue = totalRevenue - digitalRevenue

  await database.insert(financialReports).values({
    issuerId: issuerRowId,
    periodId: week.periodId,
    totalRevenue,
    cashRevenue,
    digitalRevenue,
    notes: `Laporan mingguan ${seed.businessName} periode ${week.periodCode}.`,
    // The newest week is left for the review agent to pick up; older weeks are already approved
    // so the distribution graph has an approved report to work from.
    status: isLatest ? 'submitted' : 'approved',
    qrisRevenue: isLatest ? null : week.qrisRevenue,
    submittedAt: new Date(),
    reviewedAt: isLatest ? null : new Date(),
  })
}

async function seedPurchases(issuerRowIds: Map<string, bigint>): Promise<number> {
  const database = getDb()
  let created = 0

  for (const [index, investor] of INVESTOR_SEEDS.entries()) {
    const issuerRowId = issuerRowIds.get(investor.issuerId)
    const seed = ISSUER_SEEDS.find((entry) => entry.issuerId === investor.issuerId)
    if (issuerRowId === undefined || seed === undefined) continue

    const accountId = await upsertAccount(investor.wallet, 'investor')
    const paidAmount = investor.units * seed.pricePerUnit

    const [row] = await database
      .insert(purchases)
      .values({
        accountId,
        issuerId: issuerRowId,
        paymentSource: `QRIS-BUY-${investor.issuerId}-${String(index)}`,
        paidAmount,
        pricePerUnit: seed.pricePerUnit,
        units: investor.units,
        changeAmount: 0n,
        priceVersion: 'v1.0',
        holderAddress: investor.wallet,
        // 'paid' means payment cleared but tokens are not minted yet — exactly the state the
        // purchase-mint worker job expects.
        status: 'paid',
        paidAt: new Date(),
      })
      .onConflictDoNothing({ target: purchases.paymentSource })
      .returning({ id: purchases.id })

    if (row !== undefined) created += 1
  }

  return created
}

async function main(): Promise<void> {
  const database = getDb()
  const openLatest = process.argv.includes('--open-latest')

  const periodCount = await database.select({ code: periods.code }).from(periods).limit(1)
  if (periodCount.length === 0) {
    throw new Error('periods table is empty — run `pnpm db:seed` first')
  }

  await upsertAccount(ADMIN_WALLET, 'admin')

  const weeks = recentWeekStarts()
  const issuerRowIds = new Map<string, bigint>()
  const openPeriods = new Set<string>()
  let qrisWeeks = 0
  let reports = 0

  for (const seed of ISSUER_SEEDS) {
    const issuerRowId = await upsertIssuer(seed)
    issuerRowIds.set(seed.issuerId, issuerRowId)

    for (const [index, monday] of weeks.entries()) {
      const week = await seedQrisWeek(issuerRowId, seed, monday)
      if (week === null) continue
      qrisWeeks += 1

      const isLatest = index === weeks.length - 1
      if (openLatest && isLatest) {
        openPeriods.add(week.periodCode)
        continue
      }

      await seedReport(issuerRowId, seed, week, isLatest)
      reports += 1
    }
  }

  const purchaseCount = await seedPurchases(issuerRowIds)

  const txCount = await database
    .select({ id: qrisTransactions.id })
    .from(qrisTransactions)
    .where(
      inArray(
        qrisTransactions.issuerId,
        [...issuerRowIds.values()],
      ),
    )

  process.stdout.write(
    `${JSON.stringify(
      {
        issuers: ISSUER_SEEDS.length,
        weeks: qrisWeeks,
        qrisTransactions: txCount.length,
        reports,
        newPurchases: purchaseCount,
        periodRange: `${isoDate(weeks[0] ?? new Date())} .. ${isoDate(weeks[weeks.length - 1] ?? new Date())}`,
        openPeriods: [...openPeriods],
      },
      null,
      JSON_INDENT,
    )}\n`,
  )
}

try {
  await main()
} catch (cause) {
  process.stderr.write(`${cause instanceof Error ? cause.stack ?? cause.message : String(cause)}\n`)
  process.exitCode = 1
} finally {
  await closeDb()
}
