import { PrismaClient } from "../src/generated/prisma-node/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error("DATABASE_URL is not configured for the worker.");
}

const pool = new Pool({
  connectionString,
  max: 2,
  connectionTimeoutMillis: 15000,
  idleTimeoutMillis: 30000,
});

const adapter = new PrismaPg(pool);

export const prisma = new PrismaClient({ adapter });
