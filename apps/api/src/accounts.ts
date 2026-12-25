import {Operations,welcome} from "./operations.js";
import {Business} from "./business.js";
import {Alerts,alertProject} from "./alerts.js";
import {
  HttpException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  UnauthorizedException,
  NotFoundException,
} from "@nestjs/common";
import {
  createHash,
  randomBytes,
  randomUUID,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";
import type { Database, Queryable } from "./database.js";
import {assignment,directory,managers,roles} from "./permissions.js";
import { ClientProjects } from "./client-projects.js";
import { Team } from "./team.js";
import { products } from "./catalog.js";

export type Account = {
  id: string;
  email: string;
  name: string;
  issuer: string;
  subject: string;
  created_at: Date;
  password_hash?: string;
  platform_role: "user" | "admin" | "owner";
};
type Workspace = {
  id: string;
  name: string;
  role: string;
  created_at: Date;
};
export const digest = (value: string) =>
  createHash("sha256").update(value).digest("hex");
const clean = (value: unknown, label: string, max = 80) => {
  if (typeof value !== "string" || !value.trim() || value.trim().length > max)
    throw new BadRequestException(
      `${label} is required (up to ${max} characters).`,
    );
  return value.trim();
};
const emailAddress = (value: unknown) => {
  const email = clean(value, "Email", 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    throw new BadRequestException("Enter a valid email address.");
  return email;
};
const publicAccount = (account: Account) => ({
  platformRole: account.platform_role,
  id: account.id,
  name: account.name,
  email: account.email,
  created_at: account.created_at,
  provider:
    account.issuer === "local" || account.issuer === "demo"
      ? "local"
      : "Dimarak Accounts",
});

async function activity(db: Queryable, workspaceId: string, label: string) {
  await db.query(
    "INSERT INTO activity(id,workspace_id,label) VALUES($1,$2,$3)",
    [randomUUID(), workspaceId, label],
  );
}
async function newWorkspace(db: Queryable, accountId: string, name: string) {
  const id = randomUUID();
  await db.query("INSERT INTO workspaces(id,name) VALUES($1,$2)", [id, name]);
  await db.query(
    "INSERT INTO memberships(workspace_id,account_id,role) VALUES($1,$2,$3)",
    [id, accountId, "owner"],
  );
  await activity(db, id, "Workspace created");
  return id;
}

export class Accounts {
  readonly operations:Operations;
  readonly business:Business;
  readonly alerts: Alerts;
  readonly clientProjects: ClientProjects;
  readonly team: Team;
  constructor(private readonly db: Database) { this.operations=new Operations(db);this.business=new Business(db);this.alerts=new Alerts(db); this.team = new Team(db); this.clientProjects = new ClientProjects(db); }

  async ensureIdentity(
    issuer: string,
    subject: string,
    email: string,
    name: string,
  ) {
    return this.db.transaction(async (tx) => {
      const inserted = await tx.query<Account>(
        "INSERT INTO accounts(id,issuer,subject,email,name) VALUES($1,$2,$3,$4,$5) ON CONFLICT(issuer,subject) DO NOTHING RETURNING *",
        [randomUUID(), issuer, subject, email, name],
      );
      const account =
        inserted[0] ||
        (
          await tx.query<Account>(
            "SELECT * FROM accounts WHERE issuer=$1 AND subject=$2",
            [issuer, subject],
          )
        )[0];
      if(inserted.length)await welcome(tx,account.id);
      if (inserted.length)
        await newWorkspace(
          tx,
          account.id,
          `${name.split(" ")[0] || "Personal"} Workspace`,
        );
      // Only the OIDC callback supplies a verified identity. Bind the one-time
      // owner nomination to its immutable account ID, never to future logins by email.
      if (issuer.startsWith("https://")) {
        await tx.query("UPDATE accounts SET email=$1 WHERE id=$2 AND email<>$1", [email,account.id]);
        account.email = email;
        const claimed = await tx.query(
          "DELETE FROM platform_bootstrap WHERE issuer=$1 AND lower(email)=lower($2) AND NOT EXISTS (SELECT FROM accounts WHERE platform_role='owner') RETURNING singleton",
          [issuer,email],
        );
        if (claimed.length) {
          await tx.query("UPDATE accounts SET platform_role='owner' WHERE id=$1", [account.id]);
          await tx.query("INSERT INTO platform_audit(actor_id,target_id,action) VALUES($1,$1,'Owner activated')", [account.id]);
          account.platform_role = "owner";
        }
      }
      return account;
    });
  }

  async publicPortfolio() {
    return this.db.query("SELECT slug,published AS content FROM portfolio_projects WHERE published IS NOT NULL ORDER BY slug='xonbay' DESC,slug");
  }

  async portfolioDrafts(actor:Account) {
    if (!["admin","owner"].includes(actor.platform_role)) throw new ForbiddenException("Admin access required.");
    return this.db.query("SELECT slug,draft,revision,published IS NOT NULL AS live, draft IS DISTINCT FROM published AS changed FROM portfolio_projects ORDER BY slug");
  }

  async editPortfolio(actor:Account, body:Record<string,unknown>) {
    if (!["admin","owner"].includes(actor.platform_role)) throw new ForbiddenException("Admin access required.");
    const {slug,revision,action}=body;
    if(typeof slug!=="string" || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) || slug.length>60 ||
       typeof revision!=="number" || !Number.isSafeInteger(revision) || revision<0 ||
       (action!=="save" && action!=="publish" && action!=="unpublish"))
      throw new BadRequestException("Invalid project, action or revision.");
    let result;
    if(action==="save"){
      const field=(key:string,max:number)=>{
        const value=body[key];
        if(typeof value!=="string"||!value.trim()||value.length>max||value.includes("\u0000"))
          throw new BadRequestException("Check the "+key+" field.");
        return value.trim();
      };
      const content={name:field("name",80),category:field("category",80),url:field("url",360),
        summary:field("summary",400),challenge:field("challenge",1200),solution:field("solution",1200),image:field("image",20)};
      let url;
      try { url=new URL(content.url); } catch {throw new BadRequestException("Use a valid project URL.");}
      if(url.protocol!=="https:" || url.username || url.password ||
          !["xonbay","homeland","engineering","data","board","team","studio"].includes(content.image))
        throw new BadRequestException("Use a public HTTPS link and a supported image.");
      result=revision===0
        ? await this.db.query("INSERT INTO portfolio_projects(slug,draft) VALUES($1,$2::jsonb) ON CONFLICT DO NOTHING RETURNING revision",[slug,JSON.stringify(content)])
        : await this.db.query("UPDATE portfolio_projects SET draft=$2::jsonb,revision=revision+1,updated_at=now() WHERE slug=$1 AND revision=$3 RETURNING revision",[slug,JSON.stringify(content),revision]);
    } else {
      result=await this.db.query("UPDATE portfolio_projects SET published=CASE WHEN $3::boolean THEN draft ELSE NULL END,revision=revision+1,updated_at=now() WHERE slug=$1 AND revision=$2 RETURNING revision",[slug,revision,action==="publish"]);
    }
    if(!result.length) throw new ConflictException("That address is taken or the project changed. Reload and check the latest version.");
    return result[0];
  }

  private readonly enquiriesBySource = new Map<string,number>();
  private enquiryWindow = Date.now();
  private submissions = 0;
  async planner(actor:Account,body:Record<string,unknown>,source:string){
    const action=body.action;
    if(action==="list"){
      const drafts=await this.db.query("SELECT id,content,saved_at,revision FROM project_drafts WHERE account_id=$1 ORDER BY saved_at DESC",[actor.id]);
      const enquiries=await this.db.query("SELECT left(id::text,8) AS reference,topic,status,created_at FROM website_enquiries WHERE planner_account=$1 AND NOT EXISTS(SELECT FROM tickets WHERE enquiry=website_enquiries.id) ORDER BY created_at DESC LIMIT 50",[actor.id]);
      return {account:actor.id,email:actor.email,drafts,enquiries};
    }
    if(body.account!==actor.id)throw new ConflictException("Reconnect to your account.");
    if(action==="send"){
      const title=typeof body.projectTitle==="string"?body.projectTitle.trim():"";
      if(title.length>55||/[\r\n\0]/.test(title))throw new BadRequestException("Check the project title.");
      const result=await this.submitEnquiry(body,source,actor.id);
      if(title)await this.db.query("INSERT INTO client_projects(enquiry,title) VALUES($1,$2) ON CONFLICT DO NOTHING",[result.id,title]);
      return result;
    }
    const id=body.id;
    if(typeof id!=="string"||!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id))
      throw new BadRequestException("Invalid draft ID.");
    if(action==="delete"){
      if(body.revision!==undefined&&!Number.isSafeInteger(body.revision))throw new BadRequestException();
      const deleted=await this.db.query("DELETE FROM project_drafts WHERE account_id=$1 AND id=$2 AND ($3::integer IS NULL OR revision=$3) RETURNING id",[actor.id,id,body.revision??null]);
      if(body.revision!==undefined&&!deleted.length)throw new ConflictException("This draft changed. Reopen your plans.");
      return {id};
    }
    if(action!=="save"||!body.draft||typeof body.draft!=="object"||Array.isArray(body.draft))
      throw new BadRequestException("Invalid project.");
    const d=body.draft as Record<string,unknown>;
    const text=(value:unknown,max:number)=>typeof value==="string"&&value.length<=max&&!value.includes("\0");
    if(typeof d.step!=="number"||!Number.isInteger(d.step)||d.step<0||d.step>4||
       typeof d.goal!=="number"||!Number.isInteger(d.goal)||d.goal<(d.step===0?-1:0)||d.goal>5||
       !Array.isArray(d.features)||d.features.length>8||!d.features.every(v=>text(v,100))||
       !(d.override===null||text(d.override,900))||
       !Object.entries({name:55,stage:160,audience:75,details:260,when:60,budget:45,note:110}).every(([k,n])=>text(d[k],n)))
      throw new BadRequestException("Check your project details.");
    const {step,goal,name,stage,audience,details,features,when,budget,note,override}=d;
    const content=JSON.stringify({step,goal,name,stage,audience,details,features,when,budget,note,override});
    return this.db.transaction(async db=>{
      await db.query("SELECT id FROM accounts WHERE id=$1 FOR UPDATE",[actor.id]);
      if(body.revision!==undefined){
        if(!Number.isSafeInteger(body.revision))throw new BadRequestException();
        const [saved]=await db.query("UPDATE project_drafts SET content=$3,revision=revision+1,saved_at=now() WHERE account_id=$1 AND id=$2 AND revision=$4 RETURNING revision",[actor.id,id,content,body.revision]);
        if(!saved)throw new ConflictException("This draft changed on another device. Reopen it to see the latest version.");
        return {id,revision:saved.revision};
      }
      const [row]=await db.query("SELECT count(*) AS total FROM project_drafts WHERE account_id=$1",[actor.id]);
      if(Number(row.total)>=25)throw new ConflictException("Delete an account copy before saving another.");
      await db.query("INSERT INTO project_drafts(account_id,id,content) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING",[actor.id,id,content]);
      return {id};
    });
  }
  async submitEnquiry(body:Record<string,unknown>, source:string, plannerAccount:string|null=null) {
    if (Date.now() - this.enquiryWindow >= 600000) {
      this.enquiriesBySource.clear();
      this.enquiryWindow = Date.now();
      this.submissions = 0;
    }
    const count = this.enquiriesBySource.get(source) ?? 0;
    if (count >= 6 || this.submissions >= 300) throw new HttpException("Please wait before trying again.",429);
    const field = (key:string, max:number, min=1) => {
      const value = body[key];
      if (typeof value !== "string" || value.trim().length < min || value.length > max ||
          value.includes("\u0000") || (key !== "description" && /[\r\n]/.test(value)))
        throw new BadRequestException("Check the "+key+" field.");
      return value.trim();
    };
    const id=field("id",36), name=field("name",100), email=field("email",254);
    const company=field("company",100,0), topic=field("topic",60), description=field("description",900,10);
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id) ||
        !/^[a-z0-9._+'%-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email) || body.website ||
        !["Custom software","AI and workflow automation","Scaling business systems","Electronics",
          "Equipment automation","Connected system","Other project","Product support","Partnerships",
          "EmailPad pricing","VPS Launchpad pricing","Software quote","Electronics quote","Enterprise requirements"].includes(topic))
      throw new BadRequestException("Check your email and enquiry details.");
    this.enquiriesBySource.set(source,count+1);
    this.submissions++;
    const rows = await this.db.query(`INSERT INTO website_enquiries (id,name,email,company,topic,description,planner_account)
      VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(id) DO NOTHING RETURNING id`,[id,name,email,company,topic,description,plannerAccount]);
    if(rows.length)await alertProject(this.db,id,"New project enquiry","staff",plannerAccount);
    if (!rows.length) {
      const existing=await this.db.query(`SELECT id FROM website_enquiries WHERE id=$1 AND name=$2 AND email=$3 AND company=$4 AND topic=$5 AND description=$6 AND planner_account IS NOT DISTINCT FROM $7`,[id,name,email,company,topic,description,plannerAccount]);
      if (!existing.length) throw new ConflictException("Start a new enquiry.");
    }
    return {id};
  }
  async enquiries(actor:Account,status="All",page="1") {
    if (!["admin","owner"].includes(actor.platform_role)) throw new ForbiddenException("Admin access required.");
    if (!["All","New","In progress","Closed"].includes(status) || typeof page!=="string" || !/^[1-9]\d{0,5}$/.test(page))
      throw new BadRequestException("Invalid filter.");
    const rows = await this.db.query(`SELECT * FROM website_enquiries WHERE NOT EXISTS(SELECT FROM tickets WHERE enquiry=website_enquiries.id) AND ($1::text='All' OR status=$1)
      ORDER BY created_at DESC,id LIMIT 21 OFFSET $2`,[status,(Number(page)-1)*20]);
    return {items:rows.slice(0,20),more:rows.length>20};
  }
  async updateEnquiry(actor:Account,id:string,status:unknown) {
    if (!["admin","owner"].includes(actor.platform_role)) throw new ForbiddenException("Admin access required.");
    if (typeof status!=="string" || !["New","In progress","Closed"].includes(status) ||
        !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)) throw new BadRequestException("Invalid update.");
    const [row]=await this.db.query("UPDATE website_enquiries SET status=$2 WHERE id=$1 AND NOT EXISTS(SELECT FROM tickets WHERE enquiry=website_enquiries.id) RETURNING id,status",[id,status]);
    if (!row) throw new NotFoundException("Enquiry not found.");
    return row;
  }
  async adminDirectory(actor: Account, search = "", page = "1", view = "accounts") {
    if (!["admin","owner"].includes(actor.platform_role)) throw new ForbiddenException("Admin access required.");
    if (typeof search !== "string" || search.length > 254 || typeof page !== "string" || !/^[1-9]\d{0,5}$/.test(page))
      throw new BadRequestException("Invalid search or page.");
    const params = [search.trim(), (Number(page)-1)*25];
    const paginate = (rows: Record<string,unknown>[]) => ({ items: rows.slice(0,25), more: rows.length>25 });
    if (view === "workspaces") {
      return paginate(await this.db.query(`SELECT w.id,w.name,w.created_at,
        (SELECT string_agg(a.email,', ' ORDER BY a.email) FROM memberships m JOIN accounts a ON m.account_id=a.id
          WHERE m.workspace_id=w.id AND m.role='owner') AS owners,
        (SELECT count(*)::int FROM memberships m WHERE m.workspace_id=w.id) AS members,
        (SELECT count(*)::int FROM invitations i WHERE i.workspace_id=w.id AND i.accepted_at IS NULL AND i.expires_at>now()) AS pending,
        (SELECT array_agg(slug ORDER BY slug) FROM applications WHERE workspace_id=w.id) AS apps
        FROM workspaces w WHERE strpos(lower(w.name),lower($1))>0 OR EXISTS
          (SELECT FROM memberships m JOIN accounts a ON a.id=m.account_id WHERE m.workspace_id=w.id
            AND m.role='owner' AND strpos(lower(a.email),lower($1))>0)
        ORDER BY w.created_at DESC,w.id LIMIT 26 OFFSET $2`, params));
    }
    const audit = (limit:number) => this.db.query(`SELECT e.id,e.created_at,e.action,a.email AS actor,t.email AS target
        FROM platform_audit e JOIN accounts a ON a.id=e.actor_id JOIN accounts t ON t.id=e.target_id
        WHERE strpos(lower(concat_ws(' ',a.email,t.email,e.action)),lower($1))>0
        ORDER BY e.id DESC LIMIT $3 OFFSET $2`,[...params,limit]);
    if (view === "audit") return paginate(await audit(26));
    if (!["overview","applications","accounts","admins","sessions"].includes(view))
      throw new BadRequestException("Unknown admin section.");
    const [totals] = await this.db.query(`SELECT count(*)::int AS accounts,
      count(*) FILTER (WHERE platform_role <> 'user')::int AS admins,
      (SELECT count(*)::int FROM workspaces) AS workspaces,
      (SELECT count(DISTINCT account_id)::int FROM sessions WHERE expires_at>now()) AS active
      FROM accounts`);
    if (view === "overview" || view === "applications") {
      const enabled = await this.db.query<{slug:string; count:number; latest:Date}>(`
        SELECT slug,count(*)::int AS count,max(created_at) AS latest FROM applications GROUP BY slug`);
      const apps = products.map(({slug,name,category,icon,available,connected,stage}) => {
        const usage = enabled.find(row=>row.slug===slug);
        return {slug,name,category,icon,available,connected,stage,count:usage?.count ?? 0,latest:usage?.latest ?? null};
      });
      if (view === "applications") return {totals, apps};
      const growth = await this.db.query(`SELECT to_char(created_at AT TIME ZONE 'UTC','YYYY-MM-DD') AS day,
        count(*)::int AS count FROM accounts WHERE created_at >=
        ((now() AT TIME ZONE 'UTC')::date - 29) AT TIME ZONE 'UTC' GROUP BY 1 ORDER BY 1`);
      const recent = await this.db.query("SELECT id,name,email,created_at FROM accounts ORDER BY created_at DESC,id LIMIT 5");
      return {totals,apps,growth,recent,events:await audit(5)};
    }
    const rows = await this.db.query(`SELECT a.id,a.email,a.name,a.platform_role AS role,a.created_at,
      a.issuer=$3 AS eligible,
      (SELECT count(*)::int FROM memberships m WHERE m.account_id=a.id) AS workspaces,
      s.sessions,s.latest,s.expires
      FROM accounts a CROSS JOIN LATERAL (SELECT count(*)::int AS sessions,max(created_at) AS latest,
        max(expires_at) AS expires FROM sessions WHERE account_id=a.id AND expires_at>now()) s
      WHERE (strpos(lower(a.email),lower($1))>0 OR strpos(lower(a.name),lower($1))>0)
        AND ($4<>'admins' OR a.platform_role<>'user') AND ($4<>'sessions' OR s.sessions>0)
      ORDER BY (a.platform_role='owner') DESC,(a.platform_role='admin') DESC,a.created_at DESC,a.id
      LIMIT 26 OFFSET $2`, [...params, actor.issuer, view]);
    return { totals, users: rows.slice(0,25), more: rows.length>25, events: view === "accounts" ? await audit(20) : [] };
  }

  async administer(actor: Account, id: string, action: unknown) {
    return this.db.transaction(async tx => {
      const [current] = await tx.query<Account>("SELECT * FROM accounts WHERE id=$1 FOR UPDATE",[actor.id]);
      if (!current || current.platform_role === "user" || !current.issuer.startsWith("https://"))
        throw new ForbiddenException("Admin access required.");
      if (action !== "signout" && current.platform_role !== "owner")
        throw new ForbiddenException("Only the platform owner can change roles.");
      if (id === current.id) throw new ForbiddenException("You cannot change your own access.");
      const [target] = await tx.query<Account>("SELECT * FROM accounts WHERE id=$1 AND issuer=$2 AND platform_role <> 'owner' FOR UPDATE",[id,current.issuer]);
      if (!target) throw new NotFoundException("Verified account not found.");
      if (action === "signout" && target.platform_role !== "user")
        throw new ForbiddenException("This account is protected.");
      let label: string;
      if (action === "signout") {
        await tx.query("DELETE FROM sessions WHERE account_id=$1",[id]);
        label = "Ended app sessions";
      } else if (action === "grant" || action === "revoke") {
        const role = action === "grant" ? "admin" : "user";
        if (target.platform_role === role) throw new ConflictException("Role already changed. Refresh the directory.");
        await tx.query("UPDATE accounts SET platform_role=$1 WHERE id=$2",[role,id]);
        label = action === "grant" ? "Granted admin" : "Revoked admin";
      } else throw new BadRequestException("Unknown admin action.");
      await tx.query("INSERT INTO platform_audit(actor_id,target_id,action) VALUES($1,$2,$3)",[current.id,id,label]);
      return { message: label };
    });
  }

  async register(input: Record<string, unknown>) {
    const name = clean(input.name, "Name");
    const email = emailAddress(input.email);
    const password = input.password;
    if (
      typeof password !== "string" ||
      password.length < 10 ||
      password.length > 200
    )
      throw new BadRequestException("Use a password with 10–200 characters.");
    const salt = randomBytes(16).toString("hex");
    const passwordHash = `${salt}:${scryptSync(password, salt, 64).toString("hex")}`;
    try {
      return await this.db.transaction(async (tx) => {
        const [account] = await tx.query<Account>(
          "INSERT INTO accounts(id,issuer,subject,email,name,password_hash) VALUES($1,$2,$3,$4,$5,$6) RETURNING *",
          [randomUUID(), "local", randomUUID(), email, name, passwordHash],
        );
        await welcome(tx,account.id);
        await newWorkspace(tx, account.id, `${name.split(" ")[0]} Workspace`);
        return account;
      });
    } catch (error) {
      if ((error as { code?: string }).code === "23505")
        throw new ConflictException(
          "An account already exists for this email.",
        );
      throw error;
    }
  }
  async signIn(input: Record<string, unknown>) {
    const email = emailAddress(input.email);
    if (typeof input.password !== "string" || input.password.length > 200)
      throw new UnauthorizedException("Invalid email or password.");
    const [account] = await this.db.query<Account>(
      "SELECT * FROM accounts WHERE issuer=$1 AND lower(email)=$2",
      ["local", email],
    );
    const [salt, stored] = (
      account?.password_hash || `${"0".repeat(32)}:${"0".repeat(128)}`
    ).split(":");
    const valid = timingSafeEqual(
      scryptSync(input.password, salt, 64),
      Buffer.from(stored, "hex"),
    );
    if (!account || !valid)
      throw new UnauthorizedException("Invalid email or password.");
    return account;
  }
  async demo() {
    return this.ensureIdentity(
      "demo",
      "demo-user",
      "demo@dimarak.test",
      "Dimarak Demo",
    );
  }
  async createSession(account: Account, agent="") {
    const device=(agent.match(/Edg|Firefox|Chrome|Safari|Opera/i)?.[0]||"Browser")+" · "+(agent.match(/Android|iPhone|iPad|Windows|Macintosh|Linux/i)?.[0]||"Unknown OS");
    const token = randomBytes(32).toString("base64url");
    await this.db.query("DELETE FROM sessions WHERE expires_at <= now()");
    await this.db.query(
      "WITH s AS (INSERT INTO sessions(digest,account_id,expires_at,device) VALUES($1,$2,now()+interval '12 hours',$3) RETURNING account_id,device) INSERT INTO signins(account,device) SELECT account_id,device FROM s",
      [digest(token), account.id,device],
    );
    return token;
  }
  async session(token?: string): Promise<Account | null> {
    if (!token) return null;
    return (
      (
        await this.db.query<Account>(
          "SELECT a.* FROM sessions s JOIN accounts a ON a.id=s.account_id WHERE s.digest=$1 AND s.expires_at>now()",
          [digest(token)],
        )
      )[0] || null
    );
  }
  async logout(token?: string) {
    if (token)
      await this.db.query("DELETE FROM sessions WHERE digest=$1", [
        digest(token),
      ]);
  }
  async profile(account: Account) {
    return publicAccount(account);
  }
  async updateProfile(account: Account, input: Record<string, unknown>) {
    const [updated] = await this.db.query<Account>(
      "UPDATE accounts SET name=$1 WHERE id=$2 RETURNING *",
      [clean(input.name, "Display name"), account.id],
    );
    return publicAccount(updated);
  }
  async membership(account: Account, workspaceId: string, owner = false) {
    const [result] = await this.db.query<Workspace>(
      "SELECT w.id,w.name,w.created_at,coalesce(m.access_role,m.role) AS role FROM workspaces w JOIN memberships m ON m.workspace_id=w.id WHERE m.account_id=$1 AND w.id=$2",
      [account.id, workspaceId],
    );
    if (!result) throw new NotFoundException("Workspace not found.");
    if (owner && result.role !== "owner")
      throw new ForbiddenException("Workspace owner access is required.");
    return result;
  }
  async dashboard(account: Account, workspaceId?: string) {
    const workspaces = await this.db.query<Workspace>(
      "SELECT w.id,w.name,w.created_at,coalesce(m.access_role,m.role) AS role FROM workspaces w JOIN memberships m ON m.workspace_id=w.id WHERE m.account_id=$1 ORDER BY w.created_at",
      [account.id],
    );
    const workspace = workspaceId
      ? await this.membership(account, workspaceId)
      : workspaces[0];
    if (!workspace) throw new NotFoundException("No workspace found.");
    const installed = await this.db.query<{ slug: string; created_at: Date }>(
      "SELECT slug,created_at FROM applications WHERE workspace_id=$1",
      [workspace.id],
    );
    const members = await this.db.query<{
      id: string;
      name: string;
      email: string;
      role: string;
      created_at: Date;
    }>(
      "SELECT a.id,a.name,a.email,coalesce(m.access_role,m.role) AS role,m.projects,m.created_at FROM memberships m JOIN accounts a ON a.id=m.account_id WHERE m.workspace_id=$1 ORDER BY m.created_at",
      [workspace.id],
    );
    const invites =
      managers.includes(workspace.role)
        ? await this.db.query(
            "SELECT digest AS id,email,coalesce(access_role,role) AS role,projects,created_at,expires_at,accepted_at FROM invitations WHERE workspace_id=$1 AND accepted_at IS NULL AND expires_at>now() ORDER BY created_at DESC",
            [workspace.id],
          )
        : [];
    const daily = await this.db.query(
      `SELECT to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS day,
        count(*) FILTER (WHERE label LIKE '% preview enabled')::int AS apps,
        count(*) FILTER (WHERE label LIKE 'Team access %' OR label LIKE 'Invitation created for %' OR label LIKE '% joined the workspace')::int AS team,
        count(*)::int AS total
       FROM activity WHERE workspace_id=$1
         AND created_at >= (date_trunc('day', now() AT TIME ZONE 'UTC') - interval '29 days') AT TIME ZONE 'UTC'
       GROUP BY 1 ORDER BY 1`,
      [workspace.id],
    );
    const recent = await this.db.query(
      "SELECT id,label,created_at FROM activity WHERE workspace_id=$1 ORDER BY created_at DESC LIMIT 10",
      [workspace.id],
    );
    return {
      account: publicAccount(account),
      workspaces,
      workspace,
      planned:(await this.db.query("SELECT 1 FROM project_drafts WHERE account_id=$1 UNION ALL SELECT 1 FROM website_enquiries e WHERE planner_account=$1 AND NOT EXISTS(SELECT FROM tickets WHERE enquiry=e.id) LIMIT 1",[account.id])).length>0,
      roles:managers.includes(workspace.role)?await this.db.query("SELECT id,name,permissions FROM workspace_roles WHERE workspace_id=$1 ORDER BY name",[workspace.id]):[],
      billing: ["owner","billing"].includes(workspace.role)?(await this.db.query("SELECT billing_email FROM workspaces WHERE id=$1",[workspace.id]))[0]:undefined,
      products: products.filter(p=>["owner","admin","member"].includes(workspace.role)||(workspace.role!=="billing"&&p.slug==="vpspad")).map((product) => ({
        ...product,
        enabled: installed.some((item) => item.slug === product.slug),
      })),
      members: managers.includes(workspace.role)||workspace.role==="member"?members.map(m=>managers.includes(workspace.role)?m:{...m,projects:undefined}):members.filter(m=>m.id===account.id),
      invites,
      recent:["owner","admin","member"].includes(workspace.role)?recent:[],
      daily:["owner","admin","member"].includes(workspace.role)?daily:[],
    };
  }
  async createWorkspace(account: Account, input: Record<string, unknown>) {
    const name = clean(input.name, "Workspace name");
    const id = await this.db.transaction((tx) =>
      newWorkspace(tx, account.id, name),
    );
    return { id, name };
  }
  async renameWorkspace(
    account: Account,
    id: string,
    input: Record<string, unknown>,
  ) {
    await this.membership(account, id, true);
    const name = clean(input.name, "Workspace name");
    await this.db.transaction(async (tx) => {
      await tx.query("UPDATE workspaces SET name=$1 WHERE id=$2", [name, id]);
      await activity(tx, id, "Workspace renamed");
    });
    return { id, name };
  }
  async enableApplication(account: Account, id: string, slug: string) {
    await this.membership(account, id, true);
    const product = products.find((item) => item.slug === slug);
    if (!product || !product.available)
      throw new BadRequestException("This application is not yet available.");
    await this.db.transaction(async (tx) => {
      const enabled = await tx.query(
        "INSERT INTO applications(workspace_id,slug) VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING slug",
        [id, slug],
      );
      if (enabled.length)
        await activity(tx, id, `${product.name} preview enabled`);
    });
    return { enabled: true };
  }
  async projects(account:Account,id:string){
    const ws=await this.membership(account,id);
    if(!managers.includes(ws.role))throw new ForbiddenException();
    return directory(id);
  }
  async billing(account:Account,id:string,input:Record<string,unknown>){
    const email=emailAddress(input.email);
    const changed=await this.db.query("UPDATE workspaces SET billing_email=$3 WHERE id=$1 AND EXISTS(SELECT 1 FROM memberships WHERE workspace_id=$1 AND account_id=$2 AND coalesce(access_role,role) IN ('owner','billing')) RETURNING id",[id,account.id,email]);
    if(!changed.length)throw new ForbiddenException();
    return {email};
  }
  async customRole(account:Account,id:string,input:Record<string,unknown>){
    return this.db.transaction(async tx=>{
      if(await this.lockTeam(tx,id,account.id)!=="owner")throw new ForbiddenException();
      if(typeof input.remove==="string"){
        const active=await tx.query("SELECT 1 FROM memberships WHERE workspace_id=$1 AND access_role=$2 UNION SELECT 1 FROM invitations WHERE workspace_id=$1 AND access_role=$2 AND accepted_at IS NULL AND expires_at>now()",[id,input.remove]);
        if(active.length)throw new ConflictException("Reassign members and revoke pending invitations first.");
        await tx.query("DELETE FROM workspace_roles WHERE workspace_id=$1 AND id=$2",[id,input.remove]);
        await activity(tx,id,"Team access · "+account.email+" removed a custom role");
        return {removed:true};
      }
      const name=clean(input.name,"Role name",40),permissions=input.permissions;
      if(Object.hasOwn(roles,name.toLowerCase())||["repository contributor","billing manager"].includes(name.toLowerCase())||!Array.isArray(permissions)||permissions.some(p=>!roles.developer.includes(p)))throw new BadRequestException("Choose a unique role name and project permissions.");
      const key="custom-"+randomUUID();
      const saved=await tx.query("INSERT INTO workspace_roles VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING id",[id,key,name,JSON.stringify([...new Set(["view",...permissions])])]);
      if(!saved.length)throw new ConflictException("Role already exists.");
      await activity(tx,id,"Team access · "+account.email+" created "+name);
      return {id:key};
    });
  }
  private async lockTeam(tx: Queryable, id: string, actor: string) {
    await tx.query("SELECT id FROM workspaces WHERE id=$1 FOR UPDATE", [id]);
    const [owner] = await tx.query("SELECT coalesce(access_role,role) AS role FROM memberships WHERE workspace_id=$1 AND account_id=$2 AND coalesce(access_role,role) IN ('owner','admin')", [id,actor]);
    if (!owner) throw new ForbiddenException("Workspace manager access is required.");
    return String(owner.role);
  }

  async changeMember(account: Account, id: string, member: string, input: Record<string, unknown>) {
    const role=input.role;
    if(typeof role!=="string")
      throw new BadRequestException("Choose a valid workspace role.");
    return this.db.transaction(async tx=>{
      const actor=await this.lockTeam(tx,id,account.id);
      const projects=await assignment(tx,id,actor,role,input.projects);
      if(member===account.id) throw new ConflictException("Another owner must change your access.");
      const [target]=await tx.query<{role:string;email:string}>(
        "SELECT coalesce(m.access_role,m.role) AS role,a.email FROM memberships m JOIN accounts a ON a.id=m.account_id WHERE m.workspace_id=$1 AND m.account_id=$2",[id,member]);
      if(!target) throw new NotFoundException("Workspace member not found.");
      if(input.previous!==target.role) throw new ConflictException("Access changed. Refresh the team first.");
      if(role==="remove" && target.role==="owner")throw new ConflictException("Change this owner to Member before removing them.");
      if(actor!=="owner"&&managers.includes(target.role))throw new ForbiddenException();
      if(role==="remove"){
        await tx.query("DELETE FROM memberships WHERE workspace_id=$1 AND account_id=$2",[id,member]);
        for(const table of ["app_grants","app_launches"])
          await tx.query("DELETE FROM "+table+" WHERE workspace_id=$1 AND session_digest IN (SELECT digest FROM sessions WHERE account_id=$2)",[id,member]);
      }else{
        await tx.query("UPDATE memberships SET role=$3,access_role=$4,projects=$5 WHERE workspace_id=$1 AND account_id=$2",[id,member,role==='owner'?'owner':'member',['owner','member'].includes(role)?null:role,projects]);
      }
      if(managers.includes(target.role))await tx.query("DELETE FROM invitations WHERE workspace_id=$1 AND created_by=$2 AND accepted_at IS NULL",[id,member]);
      await activity(tx,id,"Team access · "+account.email+" changed "+target.email+" from "+target.role+" to "+(role==="remove"?"removed":role));
      return {role};
    });
  }

  async invite(account: Account, id: string, input: Record<string, unknown>) {
    const role=input.role===undefined?"member":input.role;
    if(typeof role!=="string"||role==="remove")throw new BadRequestException("Invalid role.");
    const email=emailAddress(input.email);
    const token=randomBytes(32).toString("base64url");
    await this.db.transaction(async tx=>{
      const actor=await this.lockTeam(tx,id,account.id);
      const projects=await assignment(tx,id,actor,role,input.projects);
      if(actor!=="owner"&&(await tx.query("SELECT 1 FROM invitations WHERE workspace_id=$1 AND lower(email)=$2 AND accepted_at IS NULL AND expires_at>now() AND coalesce(access_role,role) IN ('admin','owner')",[id,email])).length)throw new ForbiddenException();
      const existing=await tx.query("SELECT 1 FROM memberships m JOIN accounts a ON a.id=m.account_id WHERE m.workspace_id=$1 AND lower(a.email)=$2",[id,email]);
      if(existing.length)throw new ConflictException("This person is already a member.");
      await tx.query("DELETE FROM invitations WHERE workspace_id=$1 AND lower(email)=$2 AND accepted_at IS NULL",[id,email]);
      await tx.query("INSERT INTO invitations(digest,workspace_id,email,created_by,expires_at,role,access_role,projects) VALUES($1,$2,$3,$4,now()+interval '7 days',$5,$6,$7)",[digest(token),id,email,account.id,role==='owner'?'owner':'member',['owner','member'].includes(role)?null:role,projects]);
      await activity(tx,id,"Invitation created for "+email+" · "+role+" by "+account.email);
    });
    return {token,email,role};
  }
  async revokeInvite(account: Account, id: string, inviteId: string) {
    const actor=await this.membership(account,id);
    if(!managers.includes(actor.role))throw new ForbiddenException();
    await this.db.query(
      "DELETE FROM invitations WHERE digest=$1 AND workspace_id=$2 AND accepted_at IS NULL AND ($3='owner' OR coalesce(access_role,role) NOT IN ('owner','admin'))",
      [inviteId, id,actor.role],
    );
    return { revoked: true };
  }
  async acceptInvite(account: Account, token: unknown) {
    if (typeof token !== "string" || token.length > 100)
      throw new BadRequestException("Invalid invitation.");
    return this.db.transaction(async (tx) => {
      const [source]=await tx.query<{workspace_id:string;created_by:string}>(
        "SELECT workspace_id,created_by FROM invitations WHERE digest=$1 AND email=$2 AND accepted_at IS NULL AND expires_at>now()",[digest(token),account.email.toLowerCase()]);
      if(!source)throw new BadRequestException("Invalid or expired invitation.");
      await this.lockTeam(tx,source.workspace_id,source.created_by);
      const [invite] = await tx.query<{ workspace_id: string; email: string; role:string;access_role:string|null;projects:string[] }>(
        "UPDATE invitations SET accepted_at=now() WHERE digest=$1 AND email=$2 AND accepted_at IS NULL AND expires_at>now() RETURNING workspace_id,email,role,access_role,projects",
        [digest(token), account.email.toLowerCase()],
      );
      if (!invite)
        throw new BadRequestException(
          "Invitation expired, was already accepted, or belongs to a different email address.",
        );
      await tx.query(
        "INSERT INTO memberships(workspace_id,account_id,role,access_role,projects) VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING",
        [invite.workspace_id, account.id, invite.role,invite.access_role,JSON.stringify(invite.projects)],
      );
      await activity(
        tx,
        invite.workspace_id,
        `${account.name} joined the workspace`,
      );
      return { workspaceId: invite.workspace_id };
    });
  }
}
