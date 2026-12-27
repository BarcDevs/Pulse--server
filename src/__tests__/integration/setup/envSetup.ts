// 127.0.0.1, not localhost: on Windows localhost is ::1 first, and Docker Desktop
// at times accepts a connection there without passing it on to Postgres
const testDbUrl =
    process.env.TEST_DATABASE_URL
    ?? 'postgresql://postgres:postgres@127.0.0.1:5433/pulse_test'

process.env.DEV_DATABASE_URL = testDbUrl
process.env.DATABASE_URL = testDbUrl
