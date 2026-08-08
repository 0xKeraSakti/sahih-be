import type { OpenAPIHono } from '@hono/zod-openapi'

import { z } from '@hono/zod-openapi'

import type { ApiEnv } from '../middleware/index.js'

import {
  ACCOUNT_ROLES,
  AGENT_GRAPH_NAMES,
  AGENT_RUN_STATUSES,
  BigIntString,
  DateRangeQuery,
  ErrorResponse,
  EvmAddress,
  IsoTimestamp,
  KYC_STATUSES,
  MoneyString,
  paginatedOf,
  PaginationQuery,
  PURCHASE_STATUSES,
  REPORT_STATUSES,
} from './primitives.js'
import {
  AccountRoleResponse,
  AdminIssuerItem,
  AdminPurchaseItem,
  AdminReportItem,
  AgentRunDetail,
  AgentRunItem,
  ConfirmPaymentResponse,
  CreateIssuerBody,
  CreateIssuerResponse,
  DistributionReceivedItem,
  EnqueuedResponse,
  HealthResponse,
  HoldingsResponse,
  InvestorProfile,
  IssuerActiveResponse,
  IssuerAttestations,
  IssuerDistributionItem,
  IssuerEnqueuedResponse,
  IssuerHoldersResponse,
  IssuerPerformance,
  IssuerProfile,
  IssuerProfileBody,
  IssuerProfileUpdated,
  IssuerSelf,
  KycStatusResponse,
  LogoutResponse,
  NonceResponse,
  PaymentWebhookResponse,
  PlatformStats,
  PortfolioSummary,
  PublicIssuerItem,
  PurchaseBody,
  PurchaseCreated,
  PurchaseDetail,
  PurchaseListItem,
  PurchasePausedResponse,
  PurchaseQuote,
  QrisDailyResponse,
  ReportAttachment,
  ReportBody,
  ReportDetail,
  ReportListItem,
  ReportMutationResult,
  ScoreHistoryResponse,
  SessionResponse,
  VerifyResponse,
} from './schemas.js'

const SESSION_COOKIE_SCHEME = 'sessionCookie'
const BEARER_SCHEME = 'bearerAuth'
const JSON_CONTENT = 'application/json'

const TAG_AUTH = 'Auth'
const TAG_PUBLIC = 'Public'
const TAG_INVESTOR = 'Investor'
const TAG_ISSUER = 'Issuer Portal'
const TAG_ADMIN = 'Admin'
const TAG_WEBHOOK = 'Webhooks'

const NOT_ADMIN = 'Bukan role admin.'
const NOT_ISSUER = 'Bukan role issuer, atau scope issuer tidak terselesaikan.'
const NO_SESSION = 'Sesi tidak ada atau kadaluarsa.'
const WALLET_UNVERIFIED = 'Sesi ada tapi wallet belum terverifikasi.'
const ISSUER_NOT_FOUND = 'Issuer tidak ditemukan.'
const REPORT_NOT_FOUND = 'Laporan tidak ditemukan atau bukan milik issuer ini.'
const INVALID_BODY = 'Body request tidak sesuai skema.'
const CONFLICT_STATE = 'Kondisi resource tidak mengizinkan aksi ini.'
const JOB_ENQUEUED = 'Job masuk antrean.'

function jsonBody<TSchema extends z.ZodTypeAny>(schema: TSchema, description: string) {
  return { description, content: { [JSON_CONTENT]: { schema } } }
}

function errorBody(description: string) {
  return { description, content: { [JSON_CONTENT]: { schema: ErrorResponse } } }
}

const sessionSecurity: Record<string, string[]>[] = [
  { [SESSION_COOKIE_SCHEME]: [] },
  { [BEARER_SCHEME]: [] },
]

const IssuerIdQuery = z.string().optional().openapi({ example: 'UMKM-001' })
const IssuerIdParam = z.object({ issuerId: z.string().openapi({ example: 'UMKM-001' }) })
const ReportIdParam = z.object({ reportId: BigIntString })
const AttachmentIdParam = z.object({ attachmentId: BigIntString })
const AccountIdParam = z.object({ accountId: BigIntString })

export function registerOpenApiPaths(app: OpenAPIHono<ApiEnv>): void {
  const registry = app.openAPIRegistry

  registry.registerComponent('securitySchemes', SESSION_COOKIE_SCHEME, {
    type: 'apiKey',
    in: 'cookie',
    name: 'sahih_session',
    description: 'Cookie sesi httpOnly yang diset oleh POST /auth/verify.',
  })

  registry.registerComponent('securitySchemes', BEARER_SCHEME, {
    type: 'http',
    scheme: 'bearer',
    description: 'Alternatif dari cookie: Authorization: Bearer <token sesi>.',
  })

  registry.registerPath({
    method: 'get',
    path: '/health',
    tags: [TAG_PUBLIC],
    summary: 'Health check dan versi kontrak API',
    description:
      'apiVersion dipakai FE untuk mendeteksi spec yang sudah basi terhadap server yang sedang jalan.',
    responses: { 200: jsonBody(HealthResponse, 'Server hidup.') },
  })

  registry.registerPath({
    method: 'get',
    path: '/auth/nonce',
    tags: [TAG_AUTH],
    summary: 'Meminta nonce dan pesan SIWE',
    request: { query: z.object({ address: EvmAddress }) },
    responses: {
      200: jsonBody(NonceResponse, 'Nonce dan pesan siap tanda tangan.'),
      400: errorBody('Alamat tidak valid.'),
      429: errorBody('Terlalu banyak permintaan.'),
    },
  })

  registry.registerPath({
    method: 'post',
    path: '/auth/verify',
    tags: [TAG_AUTH],
    summary: 'Menukar pesan SIWE bertanda tangan dengan sesi',
    description: 'Sukses menyetel cookie httpOnly sahih_session sekaligus mengembalikan token.',
    request: {
      body: jsonBody(
        z.object({ message: z.string(), signature: z.string().regex(/^0x[a-fA-F0-9]+$/) }),
        'Pesan SIWE dan signature-nya.',
      ),
    },
    responses: {
      200: jsonBody(VerifyResponse, 'Sesi dibuat.'),
      400: errorBody('Nonce, domain, chainId, atau signature tidak sah.'),
      422: errorBody(INVALID_BODY),
      429: errorBody('Terlalu banyak permintaan.'),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/auth/session',
    tags: [TAG_AUTH],
    summary: 'Identitas sesi saat ini',
    description: 'walletVerifiedAt berupa ISO string, sama seperti timestamp lain di API ini.',
    security: sessionSecurity,
    responses: {
      200: jsonBody(SessionResponse, 'Identitas sesi.'),
      401: errorBody(NO_SESSION),
    },
  })

  registry.registerPath({
    method: 'post',
    path: '/auth/logout',
    tags: [TAG_AUTH],
    summary: 'Mencabut sesi dan menghapus cookie',
    security: sessionSecurity,
    responses: {
      200: jsonBody(LogoutResponse, 'Sesi dicabut.'),
      401: errorBody(NO_SESSION),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/stats',
    tags: [TAG_PUBLIC],
    summary: 'Statistik agregat platform',
    responses: { 200: jsonBody(PlatformStats, 'Statistik platform.') },
  })

  registry.registerPath({
    method: 'get',
    path: '/issuers',
    tags: [TAG_PUBLIC],
    summary: 'Daftar issuer publik',
    request: {
      query: PaginationQuery.extend({
        status: z.enum(['active', 'inactive']).optional(),
        category: z.string().optional(),
      }),
    },
    responses: { 200: jsonBody(paginatedOf(PublicIssuerItem), 'Daftar issuer.') },
  })

  registry.registerPath({
    method: 'get',
    path: '/issuers/{issuerId}',
    tags: [TAG_PUBLIC],
    summary: 'Profil satu issuer',
    description:
      'onChainTerms dan remainingSupply bernilai null kalau kontrak belum di-deploy atau RPC tidak bisa dihubungi; data indexer tetap dikembalikan.',
    request: { params: IssuerIdParam },
    responses: {
      200: jsonBody(IssuerProfile, 'Profil issuer.'),
      404: errorBody(ISSUER_NOT_FOUND),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/issuers/{issuerId}/performance',
    tags: [TAG_PUBLIC],
    summary: 'Deret skor, omzet, dan distribusi issuer',
    request: { params: IssuerIdParam, query: DateRangeQuery },
    responses: {
      200: jsonBody(IssuerPerformance, 'Deret performa.'),
      404: errorBody(ISSUER_NOT_FOUND),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/issuers/{issuerId}/attestations',
    tags: [TAG_PUBLIC],
    summary: 'Daftar attestation on-chain issuer',
    request: { params: IssuerIdParam },
    responses: {
      200: jsonBody(IssuerAttestations, 'Daftar attestation.'),
      404: errorBody(ISSUER_NOT_FOUND),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/me/portfolio',
    tags: [TAG_INVESTOR],
    summary: 'Ringkasan portofolio investor',
    security: sessionSecurity,
    responses: {
      200: jsonBody(PortfolioSummary, 'Ringkasan portofolio.'),
      401: errorBody(NO_SESSION),
      403: errorBody(WALLET_UNVERIFIED),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/me/holdings',
    tags: [TAG_INVESTOR],
    summary: 'Kepemilikan token per issuer',
    security: sessionSecurity,
    responses: {
      200: jsonBody(HoldingsResponse, 'Daftar kepemilikan.'),
      401: errorBody(NO_SESSION),
      403: errorBody(WALLET_UNVERIFIED),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/me/distributions',
    tags: [TAG_INVESTOR],
    summary: 'Bagi hasil yang pernah diterima',
    security: sessionSecurity,
    request: { query: PaginationQuery },
    responses: {
      200: jsonBody(paginatedOf(DistributionReceivedItem), 'Daftar bagi hasil.'),
      401: errorBody(NO_SESSION),
      403: errorBody(WALLET_UNVERIFIED),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/me/purchases',
    tags: [TAG_INVESTOR],
    summary: 'Riwayat pembelian investor',
    security: sessionSecurity,
    request: { query: PaginationQuery },
    responses: {
      200: jsonBody(paginatedOf(PurchaseListItem), 'Riwayat pembelian.'),
      401: errorBody(NO_SESSION),
      403: errorBody(WALLET_UNVERIFIED),
    },
  })

  registry.registerPath({
    method: 'put',
    path: '/me/profile',
    tags: [TAG_INVESTOR],
    summary: 'Memperbarui nama tampilan investor',
    security: sessionSecurity,
    request: {
      body: jsonBody(z.object({ displayName: z.string().nullable() }), 'Nama tampilan baru.'),
    },
    responses: {
      200: jsonBody(InvestorProfile, 'Profil terbaru.'),
      401: errorBody(NO_SESSION),
      422: errorBody(INVALID_BODY),
    },
  })

  registry.registerPath({
    method: 'post',
    path: '/purchases/quote',
    tags: [TAG_INVESTOR],
    summary: 'Menghitung unit yang didapat dari sebuah nominal',
    description: 'Tidak membuat order. totalPrice adalah units * pricePerUnit.',
    security: sessionSecurity,
    request: { body: jsonBody(PurchaseBody, 'Issuer dan nominal yang dibayar.') },
    responses: {
      200: jsonBody(PurchaseQuote, 'Hasil perhitungan.'),
      401: errorBody(NO_SESSION),
      409: errorBody('Token belum di-deploy atau harga belum diset.'),
      422: errorBody(INVALID_BODY),
    },
  })

  registry.registerPath({
    method: 'post',
    path: '/purchases',
    tags: [TAG_INVESTOR],
    summary: 'Membuat order pembelian',
    security: sessionSecurity,
    request: { body: jsonBody(PurchaseBody, 'Issuer dan nominal yang dibayar.') },
    responses: {
      201: jsonBody(PurchaseCreated, 'Order dibuat, menunggu pembayaran.'),
      401: errorBody(NO_SESSION),
      409: errorBody('Issuer nonaktif, pembelian dijeda, atau token belum di-deploy.'),
      422: errorBody('Nominal belum cukup untuk satu unit.'),
      429: errorBody('Terlalu banyak permintaan.'),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/purchases/{purchaseId}',
    tags: [TAG_INVESTOR],
    summary: 'Detail satu order milik investor',
    security: sessionSecurity,
    request: { params: z.object({ purchaseId: BigIntString }) },
    responses: {
      200: jsonBody(PurchaseDetail, 'Detail order.'),
      401: errorBody(NO_SESSION),
      404: errorBody('Order tidak ditemukan atau bukan milikmu.'),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/issuer/me',
    tags: [TAG_ISSUER],
    summary: 'Data issuer yang sedang login',
    security: sessionSecurity,
    responses: {
      200: jsonBody(IssuerSelf, 'Data issuer.'),
      401: errorBody(NO_SESSION),
      403: errorBody(NOT_ISSUER),
    },
  })

  registry.registerPath({
    method: 'put',
    path: '/issuer/me/profile',
    tags: [TAG_ISSUER],
    summary: 'Memperbarui profil issuer',
    security: sessionSecurity,
    request: { body: jsonBody(IssuerProfileBody, 'Field yang ingin diubah.') },
    responses: {
      200: jsonBody(IssuerProfileUpdated, 'Profil terbaru.'),
      401: errorBody(NO_SESSION),
      403: errorBody(NOT_ISSUER),
      422: errorBody(INVALID_BODY),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/issuer/me/transactions',
    tags: [TAG_ISSUER],
    summary: 'Rekap QRIS harian',
    security: sessionSecurity,
    request: { query: DateRangeQuery },
    responses: {
      200: jsonBody(QrisDailyResponse, 'Rekap harian.'),
      401: errorBody(NO_SESSION),
      403: errorBody(NOT_ISSUER),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/issuer/me/score',
    tags: [TAG_ISSUER],
    summary: 'Riwayat skor issuer',
    security: sessionSecurity,
    request: { query: DateRangeQuery },
    responses: {
      200: jsonBody(ScoreHistoryResponse, 'Riwayat skor.'),
      401: errorBody(NO_SESSION),
      403: errorBody(NOT_ISSUER),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/issuer/me/distributions',
    tags: [TAG_ISSUER],
    summary: 'Riwayat distribusi bagi hasil issuer',
    security: sessionSecurity,
    request: { query: PaginationQuery },
    responses: {
      200: jsonBody(paginatedOf(IssuerDistributionItem), 'Riwayat distribusi.'),
      401: errorBody(NO_SESSION),
      403: errorBody(NOT_ISSUER),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/issuer/me/holders',
    tags: [TAG_ISSUER],
    summary: 'Daftar investor pemegang token issuer yang sedang login',
    description:
      'Hanya memuat holder dengan saldo di atas nol, diurutkan saldo menurun dengan holderAddress menaik sebagai tie-break. Isinya mengikuti blok yang sudah final, jadi pembeli yang baru mint bisa belum muncul. Tidak memuat displayName maupun accountId investor.',
    security: sessionSecurity,
    request: { query: PaginationQuery },
    responses: {
      200: jsonBody(IssuerHoldersResponse, 'Daftar holder beserta ringkasannya.'),
      401: errorBody(NO_SESSION),
      403: errorBody(NOT_ISSUER),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/issuer/me/reports',
    tags: [TAG_ISSUER],
    summary: 'Daftar laporan keuangan issuer',
    security: sessionSecurity,
    request: { query: PaginationQuery },
    responses: {
      200: jsonBody(paginatedOf(ReportListItem), 'Daftar laporan.'),
      401: errorBody(NO_SESSION),
      403: errorBody(NOT_ISSUER),
    },
  })

  registry.registerPath({
    method: 'post',
    path: '/issuer/me/reports',
    tags: [TAG_ISSUER],
    summary: 'Mengirim laporan keuangan periode',
    description: 'asDraft true melewati pemeriksaan periode selesai.',
    security: sessionSecurity,
    request: { body: jsonBody(ReportBody, 'Isi laporan.') },
    responses: {
      201: jsonBody(ReportMutationResult, 'Laporan tersimpan.'),
      401: errorBody(NO_SESSION),
      403: errorBody(NOT_ISSUER),
      404: errorBody('Periode tidak ada di tabel periods.'),
      409: errorBody('Sudah ada laporan aktif untuk periode ini.'),
      422: errorBody('Rincian omzet tidak berjumlah sama dengan total, atau periode belum selesai.'),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/issuer/me/reports/{reportId}',
    tags: [TAG_ISSUER],
    summary: 'Detail laporan beserta alasan keputusan agent',
    description:
      'Blok review berisi keputusan agent terbaru untuk periode laporan ini, bernilai null kalau agent belum pernah menjalankannya. Perhatikan dryRun: kalau true, keputusan approved tidak punya bukti on-chain.',
    security: sessionSecurity,
    request: { params: ReportIdParam },
    responses: {
      200: jsonBody(ReportDetail, 'Detail laporan.'),
      401: errorBody(NO_SESSION),
      404: errorBody(REPORT_NOT_FOUND),
    },
  })

  registry.registerPath({
    method: 'put',
    path: '/issuer/me/reports/{reportId}',
    tags: [TAG_ISSUER],
    summary: 'Mengubah laporan draft atau yang ditolak',
    security: sessionSecurity,
    request: { params: ReportIdParam, body: jsonBody(ReportBody, 'Isi laporan baru.') },
    responses: {
      200: jsonBody(ReportMutationResult, 'Laporan diperbarui.'),
      401: errorBody(NO_SESSION),
      404: errorBody(REPORT_NOT_FOUND),
      409: errorBody('Hanya draft dan rejected yang bisa diubah.'),
      422: errorBody(INVALID_BODY),
    },
  })

  registry.registerPath({
    method: 'post',
    path: '/issuer/me/reports/{reportId}/submit',
    tags: [TAG_ISSUER],
    summary: 'Mempromosikan draft menjadi submitted',
    security: sessionSecurity,
    request: { params: ReportIdParam },
    responses: {
      200: jsonBody(ReportMutationResult, 'Laporan disubmit.'),
      401: errorBody(NO_SESSION),
      404: errorBody(REPORT_NOT_FOUND),
      409: errorBody('Hanya draft yang bisa disubmit.'),
      422: errorBody('Periode belum selesai.'),
    },
  })

  registry.registerPath({
    method: 'delete',
    path: '/issuer/me/reports/{reportId}',
    tags: [TAG_ISSUER],
    summary: 'Menghapus laporan draft',
    security: sessionSecurity,
    request: { params: ReportIdParam },
    responses: {
      204: { description: 'Laporan dihapus.' },
      401: errorBody(NO_SESSION),
      404: errorBody(REPORT_NOT_FOUND),
      409: errorBody('Hanya draft yang bisa dihapus.'),
    },
  })

  registry.registerPath({
    method: 'post',
    path: '/issuer/me/reports/attachments',
    tags: [TAG_ISSUER],
    summary: 'Mengunggah lampiran laporan',
    description:
      'multipart/form-data dengan field "file". Tipe berkas diperiksa dari magic bytes isinya, bukan dari nama atau Content-Type kiriman.',
    security: sessionSecurity,
    request: {
      body: {
        description: 'Berkas lampiran.',
        content: {
          'multipart/form-data': {
            schema: z.object({ file: z.string().openapi({ format: 'binary' }) }),
          },
        },
      },
    },
    responses: {
      201: jsonBody(ReportAttachment, 'Lampiran tersimpan dan belum terikat ke laporan.'),
      400: errorBody('Berkas kosong atau tipenya tidak didukung.'),
      401: errorBody(NO_SESSION),
      413: errorBody('Ukuran berkas melebihi MAX_UPLOAD_BYTES.'),
      422: errorBody('Field file tidak ada di form.'),
    },
  })

  registry.registerPath({
    method: 'delete',
    path: '/issuer/me/reports/attachments/{attachmentId}',
    tags: [TAG_ISSUER],
    summary: 'Menghapus lampiran yang belum terikat laporan',
    security: sessionSecurity,
    request: { params: AttachmentIdParam },
    responses: {
      204: { description: 'Lampiran dihapus.' },
      401: errorBody(NO_SESSION),
      404: errorBody('Lampiran tidak ada, bukan milikmu, atau sudah terikat ke laporan.'),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/issuer/me/reports/attachments/{attachmentId}/download',
    tags: [TAG_ISSUER],
    summary: 'Mengunduh berkas lampiran laporan',
    description:
      'Mengembalikan byte berkas mentah, bukan JSON. Dikirim sebagai inline supaya FE bisa menampilkan PDF di viewer dalam halaman. Lampiran yang tidak ada dan lampiran milik issuer lain sama-sama dijawab 404 attachment_not_found, supaya keberadaan ID tidak bocor.',
    security: sessionSecurity,
    request: { params: AttachmentIdParam },
    responses: {
      200: {
        description: 'Byte berkas.',
        headers: z.object({
          'Content-Disposition': z
            .string()
            .openapi({ example: 'inline; filename="laporan-w32.pdf"' }),
          'Cache-Control': z.string().openapi({ example: 'private, max-age=300' }),
          'X-Content-Type-Options': z.string().openapi({ example: 'nosniff' }),
        }),
        content: {
          'application/pdf': { schema: z.string().openapi({ format: 'binary' }) },
          'image/jpeg': { schema: z.string().openapi({ format: 'binary' }) },
          'image/png': { schema: z.string().openapi({ format: 'binary' }) },
        },
      },
      401: errorBody(NO_SESSION),
      403: errorBody(NOT_ISSUER),
      404: errorBody('Lampiran tidak ada atau bukan milik issuer ini.'),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/internal/reports',
    tags: [TAG_ADMIN],
    summary: 'Daftar laporan lintas issuer',
    security: sessionSecurity,
    request: {
      query: PaginationQuery.extend({
        status: z.enum(REPORT_STATUSES).optional(),
        issuerId: IssuerIdQuery,
      }),
    },
    responses: {
      200: jsonBody(paginatedOf(AdminReportItem), 'Daftar laporan.'),
      403: errorBody(NOT_ADMIN),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/internal/purchases',
    tags: [TAG_ADMIN],
    summary: 'Daftar order pembelian lintas issuer',
    description:
      'txHash di-join dari onchain_transactions lewat purchases.tx_id, null kalau belum ada.',
    security: sessionSecurity,
    request: {
      query: PaginationQuery.extend({
        status: z.enum(PURCHASE_STATUSES).optional(),
        issuerId: IssuerIdQuery,
      }),
    },
    responses: {
      200: jsonBody(paginatedOf(AdminPurchaseItem), 'Daftar order.'),
      403: errorBody(NOT_ADMIN),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/internal/issuers',
    tags: [TAG_ADMIN],
    summary: 'Daftar issuer termasuk yang belum di-deploy',
    security: sessionSecurity,
    request: {
      query: PaginationQuery.extend({
        deployed: z
          .enum(['true', 'false'])
          .optional()
          .openapi({ description: 'Memfilter contract_address IS NOT NULL.' }),
        active: z.enum(['true', 'false']).optional(),
      }),
    },
    responses: {
      200: jsonBody(paginatedOf(AdminIssuerItem), 'Daftar issuer.'),
      403: errorBody(NOT_ADMIN),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/internal/agent/runs',
    tags: [TAG_ADMIN],
    summary: 'Daftar run agent',
    description: 'gateSummary dihitung dari gate_verdict.checks pada tool call yang punya verdict.',
    security: sessionSecurity,
    request: {
      query: PaginationQuery.extend({
        graphName: z.enum(AGENT_GRAPH_NAMES).optional(),
        status: z.enum(AGENT_RUN_STATUSES).optional(),
        issuerId: IssuerIdQuery,
      }),
    },
    responses: {
      200: jsonBody(paginatedOf(AgentRunItem), 'Daftar run.'),
      403: errorBody(NOT_ADMIN),
    },
  })

  registry.registerPath({
    method: 'get',
    path: '/internal/agent/runs/{runId}',
    tags: [TAG_ADMIN],
    summary: 'Detail satu run beserta seluruh jejak tool',
    description:
      'args, result, dan gateVerdict diteruskan apa adanya dari kolom jsonb dengan nominal berupa string. Jangan mem-parse ulang ke number.',
    security: sessionSecurity,
    request: { params: z.object({ runId: BigIntString }) },
    responses: {
      200: jsonBody(AgentRunDetail, 'Detail run.'),
      403: errorBody(NOT_ADMIN),
      404: errorBody('Run tidak ditemukan.'),
    },
  })

  registry.registerPath({
    method: 'post',
    path: '/internal/agent/review/{reportId}',
    tags: [TAG_ADMIN],
    summary: 'Mengantrikan review laporan oleh agent',
    security: sessionSecurity,
    request: { params: ReportIdParam },
    responses: {
      202: jsonBody(EnqueuedResponse, JOB_ENQUEUED),
      400: errorBody('reportId bukan angka.'),
      403: errorBody(NOT_ADMIN),
    },
  })

  registry.registerPath({
    method: 'post',
    path: '/internal/agent/distribute',
    tags: [TAG_ADMIN],
    summary: 'Mengantrikan distribusi bagi hasil satu periode',
    security: sessionSecurity,
    request: {
      body: jsonBody(
        z.object({ issuerId: z.string(), periodCode: z.string() }),
        'Issuer dan periode yang akan didistribusikan.',
      ),
    },
    responses: {
      202: jsonBody(EnqueuedResponse, JOB_ENQUEUED),
      403: errorBody(NOT_ADMIN),
      422: errorBody(INVALID_BODY),
    },
  })

  registry.registerPath({
    method: 'post',
    path: '/internal/purchases/{purchaseId}/confirm-payment',
    tags: [TAG_ADMIN],
    summary: 'Konfirmasi pembayaran manual',
    description:
      'Tetap ada berdampingan dengan webhook: berguna untuk demo dan pemulihan kalau webhook provider gagal terkirim.',
    security: sessionSecurity,
    request: { params: z.object({ purchaseId: BigIntString }) },
    responses: {
      202: jsonBody(ConfirmPaymentResponse, 'Order ditandai paid dan mint diantrikan.'),
      403: errorBody(NOT_ADMIN),
      404: errorBody('Order tidak ditemukan.'),
      409: errorBody('Hanya order pending yang bisa dikonfirmasi.'),
    },
  })

  registry.registerPath({
    method: 'post',
    path: '/internal/issuers',
    tags: [TAG_ADMIN],
    summary: 'Mendaftarkan issuer baru',
    security: sessionSecurity,
    request: { body: jsonBody(CreateIssuerBody, 'Data issuer.') },
    responses: {
      201: jsonBody(CreateIssuerResponse, 'Issuer dibuat.'),
      403: errorBody(NOT_ADMIN),
      409: errorBody('issuerId sudah terdaftar.'),
      422: errorBody(INVALID_BODY),
    },
  })

  registry.registerPath({
    method: 'post',
    path: '/internal/issuers/{issuerId}/deploy',
    tags: [TAG_ADMIN],
    summary: 'Mengantrikan deploy kontrak token issuer',
    security: sessionSecurity,
    request: {
      params: IssuerIdParam,
      body: jsonBody(
        z.object({ tokenName: z.string(), tokenSymbol: z.string() }),
        'Nama dan simbol token.',
      ),
    },
    responses: {
      202: jsonBody(IssuerEnqueuedResponse, JOB_ENQUEUED),
      403: errorBody(NOT_ADMIN),
      404: errorBody(ISSUER_NOT_FOUND),
      409: errorBody('Token sudah di-deploy, atau pricePerUnit dan maxSupply belum terisi.'),
    },
  })

  registry.registerPath({
    method: 'post',
    path: '/internal/issuers/{issuerId}/purchase-paused',
    tags: [TAG_ADMIN],
    summary: 'Menjeda atau melanjutkan pembelian token issuer',
    security: sessionSecurity,
    request: {
      params: IssuerIdParam,
      body: jsonBody(z.object({ paused: z.boolean() }), 'Status jeda.'),
    },
    responses: {
      202: jsonBody(PurchasePausedResponse, JOB_ENQUEUED),
      403: errorBody(NOT_ADMIN),
      404: errorBody(ISSUER_NOT_FOUND),
      409: errorBody('Token issuer belum di-deploy.'),
    },
  })

  registry.registerPath({
    method: 'post',
    path: '/internal/issuers/{issuerId}/active',
    tags: [TAG_ADMIN],
    summary: 'Mengaktifkan atau menonaktifkan issuer',
    security: sessionSecurity,
    request: {
      params: IssuerIdParam,
      body: jsonBody(z.object({ isActive: z.boolean() }), 'Status aktif.'),
    },
    responses: {
      200: jsonBody(IssuerActiveResponse, 'Status issuer terbaru.'),
      403: errorBody(NOT_ADMIN),
      404: errorBody(ISSUER_NOT_FOUND),
    },
  })

  registry.registerPath({
    method: 'post',
    path: '/internal/accounts/{accountId}/role',
    tags: [TAG_ADMIN],
    summary: 'Mengubah role akun',
    security: sessionSecurity,
    request: {
      params: AccountIdParam,
      body: jsonBody(z.object({ role: z.enum(ACCOUNT_ROLES) }), 'Role baru.'),
    },
    responses: {
      200: jsonBody(AccountRoleResponse, 'Akun terbaru.'),
      403: errorBody(NOT_ADMIN),
      404: errorBody('Akun tidak ditemukan.'),
    },
  })

  registry.registerPath({
    method: 'post',
    path: '/internal/accounts/{accountId}/kyc',
    tags: [TAG_ADMIN],
    summary: 'Mengubah status KYC akun',
    security: sessionSecurity,
    request: {
      params: AccountIdParam,
      body: jsonBody(z.object({ kycStatus: z.enum(KYC_STATUSES) }), 'Status KYC baru.'),
    },
    responses: {
      200: jsonBody(KycStatusResponse, 'Status KYC terbaru.'),
      403: errorBody(NOT_ADMIN),
      422: errorBody(INVALID_BODY),
    },
  })

  registry.registerPath({
    method: 'post',
    path: '/webhooks/payments/{provider}',
    tags: [TAG_WEBHOOK],
    summary: 'Notifikasi pembayaran dari provider',
    description:
      'Tanpa sesi dan di luar CORS: yang memanggilnya server provider. Autentikasinya HMAC-SHA256 hex atas `{timestamp}.{rawBody}` dengan kunci PAYMENT_WEBHOOK_SECRET, dibandingkan secara timing-safe. Timestamp di luar toleransi ditolak. Idempoten berdasarkan eventId. Event yang tidak relevan tetap dijawab 200 supaya provider tidak mengulang terus.',
    request: {
      params: z.object({ provider: z.string().openapi({ example: 'qris' }) }),
      headers: z.object({
        'x-signature': z.string().openapi({
          description:
            'HMAC-SHA256 hex. Nama header masih placeholder sampai provider ditentukan.',
        }),
        'x-timestamp': z
          .string()
          .openapi({ description: 'Detik unix saat request dibuat.', example: '1754812800' }),
      }),
      body: jsonBody(
        z.object({
          eventId: z.string().openapi({ example: 'evt_01H' }),
          eventType: z.string().openapi({ example: 'payment.succeeded' }),
          reference: z.string().openapi({ example: 'qris-3f8c' }),
          amount: MoneyString,
          paidAt: IsoTimestamp.optional(),
        }),
        'Payload event provider.',
      ),
    },
    responses: {
      200: jsonBody(PaymentWebhookResponse, 'Event diterima, termasuk yang diabaikan.'),
      400: errorBody('Body bukan JSON valid atau nama provider tidak valid.'),
      401: errorBody('Signature tidak cocok, tidak ada, atau timestamp di luar toleransi.'),
      422: errorBody(CONFLICT_STATE),
    },
  })
}
