// Runs before every test file. Points Prisma at the test database so tests never touch development data.
import "dotenv/config";

const testUrl = process.env.TEST_DATABASE_URL;
if (testUrl) {
  const dbName = new URL(testUrl).pathname.slice(1);
  if (!dbName.endsWith("_test")) {
    throw new Error(`TEST_DATABASE_URL must point to a database whose name ends in "_test" (got "${dbName}").`);
  }
  process.env.DATABASE_URL = testUrl;
}

export const hasTestDatabase = Boolean(testUrl);
