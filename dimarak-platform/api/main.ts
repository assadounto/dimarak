import "dotenv/config";
import "reflect-metadata";
import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Inject,
  Module,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UnauthorizedException,
} from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { parse, serialize } from "cookie";
import { Accounts, type Account } from "./accounts.js";
import { openDatabase } from "./database.js";
import { IdentityProvider } from "./oidc.js";
import { AppAccess } from "./app-access.js";
import {
  mode,
  origin,
  secureCookie,
  cookieName,
  oidcCookie,
  socialProviders,
} from "./config.js";

type Request = {
  headers: Record<string, string | undefined>;
  originalUrl: string;
  method: string;
};
type Response = {
  setHeader(name: string, value: string | string[]): void;
  redirect(url: string): void;
  status(code: number): Response;
  json(data: unknown): void;
};
const cookies = (req: Request) => parse(req.headers.cookie || "");
const sessionCookie = (token: string, maxAge = 43200) =>
  serialize(cookieName, token, {
    httpOnly: true,
    secure: secureCookie,
    sameSite: "lax",
    path: "/",
    maxAge,
  });
const flowCookie = (token: string, maxAge = 600) =>
  serialize(oidcCookie, token, {
    httpOnly: true,
    secure: secureCookie,
    sameSite: "lax",
    path: "/",
    maxAge,
  });
const objectBody = (input: unknown): Record<string, unknown> => {
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw new BadRequestException("Request must be a JSON object.");
  return input as Record<string, unknown>;
};

@Controller("api")
class PlatformController {
  constructor(
    @Inject("ACCOUNTS") private readonly accounts: Accounts,
    @Inject("OIDC") private readonly oidc: IdentityProvider,
    @Inject("APP_ACCESS") private readonly appAccess: AppAccess,
  ) {}
  private async user(req: Request) {
    const account = await this.accounts.session(cookies(req)[cookieName]);
    if (!account)
      throw new UnauthorizedException("Sign in to Dimarak Accounts.");
    return account;
  }
  private async login(account: Account, res: Response) {
    res.setHeader(
      "Set-Cookie",
      sessionCookie(await this.accounts.createSession(account)),
    );
    return { account: await this.accounts.profile(account) };
  }
  private requireDemo() {
    if (mode !== "demo")
      throw new BadRequestException("Use Dimarak Accounts sign-in.");
  }

  @Get("health") health() {
    return { status: "ok", service: "dimarak-accounts", mode };
  }
  @Get("session") async session(@Req() req: Request) {
    const account = await this.accounts.session(cookies(req)[cookieName]);
    return {
      mode,
      socialProviders: mode === "oidc" ? socialProviders : [],
      account: account ? await this.accounts.profile(account) : null,
    };
  }
  @Post("auth/register") async register(
    @Body() body: unknown,
    @Res({ passthrough: true }) res: Response,
  ) {
    this.requireDemo();
    return this.login(await this.accounts.register(objectBody(body)), res);
  }
  @Post("auth/login") async signIn(
    @Body() body: unknown,
    @Res({ passthrough: true }) res: Response,
  ) {
    this.requireDemo();
    return this.login(await this.accounts.signIn(objectBody(body)), res);
  }
  @Post("auth/demo") async demo(@Res({ passthrough: true }) res: Response) {
    this.requireDemo();
    return this.login(await this.accounts.demo(), res);
  }
  @Get("auth/oidc") async startOidc(
    @Query("return") returnPath: string,
    @Query("provider") provider: string,
    @Res() res: Response,
  ) {
    if (mode !== "oidc")
      throw new BadRequestException("OIDC is not configured in demo mode.");
    const result = await this.oidc.begin(returnPath, provider);
    res.setHeader("Set-Cookie", flowCookie(result.state));
    res.redirect(result.url);
  }
  @Get("auth/oidc/callback") async finishOidc(
    @Req() req: Request,
    @Res() res: Response,
  ) {
    if (mode !== "oidc")
      throw new BadRequestException("OIDC is not configured in demo mode.");
    const result = await this.oidc.finish(
      req.originalUrl,
      cookies(req)[oidcCookie],
    );
    const account = await this.accounts.ensureIdentity(
      result.issuer,
      result.subject,
      result.email,
      result.name,
    );
    res.setHeader("Set-Cookie", [
      sessionCookie(await this.accounts.createSession(account)),
      flowCookie("", 0),
    ]);
    res.redirect(origin + result.returnPath);
  }
  @Post("auth/logout") async logout(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.accounts.logout(cookies(req)[cookieName]);
    res.setHeader("Set-Cookie", sessionCookie("", 0));
    return { redirect: mode === "oidc" ? await this.oidc.logoutUrl() : null };
  }
  @Get("dashboard") async dashboard(
    @Req() req: Request,
    @Query("workspace") workspace?: string,
  ) {
    return this.accounts.dashboard(await this.user(req), workspace);
  }
  @Patch("account") async updateProfile(
    @Req() req: Request,
    @Body() body: unknown,
  ) {
    return this.accounts.updateProfile(await this.user(req), objectBody(body));
  }
  @Post("workspaces") async createWorkspace(
    @Req() req: Request,
    @Body() body: unknown,
  ) {
    return this.accounts.createWorkspace(
      await this.user(req),
      objectBody(body),
    );
  }
  @Patch("workspaces/:id") async renameWorkspace(
    @Req() req: Request,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    return this.accounts.renameWorkspace(
      await this.user(req),
      id,
      objectBody(body),
    );
  }
  @Post("workspaces/:id/apps/:slug") async enableApplication(
    @Req() req: Request,
    @Param("id") id: string,
    @Param("slug") slug: string,
  ) {
    return this.accounts.enableApplication(await this.user(req), id, slug);
  }
  @Post("workspaces/:id/apps/:slug/launch") async launch(@Req() req:Request,@Param("id") id:string,@Param("slug") slug:string) {
    return this.appAccess.launch(cookies(req)[cookieName],id,slug);
  }
  @Post("internal/:slug/redeem") async redeem(@Req() req:Request,@Param("slug") slug:string,@Body() body:unknown) {
    this.appAccess.authorize(slug, req.headers.authorization);
    return this.appAccess.redeem(slug, objectBody(body).code);
  }
  @Post("internal/:slug/access") async access(@Req() req:Request,@Param("slug") slug:string,@Body() body:unknown) {
    this.appAccess.authorize(slug, req.headers.authorization);
    return this.appAccess.check(slug, objectBody(body).grant);
  }
  @Post("internal/:slug/navigation") async navigation(@Req() req:Request,@Param("slug") slug:string,@Body() body:unknown) {
    this.appAccess.authorize(slug, req.headers.authorization);
    return this.appAccess.navigation(slug, objectBody(body).grant);
  }
  @Post("internal/:slug/switch") async switchApp(@Req() req:Request,@Param("slug") slug:string,@Body() body:unknown) {
    this.appAccess.authorize(slug, req.headers.authorization);
    const input = objectBody(body);
    return this.appAccess.switchApp(slug, input.grant, input.target);
  }
  @Post("internal/:slug/workspace") async workspaceAccess(@Req() req:Request,@Param("slug") slug:string,@Body() body:unknown) {
    this.appAccess.authorize(slug, req.headers.authorization);
    return this.appAccess.checkWorkspace(slug, objectBody(body).workspaceId);
  }
  @Post("workspaces/:id/invites") async invite(
    @Req() req: Request,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    return this.accounts.invite(await this.user(req), id, objectBody(body));
  }
  @Post("workspaces/:id/invites/:inviteId/revoke") async revoke(
    @Req() req: Request,
    @Param("id") id: string,
    @Param("inviteId") inviteId: string,
  ) {
    return this.accounts.revokeInvite(await this.user(req), id, inviteId);
  }
  @Post("invites/accept") async accept(
    @Req() req: Request,
    @Body() body: unknown,
  ) {
    return this.accounts.acceptInvite(
      await this.user(req),
      objectBody(body).token,
    );
  }
}

async function bootstrap() {
  const host = process.env.API_HOST || "127.0.0.1";
  if (mode === "demo" && host !== "127.0.0.1" && host !== "localhost")
    throw new Error("Demo authentication must bind to loopback.");
  if (mode === "oidc" && !process.env.DATABASE_URL)
    throw new Error("OIDC mode requires DATABASE_URL.");
  const db = await openDatabase();
  @Module({
    controllers: [PlatformController],
    providers: [
      { provide: "ACCOUNTS", useValue: new Accounts(db) },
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
  console.log(
    `Dimarak API (${mode}) at http://${host}:${process.env.API_PORT || 4100}`,
  );
  const stop = async () => {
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
