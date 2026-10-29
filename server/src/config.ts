import "dotenv/config";

export const config = {
  port: Number(process.env.PORT ?? 4000),
  jwtSecret: process.env.JWT_SECRET ?? "dev-only-secret",
  clientOrigin: process.env.CLIENT_ORIGIN ?? "http://localhost:5173",
  isProduction: process.env.NODE_ENV === "production",
};

if (config.isProduction && config.jwtSecret === "dev-only-secret") {
  throw new Error("JWT_SECRET must be set in production");
}
