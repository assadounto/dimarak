import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UnauthorizedException, UploadedFile, UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { parse, serialize } from "cookie";
import { digest, Accounts, type Account } from "./accounts.js";
import { IdentityProvider } from "./oidc.js";
import { AppAccess } from "./app-access.js";
import { mode, origin, secureCookie, cookieName, oidcCookie, socialProviders } from "./config.js";

export type Request = {
  headers: Record<string, string | undefined>;
  originalUrl: string;
  method: string;
};
export type Response = {
  setHeader(name: string, value: string | string[]): void;
  redirect(url: string): void;
  status(code: number): Response;
  json(data: unknown): void;
  end(data: Buffer): void;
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
export class PlatformController {
  constructor(
    @Inject("ACCOUNTS") private readonly accounts: Accounts,
    @Inject("OIDC") private readonly oidc: IdentityProvider,
    @Inject("APP_ACCESS") private readonly appAccess: AppAccess,
  ) {}
  private async user(req: Request) {
    const account = await this.accounts.session(cookies(req)[cookieName]);
    if (!account) throw new UnauthorizedException("Sign in to Dimarak Accounts.");
    return account;
  }
  private async login(account: Account, res: Response) {
    res.setHeader("Set-Cookie", sessionCookie(await this.accounts.createSession(account)));
    return { account: await this.accounts.profile(account) };
  }
  private requireDemo() {
    if (mode !== "demo") throw new BadRequestException("Use Dimarak Accounts sign-in.");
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
    if (mode !== "oidc") throw new BadRequestException("OIDC is not configured in demo mode.");
    const result = await this.oidc.begin(returnPath, provider);
    res.setHeader("Set-Cookie", flowCookie(result.state));
    res.redirect(result.url);
  }
  @Get("auth/oidc/callback") async finishOidc(@Req() req: Request, @Res() res: Response) {
    if (mode !== "oidc") throw new BadRequestException("OIDC is not configured in demo mode.");
    const result = await this.oidc.finish(req.originalUrl, cookies(req)[oidcCookie]);
    const account = await this.accounts.ensureIdentity(
      result.issuer,
      result.subject,
      result.email,
      result.name,
    );
    res.setHeader("Set-Cookie", [
      sessionCookie(await this.accounts.createSession(account,req.headers["user-agent"])),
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
  @Get("team") publishedTeam() { return this.accounts.team.published(); }
  @Get("team/:id/photo") async portrait(@Param("id") id:string, @Res() res:Response) {
    const data = await this.accounts.team.photo(id);
    res.setHeader("Content-Type","image/webp");
    res.end(data);
  }
  @Get("admin/team") async teamDrafts(@Req() req:Request) {
    return this.accounts.team.drafts(await this.user(req));
  }
  @Post("admin/team") async editTeam(@Req() req:Request, @Body() body:unknown) {
    if (req.headers.origin !== origin) throw new BadRequestException("Invalid request origin.");
    return this.accounts.team.edit(await this.user(req), objectBody(body));
  }
  @Get("portfolio") portfolio() { return this.accounts.publicPortfolio(); }
  @Get("admin/portfolio") async drafts(@Req() req:Request) {
    return this.accounts.portfolioDrafts(await this.user(req));
  }
  @Post("admin/portfolio") async portfolioEdit(@Req() req:Request,@Body() body:unknown) {
    if(req.headers.origin!==origin) throw new BadRequestException("Invalid request origin.");
    return this.accounts.editPortfolio(await this.user(req),objectBody(body));
  }
  @Post("checkout/settings") async checkoutSettings(@Req() req:Request,@Body() body:unknown){
    if(req.headers.origin!==origin)throw new BadRequestException("Invalid origin.");
    return this.accounts.clientProjects.paystack.configure(await this.user(req),objectBody(body));
  }
  @Post("checkout/start/:id") async checkoutStart(@Req() req:Request,@Param("id") id:string){
    if(req.headers.origin!==origin)throw new BadRequestException("Invalid origin.");
    return this.accounts.clientProjects.paystack.start(await this.user(req),id);
  }
  @Post("checkout/verify/:ref") async checkoutVerify(@Req() req:Request,@Param("ref") ref:string){
    if(req.headers.origin!==origin)throw new BadRequestException("Invalid origin.");
    return this.accounts.clientProjects.paystack.verify(ref,await this.user(req));
  }
  @Post("project-planner") async appsPlanner(@Req() req:Request,@Body() body:unknown){
    if(req.headers.origin!==origin)throw new BadRequestException("Invalid origin.");
    const actor=await this.user(req);
    return this.accounts.planner(actor,objectBody(body),"apps:"+actor.id);
  }
  @Get("pipeline") async pipeline(@Req() req:Request,@Query("q") q="",@Query("page") page="1"){
    return this.accounts.business.board(await this.user(req),q,page);
  }
  @Get("company/:area") async company(@Req() req:Request,@Param("area") area:string,@Query("q") q:string,@Query("page") page?:string,@Query("id") id?:string,@Query("tab") tab?:string){
    return this.accounts.company.read(await this.user(req),area,q||"",page,id,tab);
  }
  @Post("company/:area") async companyAction(@Req() req:Request,@Param("area") area:string,@Body() body:unknown){
    if(req.headers.origin!==origin)throw new BadRequestException("Invalid origin.");
    return this.accounts.company.change(await this.user(req),area,objectBody(body));
  }
  @Get("operations/:area") async operations(@Req() req:Request,@Param("area") area:string,@Query("staff") staff:string,@Query("page") page:string,@Query("q") q:string){
    return this.accounts.operations.read(await this.user(req),area,staff==="1",digest(cookies(req)[cookieName]||""),Number(page||1),q||"");
  }
  @Post("operations/:area") async operate(@Req() req:Request,@Param("area") area:string,@Body() body:unknown){
    if(req.headers.origin!==origin)throw new BadRequestException("Invalid origin.");
    return this.accounts.operations.write(await this.user(req),area,objectBody(body),digest(cookies(req)[cookieName]||""));
  }
  @Get("finance") async finance(@Req() req:Request,@Query("period") period:string,@Query("currency") currency:string){
    return this.accounts.business.finance(await this.user(req),period,currency);
  }
  @Post("expenses") async expense(@Req() req:Request,@Body() body:unknown){
    if(req.headers.origin!==origin)throw new BadRequestException("Invalid origin.");
    return this.accounts.business.expense(await this.user(req),objectBody(body));
  }
  @Get("alerts") async alerts(@Req() req:Request){
    return this.accounts.alerts.list(await this.user(req));
  }
  @Post("alerts") async changeAlerts(@Req() req:Request,@Body() body:unknown){
    if(req.headers.origin!==origin)throw new BadRequestException("Invalid origin.");
    return this.accounts.alerts.change(await this.user(req),objectBody(body));
  }
  @Get("projects") async clientProjects(@Req() req:Request,@Query("staff") staff?:string,@Query("q") q?:string,@Query("page") page?:string,@Query("filter") filter?:string){
    return this.accounts.clientProjects.list(await this.user(req),staff==="1",q,page,filter);
  }
  @Get("projects/:id") async project(@Req() req:Request,@Param("id") id:string,@Query("staff") staff?:string){
    return this.accounts.clientProjects.detail(await this.user(req),id,staff==="1");
  }
  @Post("payment-methods") async configurePayments(@Req() req:Request,@Body() body:unknown){
    if(req.headers.origin!==origin)throw new BadRequestException("Invalid origin.");
    return this.accounts.clientProjects.configure(await this.user(req),objectBody(body));
  }
  @Post("projects/claim") async claimProject(@Req() req:Request,@Body() body:unknown){
    if(req.headers.origin!==origin)throw new BadRequestException("Invalid origin.");
    return this.accounts.clientProjects.claim(await this.user(req),objectBody(body).code);
  }
  @Post("projects/:id") async changeProject(@Req() req:Request,@Param("id") id:string,@Body() body:unknown){
    if(req.headers.origin!==origin)throw new BadRequestException("Invalid origin.");
    return this.accounts.clientProjects.change(await this.user(req),id,objectBody(body));
  }
  @Post("projects/:id/files")
  @UseInterceptors(FileInterceptor("file",{limits:{fileSize:5*1024*1024,files:1,fields:2,parts:4}}))
  async share(@Req() req:Request,@Param("id") id:string,@Body() body:Record<string,string>,@UploadedFile() file?:{originalname:string;buffer:Buffer}){
    if(req.headers.origin!==origin || !file)throw new BadRequestException("Invalid upload.");
    return this.accounts.clientProjects.change(await this.user(req),id,{action:"file",staff:body.staff==="1",revision:Number(body.revision)},file);
  }
  @Get("projects/:id/files/:file") async download(@Req() req:Request,@Param("id") id:string,@Param("file") file:string,@Res() res:Response){
    const data=await this.accounts.clientProjects.file(await this.user(req),id,file);
    res.setHeader("Content-Disposition",'attachment; filename="'+data.body+'"');
    res.setHeader("Content-Type","application/octet-stream");
    res.setHeader("Content-Security-Policy","default-src 'none'; sandbox");
    res.end(Buffer.from(data.content));
  }
  @Post("planner") async planner(@Req() req: Request, @Body() body:unknown) {
    const allowed = mode === "demo" ? "http://127.0.0.1:3050" : "https://dimarak.com";
    if(req.originalUrl!=="/api/planner" || req.headers.origin!==allowed ||
       req.headers["content-type"]?.split(";")[0]!=="application/json")
      throw new BadRequestException("Invalid planner request.");
    const source=req.headers["x-forwarded-for"]?.split(",").at(-1)?.trim() || "local";
    return this.accounts.planner(await this.user(req),objectBody(body),source);
  }
  @Post("enquiries") async enquire(@Req() req: Request, @Body() body: unknown) {
    const allowed = mode === "demo" ? "http://127.0.0.1:3050" : "https://dimarak.com";
    if (req.originalUrl !== "/api/enquiries" || req.headers.origin !== allowed ||
        req.headers["content-type"]?.split(";")[0] !== "application/json")
      throw new BadRequestException("Invalid website request.");
    const source = req.headers["x-forwarded-for"]?.split(",").at(-1)?.trim() || "local";
    return this.accounts.submitEnquiry(objectBody(body), source);
  }
  @Get("admin/enquiries") async enquiries(@Req() req: Request, @Query("status") status?:string, @Query("page") page?:string) {
    return this.accounts.enquiries(await this.user(req), status, page);
  }
  @Post("admin/enquiries/:id") async triage(@Req() req: Request, @Param("id") id:string, @Body() body:unknown) {
    if (req.headers.origin !== origin) throw new BadRequestException("Invalid request origin.");
    return this.accounts.updateEnquiry(await this.user(req), id, objectBody(body).status);
  }
  @Get("admin") async admin(@Req() req: Request, @Query("q") q?: string, @Query("page") page?: string, @Query("view") view?: string) {
    return this.accounts.adminDirectory(await this.user(req), q, page, view);
  }
  @Post("admin/accounts/:id") async administer(@Req() req: Request, @Param("id") id: string, @Body() body: unknown) {
    const actor = await this.user(req);
    if (req.headers.origin !== origin) throw new BadRequestException("Invalid request origin.");
    return this.accounts.administer(actor, id, objectBody(body).action);
  }
  @Get("dashboard") async dashboard(@Req() req: Request, @Query("workspace") workspace?: string) {
    return this.accounts.dashboard(await this.user(req), workspace);
  }
  @Patch("account") async updateProfile(@Req() req: Request, @Body() body: unknown) {
    return this.accounts.updateProfile(await this.user(req), objectBody(body));
  }
  @Post("workspaces") async createWorkspace(@Req() req: Request, @Body() body: unknown) {
    return this.accounts.createWorkspace(await this.user(req), objectBody(body));
  }
  @Patch("workspaces/:id") async renameWorkspace(
    @Req() req: Request,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    return this.accounts.renameWorkspace(await this.user(req), id, objectBody(body));
  }
  @Post("workspaces/:id/apps/:slug") async enableApplication(
    @Req() req: Request,
    @Param("id") id: string,
    @Param("slug") slug: string,
  ) {
    return this.accounts.enableApplication(await this.user(req), id, slug);
  }
  @Post("workspaces/:id/apps/:slug/launch") async launch(
    @Req() req: Request,
    @Param("id") id: string,
    @Param("slug") slug: string,
  ) {
    return this.appAccess.launch(cookies(req)[cookieName], id, slug);
  }
  @Post("internal/:slug/redeem") async redeem(
    @Req() req: Request,
    @Param("slug") slug: string,
    @Body() body: unknown,
  ) {
    this.appAccess.authorize(slug, req.headers.authorization);
    return this.appAccess.redeem(slug, objectBody(body).code);
  }
  @Post("internal/:slug/access") async access(
    @Req() req: Request,
    @Param("slug") slug: string,
    @Body() body: unknown,
  ) {
    this.appAccess.authorize(slug, req.headers.authorization);
    return this.appAccess.check(slug, objectBody(body).grant);
  }
  @Post("internal/:slug/navigation") async navigation(
    @Req() req: Request,
    @Param("slug") slug: string,
    @Body() body: unknown,
  ) {
    this.appAccess.authorize(slug, req.headers.authorization);
    return this.appAccess.navigation(slug, objectBody(body).grant);
  }
  @Post("internal/:slug/switch") async switchApp(
    @Req() req: Request,
    @Param("slug") slug: string,
    @Body() body: unknown,
  ) {
    this.appAccess.authorize(slug, req.headers.authorization);
    const input = objectBody(body);
    return this.appAccess.switchApp(slug, input.grant, input.target);
  }
  @Post("internal/:slug/workspace") async workspaceAccess(
    @Req() req: Request,
    @Param("slug") slug: string,
    @Body() body: unknown,
  ) {
    this.appAccess.authorize(slug, req.headers.authorization);
    return this.appAccess.checkWorkspace(slug, objectBody(body).workspaceId);
  }
  @Get("workspaces/:id/projects") async projects(@Req() req:Request,@Param("id") id:string){
    return this.accounts.projects(await this.user(req),id);
  }
  @Post("workspaces/:id/roles") async roles(@Req() req:Request,@Param("id") id:string,@Body() body:unknown){
    return this.accounts.customRole(await this.user(req),id,objectBody(body));
  }
  @Post("workspaces/:id/billing") async billing(@Req() req:Request,@Param("id") id:string,@Body() body:unknown){
    return this.accounts.billing(await this.user(req),id,objectBody(body));
  }
  @Post("workspaces/:id/members/:member") async changeMember(
    @Req() req: Request, @Param("id") id: string, @Param("member") member: string, @Body() body: unknown,
  ) {
    return this.accounts.changeMember(await this.user(req),id,member,objectBody(body));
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
  @Post("invites/accept") async accept(@Req() req: Request, @Body() body: unknown) {
    return this.accounts.acceptInvite(await this.user(req), objectBody(body).token);
  }
}
