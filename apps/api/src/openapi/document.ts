import { API_VERSION } from '../version.js'

export const OPENAPI_DOC_PATH = '/openapi.json'
export const OPENAPI_UI_PATH = '/docs'

export const OPENAPI_CONFIG = {
  openapi: '3.0.0',
  info: {
    version: API_VERSION,
    title: 'Sahih API',
    description: [
      'Konvensi yang berlaku di seluruh endpoint:',
      '',
      '- Nominal rupiah: string bilangan bulat tanpa pemisah, mis. `"12000000"`.',
      '- ID bigint: string, mis. `"42"`.',
      '- Skor, persen, dan hitungan: number.',
      '- Timestamp: string ISO 8601 UTC.',
      '- Tanggal tanpa waktu: string `YYYY-MM-DD`.',
      '- Alamat EVM: lowercase `0x` + 40 hex.',
      '- Daftar berpaginasi: `{ items, page, limit, hasMore }`, tanpa `totalCount`.',
      '- Error: `{ error, message, details, requestId }`.',
    ].join('\n'),
  },
  tags: [
    { name: 'Public', description: 'Tanpa sesi.' },
    { name: 'Auth', description: 'Sign-In with Ethereum dan siklus hidup sesi.' },
    { name: 'Investor', description: 'Butuh sesi dengan wallet terverifikasi.' },
    { name: 'Issuer Portal', description: 'Endpoint untuk issuer yang sedang login.' },
    { name: 'Admin', description: 'Endpoint internal, butuh role admin.' },
    { name: 'Webhooks', description: 'Dipanggil server provider, bukan browser.' },
  ],
}
