import { unreadAlerts } from "./alerts.js";
import { BadRequestException, ForbiddenException, UnauthorizedException, ServiceUnavailableException } from '@nestjs/common';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import {roles} from './permissions.js';
import { digest } from './accounts.js';
import type { Database } from './database.js';
import { products, serviceSecret } from './catalog.js';

type Grant = { projects:string[];permissions:string[]|null; platform_owner: boolean; workspace_id: string; workspace_name: string; account_id: string; account_name: string; email: string; role: string; session_digest: string; expires_at: Date };
const accessQuery = `SELECT (p.slug='vpspad' AND a.platform_role='owner') AS platform_owner,w.id AS workspace_id,w.name AS workspace_name,a.id AS account_id,a.name AS account_name,a.email,coalesce(m.access_role,m.role) AS role,m.projects,
  (SELECT permissions FROM workspace_roles r WHERE r.workspace_id=m.workspace_id AND r.id=m.access_role) AS permissions,s.digest AS session_digest,s.expires_at
  FROM sessions s JOIN accounts a ON a.id=s.account_id JOIN memberships m ON m.account_id=a.id
  JOIN workspaces w ON w.id=m.workspace_id JOIN applications p ON p.workspace_id=w.id
  WHERE s.digest=$1 AND w.id=$2 AND p.slug=$3 AND s.expires_at>now() AND (m.access_role IS NULL OR m.access_role='admin' OR (m.access_role<>'billing' AND p.slug='vpspad'))`;
const safeGrant = (row: Grant) => ({ ...(row.platform_owner ? {platformOwner:true} : {}), workspaceId: row.workspace_id, workspaceName: row.workspace_name, accountId: row.account_id, name: row.account_name, email: row.email, role: row.role, ...(!['owner','admin','member'].includes(row.role)?{projects:row.projects,permissions:row.permissions??roles[row.role]??[]}:{}), expiresAt: row.expires_at });
export class AppAccess {
  constructor(private readonly db: Database) {}
  authorize(slug: string, value?: string) {
    const secret=serviceSecret(slug);
    if(secret.length<32) throw new ServiceUnavailableException('Application service integration is not configured.');
    const supplied=value?.startsWith('Bearer ')?value.slice(7):'';
    if(!timingSafeEqual(Buffer.from(digest(supplied)),Buffer.from(digest(secret)))) throw new UnauthorizedException('Invalid service credentials.');
  }
  async launch(session: string | undefined, workspaceId: string, slug: string) {
    if(!session) throw new UnauthorizedException('Sign in to Dimarak Accounts.');
    if(serviceSecret(slug).length<32) throw new ServiceUnavailableException('This application is not connected to Dimarak Accounts yet.');
    const product=products.find(p=>p.slug===slug);
    if(!product?.url) throw new ServiceUnavailableException('Application URL is not configured.');
    const [access]=await this.db.query<Grant>(accessQuery,[digest(session),workspaceId,slug]);
    if(!access) throw new ForbiddenException('Enable this application in a workspace you belong to.');
    const code=randomBytes(32).toString('base64url');
    await this.db.query('DELETE FROM app_launches WHERE expires_at<=now()');
    await this.db.query("INSERT INTO app_launches(digest,session_digest,workspace_id,app_slug,expires_at) VALUES($1,$2,$3,$4,now()+interval '60 seconds')",[digest(code),access.session_digest,workspaceId,slug]);
    const url=new URL('/sso/consume',product.url);url.searchParams.set('code',code);
    return {url:url.href};
  }
  async redeem(slug: string, code: unknown) {
    if(typeof code!=='string'||code.length>100) throw new BadRequestException('Invalid application launch.');
    return this.db.transaction(async tx=>{
      const [launch]=await tx.query<{session_digest:string;workspace_id:string;app_slug:string}>("DELETE FROM app_launches WHERE digest=$1 AND app_slug=$2 AND expires_at>now() RETURNING session_digest,workspace_id,app_slug",[digest(code),slug]);
      if(!launch) throw new UnauthorizedException('Application launch expired or already used.');
      const [access]=await tx.query<Grant>(accessQuery,[launch.session_digest,launch.workspace_id,launch.app_slug]);
      if(!access) throw new ForbiddenException('Application access has been revoked.');
      const token=randomBytes(32).toString('base64url');
      await tx.query('DELETE FROM app_grants WHERE expires_at<=now()');
      await tx.query('INSERT INTO app_grants(digest,session_digest,workspace_id,app_slug,expires_at) VALUES($1,$2,$3,$4,$5)',[digest(token),launch.session_digest,launch.workspace_id,launch.app_slug,access.expires_at]);
      return {...safeGrant(access),grant:token};
    });
  }
  async check(slug: string, grant: unknown) {
    if(typeof grant!=='string'||grant.length>100) throw new UnauthorizedException('Invalid application session.');
    const [row]=await this.db.query<{session_digest:string;workspace_id:string;app_slug:string}>("SELECT session_digest,workspace_id,app_slug FROM app_grants WHERE digest=$1 AND app_slug=$2 AND expires_at>now()",[digest(grant),slug]);
    if(!row) throw new UnauthorizedException('Application session expired.');
    const [access]=await this.db.query<Grant>(accessQuery,[row.session_digest,row.workspace_id,row.app_slug]);
    if(!access) throw new ForbiddenException('Application access has been revoked.');
    return safeGrant(access);
  }
  async navigation(slug: string, grant: unknown) {
    const access = await this.check(slug, grant);
    const installed = await this.db.query<{ slug: string }>(
      "SELECT slug FROM applications WHERE workspace_id=$1", [access.workspaceId],
    );
    return {
      workspace: access,
      unread: await unreadAlerts(this.db,access.accountId),
      apps: products.filter(p => (!access.projects||p.slug==='vpspad') && p.available && installed.some(item => item.slug === p.slug))
        .map(({ slug, name, icon, connected }) => ({ slug, name, icon, connected })),
    };
  }
  async switchApp(slug: string, grant: unknown, target: unknown) {
    await this.check(slug, grant);
    const product = products.find(p => p.slug === target && p.available && p.connected);
    if (!product?.url || product.slug === slug) throw new BadRequestException("Invalid application.");
    const [source] = await this.db.query<{session_digest:string;workspace_id:string}>(
      "SELECT session_digest,workspace_id FROM app_grants WHERE digest=$1 AND app_slug=$2 AND expires_at>now()",
      [digest(grant as string), slug],
    );
    if (!source) throw new UnauthorizedException("Application session expired.");
    const [access] = await this.db.query<Grant>(accessQuery, [source.session_digest, source.workspace_id, product.slug]);
    if (!access) throw new ForbiddenException("Application access is unavailable.");
    const code = randomBytes(32).toString("base64url");
    await this.db.query("INSERT INTO app_launches(digest,session_digest,workspace_id,app_slug,expires_at) VALUES($1,$2,$3,$4,now()+interval '60 seconds')",
      [digest(code), source.session_digest, source.workspace_id, product.slug]);
    const url = new URL("/sso/consume", product.url);
    url.searchParams.set("code", code);
    return { url: url.href };
  }
  async checkWorkspace(slug: string, workspaceId: unknown) {
    if(typeof workspaceId!=='string') throw new BadRequestException('Workspace ID required.');
    const rows=await this.db.query("SELECT 1 FROM applications WHERE workspace_id=$1 AND slug=$2",[workspaceId,slug]);
    if(!rows.length) throw new ForbiddenException('Application is not enabled in this workspace.');
    return {enabled:true};
  }
}
