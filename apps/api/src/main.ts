import "dotenv/config";
import "reflect-metadata";
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { Accounts } from "./accounts.js";
import { openDatabase } from "./database.js";
import { IdentityProvider } from "./oidc.js";
import { AppAccess } from "./app-access.js";
import { mode, origin } from "./config.js";
import { PlatformController, type Request, type Response } from "./controller.js";

async function bootstrap() {
  const host = process.env.API_HOST || "127.0.0.1";
  if (mode === "demo" && host !== "127.0.0.1" && host !== "localhost")
    throw new Error("Demo authentication must bind to loopback.");
  if (mode === "oidc" && !process.env.DATABASE_URL)
    throw new Error("OIDC mode requires DATABASE_URL.");
  const db = await openDatabase();
  const accounts=new Accounts(db);
  @Module({
    controllers: [PlatformController],
    providers: [
      { provide: "ACCOUNTS", useValue: accounts },
      { provide: "OIDC", useValue: new IdentityProvider(db) },
      { provide: "APP_ACCESS", useValue: new AppAccess(db) },
    ],
  })
  class PlatformModule {}
  const app = await NestFactory.create(PlatformModule, {
    logger: ["error", "warn", "log"],
  });
  app.use((req: Request, res: Response, next: () => void) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    if (["/api/portfolio","/api/team"].includes(req.originalUrl) && req.method === "GET") {
      res.setHeader("Access-Control-Allow-Origin",mode === "demo" ? "http://127.0.0.1:3050" : "https://dimarak.com");
    }
    const planner=req.originalUrl==="/api/planner";
    if ((planner || req.originalUrl === "/api/enquiries") && ["POST","OPTIONS"].includes(req.method)) {
      const allowed = mode === "demo" ? "http://127.0.0.1:3050" : "https://dimarak.com";
      res.setHeader("Vary", "Origin");
      if (req.headers.origin !== allowed) {
        res.status(403).json({message:"Invalid website origin."});
        return;
      }
      res.setHeader("Access-Control-Allow-Origin", allowed);
      if(planner) res.setHeader("Access-Control-Allow-Credentials","true");
      res.setHeader("Access-Control-Allow-Methods", "POST");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type");
      if (req.method === "OPTIONS") {
        res.status(204).json(null);
        return;
      }
      next();
      return;
    }
    if (
      !["GET", "HEAD", "OPTIONS"].includes(req.method) &&
      req.headers.origin &&
      req.headers.origin !== origin
    ) {
      res.status(403).json({ message: "Invalid request origin." });
      return;
    }
    if (
      !["GET", "HEAD", "OPTIONS"].includes(req.method) &&
      req.headers["sec-fetch-site"] === "cross-site"
    ) {
      res.status(403).json({ message: "Cross-site request blocked." });
      return;
    }
    next();
  });
  await app.listen(Number(process.env.API_PORT || 4100), host);
  console.log(`Dimarak API (${mode}) at http://${host}:${process.env.API_PORT || 4100}`);
  const checkouts=setInterval(()=>{void accounts.clientProjects.paystack.reconcile().catch(()=>console.warn("Payment checks delayed."))},30000);
  checkouts.unref();
  const dispatch=()=>void accounts.alerts.deliver().catch(()=>console.warn("Project email delayed."));
  const remind=()=>void Promise.all([accounts.operations.renew(),accounts.alerts.reminders()]).catch(()=>console.warn("Project reminders delayed."));
  const email=setInterval(dispatch,60000), reminders=setInterval(remind,3600000);
  remind();
  const stop = async () => {
    clearInterval(checkouts);clearInterval(email);clearInterval(reminders);
    await app.close();
    await db.close();
    process.exit(0);
  };
  process.on("SIGTERM", stop);
  process.on("SIGINT", stop);
}
bootstrap().catch((error) => {
  console.error(error);
  process.exit(1);
});
