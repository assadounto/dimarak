"use client";
import { FolderGit2,ArrowRight as EntryArrow, ArrowUpRight as HelpArrow, LockKeyhole as EntryLock } from "lucide-react";
import { ProductShell } from "../../../../packages/ui/ProductShell";

import { useEffect, useReducer, useState } from "react";
import {
  Gate,
  Heading,
  Table,
  request,
  useDashboard,
  type Workspace,
} from "../../../../packages/ui/Dashboard";
import {Assigned,type SharedProject} from "./Assigned";
import { StackProject } from "./StackProject";
import {MaintenanceHistory} from "./DangerZone";
import { ProjectPage } from "./Operations";
import { useWorkflows } from "./Workflows";
import type { Project as Plan } from "./PlanForm";
import { DeploymentOverview } from "./DeploymentOverview";
import { repositoryList } from "./repositories";
import { Guide } from "./Guide";

const items = {
  overview: "Overview",
  projects: "Projects",
  agents: "VPS servers",
  marketplace:"Marketplace",
  github: "GitHub",
  guide: "Setup guide",
};

import {Marketplace} from "./Marketplace";
import { Servers, type Agent } from "./Servers";
type Data = { assigned?:SharedProject[]; observations?:{plan:string;env:string;app:string;summary:string;checked:number;mail:string}[]; workspace: Workspace & {platformOwner?:boolean;permissions?:string[]}; plans: Plan[]; agents: Agent[] };

function Plans({ plans, agents, owner }: { plans: Plan[]; agents:Agent[]; owner: boolean }) {
  const stacks=agents.flatMap(agent=>(agent.links||[]).map(link=>({agent,link})));
  if (!plans.length && !stacks.length)
    return (
      <div className="empty">
        <div className="empty-icon"><FolderGit2 size={24}/></div>
        <h3>No deployment plans yet</h3>
        <p>Connect a GitHub project, set its environment and prepare it for your VPS.</p>
        {owner && (
          <button className="button primary" data-action="create">
            Create project
          </button>
        )}
      </div>
    );
  return (
    <Table columns={["Project", "VPS", "Environments", "Status", "Updated", ""]}>
      {stacks.map(({link,agent})=><tr key={link.id}>
        <td><a className="project-link" href={"#projects/"+link.id}><strong>{link.name}</strong></a><small>Launchpad CLI stack</small></td>
        <td>{agent.address}</td><td>Compose</td><td><span className="badge">Linked</span></td>
        <td>{new Date(link.linked).toLocaleDateString()}</td>
        <td><a className="button link" href={"#projects/"+link.id}>Open project →</a></td>
      </tr>)}
      {plans.map(({ plan, id, updatedAt }) => (
        <tr key={id}>
          <td>
            <a className="project-link" href={"#projects/"+id}><strong>{plan.app}</strong></a>
            <small>{plan.repository}</small>
          </td>
          <td>
            {plan.vps}
            <small>SSH port {plan.sshPort}</small>
          </td>
          <td>{plan.environments.length}</td>
          <td>
            <span className="badge">● Plan ready</span>
          </td>
          <td>
            {new Date(updatedAt).toLocaleDateString(undefined, {
              month: "short",
              day: "numeric",
              year: "numeric",
            })}
          </td>
          <td>
            <a className="button link" href={"#projects/"+id}>Open project →</a>
          </td>
        </tr>
      ))}
    </Table>
  );
}
function Projects({
  canManage,
  plans,
  owner,
  agents,
  overview,
}: {
  plans: Plan[];
  owner: boolean;
  agents: Agent[];
  overview: boolean;
  canManage:boolean;
}) {
  if (overview) return <DeploymentOverview plans={plans} owner={owner} agents={agents} />;
  return (
    <>
      <Heading title="Projects" description="Open a project to manage deployments, domains and settings.">
        {owner && (
          <>
            <button data-action="import" className="button secondary">
              Import from server
            </button>
            <button className="button primary" data-action="create">
              ＋ Create project
            </button>
          </>
        )}
      </Heading>
      <section className="panel">
        <div className="panel-heading">
          <h2>
            All projects <span className="count">{plans.length+agents.reduce((n,a)=>n+(a.links?.length||0),0)}</span>
          </h2>
        </div>
        <Plans agents={agents} plans={plans} owner={owner} />
      </section>
      {canManage&&<MaintenanceHistory/>}
    </>
  );
}
type Github = { canRegister: boolean; platformReady: boolean; legacy: boolean; configured: boolean; connected: boolean; login: string; installUrl: string };
type Installation = { id:number; login:string; url:string };
function Integration({ owner, plans }: { owner: boolean; plans: Plan[] }) {
  const [github,setGithub] = useState<Github>();
  const [repos,setRepos] = useState<{fullName:string;private:boolean;defaultBranch:string}[]>();
  const [installs,setInstalls] = useState<Installation[]>([]);
  const [error,fail] = useState("");
  const [busy,setBusy] = useState(false);
  const [revision,reload] = useReducer(n=>n+1,0);
  const [account,setAccount] = useState("");
  const [query,setQuery] = useState("");
  useEffect(()=>{
    let alive=true;
    const reason = new URLSearchParams(location.search).get("github");
    if(reason) history.replaceState(null,"",location.pathname+"#github");
    fail(reason ? "GitHub "+reason+" did not finish. Try again in this browser as the workspace owner." : "");
    setRepos(undefined);
    async function load(){
      const result=await request<Github>("/api/github");
      if(!alive)return;
      setGithub(result);
      if(!result.connected)return;
      const [projects,accounts] = await Promise.all([
        request<{repositories:NonNullable<typeof repos>}>("/api/github/repositories"),
        owner ? request<{installations:Installation[]}>("/api/github/installations") : Promise.resolve({installations:[]}),
      ]);
      if(alive){setRepos(projects.repositories); setInstalls(accounts.installations);}
    }
    void load().catch(e=>alive&&fail(e.message));
    return ()=>{alive=false;};
  },[revision,owner]);
  async function register(){
    setBusy(true);fail("");
    try {
      const result=await request<{state:string;manifest:object}>("/api/github/register",{});
      const form=document.createElement("form");
      form.method="POST";
      form.action="https://github.com/settings/apps/new?state="+encodeURIComponent(result.state);
      const input=document.createElement("input");
      input.type="hidden"; input.name="manifest"; input.value=JSON.stringify(result.manifest);
      form.append(input); document.body.append(form); form.submit(); form.remove();
    } catch(e){ fail((e as Error).message); }
    finally {setBusy(false);}
  }
  const { accounts, active, matches: filtered } = repositoryList(repos ?? [], account, query);
  return <>
    <Heading title="GitHub" description="Choose which repositories VPS Launchpad can read for this workspace."/>
    {error&&<p role="alert" className="form-error">{error} <button className="button secondary" onClick={reload}>Retry</button></p>}
    {!github ? (!error&&<p role="status">Checking GitHub…</p>) :
      <section className="panel github-settings">
        <div className="github-row">
          <h2>{github.connected?"Connected as "+github.login:"Connect GitHub"}</h2>
          <span className="chip">Read-only access</span>
        </div>
        {!owner && !github.connected && <p>Ask your workspace owner to connect GitHub.</p>}
        {github.canRegister && !github.platformReady && <>
          <p>Create the Dimarak GitHub App once for all workspaces. Each workspace owner will authorize their own GitHub account. Continuing through authorization will connect this workspace.</p>
          <button className="button primary" disabled={busy} onClick={register}>{busy?"Opening GitHub…":"Set up Dimarak GitHub App"}</button>
        </>}
        {owner && !github.configured && !github.canRegister && <p>GitHub connections will be available once the Dimarak platform owner finishes setup.</p>}
        {owner && github.legacy && github.platformReady && <>
          <p>This workspace still uses a private app. Switching replaces the connection after you authorize Dimarak on GitHub. You may need to select repositories again.</p>
          <button className="button secondary" data-action="github-connect">Switch to Dimarak GitHub App</button>
        </>}
        {owner && github.platformReady && !github.connected && <>
          <p>Authorize Dimarak with your GitHub account, then install the app on the repositories you want this workspace to access.</p>
          <button className="button primary" data-action="github-connect">Connect GitHub</button>
        </>}
        {owner && github.connected && <>
          <p>Choose <strong>Only select repositories</strong> on GitHub, then return here and refresh the list.</p>
          <div className="github-actions">
            {installs.map(item=><a key={item.id} className="button secondary" href={item.url} target="_blank" rel="noreferrer">Manage {item.login} repositories ↗</a>)}
            <a className="button primary" href={github.installUrl} target="_blank" rel="noreferrer">Install GitHub App ↗</a>
            <button className="button secondary" onClick={reload}>Refresh repositories</button>
            {error&&github.platformReady&&!github.legacy&&<button className="button secondary" data-action="github-connect">Reconnect</button>}
            <button className="button link" data-action="github-disconnect">Disconnect</button>
          </div>
        </>}
      </section>}
    {github?.connected&&<section className="panel github-settings">
      <div className="github-row">
        <h2 aria-live="polite">Repositories {repos && "(" + filtered.length + (filtered.length !== repos.length ? " of " + repos.length : "") + ")"}</h2>
        {!!repos?.length && <div className="github-actions repo-filters">
          <select aria-label="Filter by GitHub account" value={active} onChange={e=>setAccount(e.target.value)}>
            <option value="">All accounts ({repos.length})</option>
            {accounts.map(([login,count])=><option key={login} value={login}>{login} ({count})</option>)}
          </select>
          <input type="search" placeholder="Search repositories" aria-label="Search repositories" value={query} onChange={e=>setQuery(e.target.value)}/>
          {(active || query) && <button className="button link" onClick={()=>{setAccount("");setQuery("");}}>Clear filters</button>}
        </div>}
      </div>
      {!repos&&!error&&<p role="status">Loading repositories…</p>}
      {repos?.length===0&&<p>Install the app on at least one repository, then refresh repositories.</p>}
      {!!repos?.length&&!filtered?.length&&<p>No matching repositories.</p>}
      {filtered?.map(repo=><div className="github-row github-repo" key={repo.fullName}>
        <div><strong>{repo.fullName}</strong><p>{repo.private?"Private":"Public"} · {repo.defaultBranch}</p></div>
        {owner&&<div className="github-actions">
          {plans.filter(p=>p.plan.repository.toLowerCase()===repo.fullName.toLowerCase()).map(p=>
            <a key={p.id} className="button primary" href={"#projects/"+p.id}>Manage {p.plan.app}</a>)}
          <button className="button secondary" data-action="create" data-repository={repo.fullName}>Create project</button>
        </div>}
      </div>)}
    </section>}
  </>;
}

export default function Launchpad() {
  const { data, refresh, session, error } = useDashboard<Data>("/api/plans", 10000);
  const [route,setRoute]=useState("overview");
  useEffect(()=>{
    const sync=()=>{setRoute(location.hash.slice(1));window.scrollTo(0,0);};
    sync();
    window.addEventListener("hashchange",sync);
    return ()=>window.removeEventListener("hashchange",sync);
  },[]);
  const [section,id,tab,deployment] = route.split("/");
  const page = Object.hasOwn(items,section) ? section as keyof typeof items : "overview";
  // Keep the active section visible when a detail menu switches to a horizontal strip.
  const loaded=!!data;
  useEffect(()=>{
    const link=document.querySelector<HTMLElement>("#view :is(.host-nav,.px-nav) a[aria-current]");
    const nav=link?.parentElement;
    if(!link||!nav)return;
    function reveal(){
      if(!nav||!link||nav.scrollWidth<=nav.clientWidth)return;
      const bounds=nav.getBoundingClientRect(),item=link.getBoundingClientRect();
      if(item.left<bounds.left+4||item.right>bounds.right-4){
        nav.scrollLeft+=item.left-bounds.left+(item.width-nav.clientWidth)/2;
      }
    }
    const observer=new ResizeObserver(reveal);
    observer.observe(nav);
    reveal();
    return ()=>observer.disconnect();
  },[route,loaded]);
  const host=data?.agents.find(a=>a.links?.some(l=>l.id===id));
  const stack=host?.links?.find(l=>l.id===id);
  const project = page==="projects" && id ? data?.plans.find(p=>p.id===id) : undefined;
  useEffect(()=>{document.title=(project ? project.plan.app+" · " : "")+"VPS Launchpad | Dimarak";},[project?.plan.app]);
  const [revision, reload] = useReducer((n) => n + 1, 0);
  const owner = ["owner","admin"].includes(data?.workspace.role||"");
  const { modal, onClick, notice, actions } = useWorkflows(data?.plans, owner, refresh, reload, data?.agents ?? [],data?.workspace.platformOwner===true);
  if(data?.assigned)return <ProductShell product="vpspad" portal={session?.portal} items={{projects:"Assigned projects"}} page="projects" workspace={data.workspace} integrated mode="Assigned projects" refresh={refresh} onClick={onClick}>
    <Assigned projects={data.assigned} id={id} permissions={data.workspace.permissions||[]}/>
  </ProductShell>;
  if (!data && session && !session.authenticated && session.portal) {
    const portal = new URL(session.portal, location.href);
    portal.searchParams.set("open", "vpspad");
    return (
      <main className="vps-entry">
        <header>
          <a href="/" className="vps-wordmark"><img src="/mark.svg" alt="" width="19" height="36"/>VPS Launchpad</a>
          <a href="/support">Get help <HelpArrow size={17} aria-hidden="true"/></a>
        </header>
        <div className="vps-connect">
          <img alt="" width="600" height="460" src="/launchpad-hero.svg"/>
          <div>
            <span className="vps-kicker"><EntryLock size={16} aria-hidden="true"/> Workspace sign-in</span>
            <h1>Sign in to<br/>VPS Launchpad</h1>
            <p>Connect your Dimarak workspace to manage servers, deploy projects from GitHub and check release logs.</p>
            <a className="vps-continue" href={portal.href}>Continue with Dimarak Accounts <EntryArrow size={20} aria-hidden="true"/></a>
            {error && <p role="alert">{error} <button onClick={()=>void refresh()}>Try again</button></p>}
          </div>
        </div>
        <footer><a href="/">← Back to VPS Launchpad</a><a href="/privacy">Privacy</a><a href="/terms">Terms</a></footer>
      </main>
    );
  }
  return (
    <>
      {!data ? (
        <Gate product="vpspad" session={session} error={error} refresh={refresh} />
      ) : (
        <>
          <ProductShell
            product="vpspad" portal={session?.portal}
            items={items}
            page={page}
            workspace={data.workspace}
            integrated
            mode="Developer preview"
            refresh={refresh}
            onClick={onClick}
          >
            <div className="content">
              {page==="overview"&&!!data.observations?.length&&<section className="panel">
                <h2>Monitoring</h2>{data.observations.map(s=><div key={s.plan+s.env} className="vps-line">
                  <a href={"#projects/"+s.plan+"/settings"}>{s.app} · {s.env}</a>
                  <span className={s.summary==="Healthy"?"badge":"chip"}>{s.summary}</span>
                  <small>{new Date(s.checked).toLocaleString()} {s.mail}</small>
                </div>)}</section>}
              {notice && (
                <div id="notice" className="notice" role="status">
                  {notice}
                </div>
              )}
              {error && <p role="alert">{error}</p>}
              <section id="view" aria-live="polite">
                {page==="projects" && id ? project ?
                  <ProjectPage canManage={data.workspace.role==="owner"} deployment={tab==="deployments"?deployment:undefined} plans={data.plans} agent={owner?data.agents.find(a=>a.address===project.plan.vps):undefined} key={id} project={project} tab={tab} owner={owner} platformOwner={data.workspace.platformOwner===true}
                    refreshProject={refresh} {...actions(project)} />
                  : owner && host && stack ? <StackProject key={id} agent={host} link={stack} refresh={refresh}/>
                  : <div className="empty"><h2>Project unavailable</h2><p>Check your workspace or return to the project list.</p><a className="button secondary" href="#projects">All projects</a></div>
                  : page === "guide" ? (
                  <>
                    <Heading
                      title="Setup guide"
                      description="Connect a VPS and deploy from the Dimarak console."
                    />
                    <Guide />
                  </>
                ) : page === "marketplace" ? (
                  <Marketplace agents={data.agents} owner={owner} refresh={refresh}/>
                ) : page === "agents" ? (
                  <Servers canSync={data.workspace.role==="owner"} id={id} tab={tab} plans={data.plans} agents={data.agents} owner={owner} refresh={refresh} />
                ) : page === "github" ? (
                  <Integration plans={data.plans} key={page + revision} owner={owner} />
                ) : (
                  <Projects canManage={data.workspace.role==="owner"} agents={data.agents} plans={data.plans} owner={owner} overview={page === "overview"} />
                )}
              </section>
            </div>
            <footer>
              © 2026 Dimarak Software &amp; Electronics{" "}
              <span>VPS Launchpad · Developer preview</span>
            </footer>
          </ProductShell>
          {modal}
        </>
      )}
    </>
  );
}
