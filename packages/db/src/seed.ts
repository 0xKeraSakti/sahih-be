import { closeDb, getDb } from './client.js'
import { periods } from './schema/core.js'

const FIRST_YEAR = 2025
const LAST_YEAR = 2035
const MS_PER_DAY = 86_400_000
const DAYS_PER_WEEK = 7
const SUNDAY = 0
/** ISO week numbering hangs off the Thursday of the week: 1 = Monday, 4 = Thursday. */
const THURSDAY = 4
/** Jan 4 is always in ISO week 1, whichever weekday it falls on. */
const JAN_4 = 4
const ISO_DATE_LENGTH = 10
const WEEK_CODE_DIGITS = 2

interface PeriodRow {
  code: string
  year: number
  month: number
  week: number
  startDate: string
  endDate: string
}

/** Monday of the ISO week containing `date`, in UTC. */
function isoWeekStart(date: Date): Date {
  const weekday = date.getUTCDay() === SUNDAY ? DAYS_PER_WEEK : date.getUTCDay()
  return new Date(date.getTime() - (weekday - 1) * MS_PER_DAY)
}

/** ISO week-year and week number, derived from the Thursday of the week. */
function isoWeek(monday: Date): { year: number; week: number } {
  const thursday = new Date(monday.getTime() + (THURSDAY - 1) * MS_PER_DAY)
  const year = thursday.getUTCFullYear()
  const firstMonday = isoWeekStart(new Date(Date.UTC(year, 0, JAN_4)))
  const week = Math.round((monday.getTime() - firstMonday.getTime()) / (DAYS_PER_WEEK * MS_PER_DAY)) + 1
  return { year, week }
}

function isoDate(date: Date): string {
  return date.toISOString().slice(0, ISO_DATE_LENGTH)
}

function buildPeriods(): PeriodRow[] {
  const rows: PeriodRow[] = []
  let monday = isoWeekStart(new Date(Date.UTC(FIRST_YEAR, 0, JAN_4)))

  for (;;) {
    const { year, week } = isoWeek(monday)
    if (year > LAST_YEAR) break

    const sunday = new Date(monday.getTime() + (DAYS_PER_WEEK - 1) * MS_PER_DAY)
    rows.push({
      code: `${String(year)}-W${String(week).padStart(WEEK_CODE_DIGITS, '0')}`,
      year,
      week,
      month: monday.getUTCMonth() + 1,
      startDate: isoDate(monday),
      endDate: isoDate(sunday),
    })

    monday = new Date(monday.getTime() + DAYS_PER_WEEK * MS_PER_DAY)
  }

  return rows
}

async function main(): Promise<void> {
  const rows = buildPeriods()
  await getDb().insert(periods).values(rows).onConflictDoNothing({ target: periods.code })

  const first = rows[0]
  const last = rows[rows.length - 1]
  process.stdout.write(
    `seeded ${String(rows.length)} periods: ${first?.code ?? '-'} .. ${last?.code ?? '-'}\n`,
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
