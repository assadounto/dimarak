import {BadRequestException,ForbiddenException,ServiceUnavailableException} from "@nestjs/common";
import {serviceSecret} from "./catalog.js";
import type {Queryable} from "./database.js";

export const roles:Record<string,string[]>={owner:[],admin:[],member:[],billing:[],viewer:["view"],contributor:["view","authorize"],deployer:["view","deploy"],developer:["view","authorize","deploy","domains"]};
export const managers=["owner","admin"];
export async function directory(id:string){
 const key=serviceSecret("vpspad");
 if(key.length<32)throw new ServiceUnavailableException("VPS Pad is not configured.");
 try{
   const res=await fetch((process.env.VPSPAD_INTERNAL_URL||"http://launchpad:3044")+"/internal/project-list",{
     method:"POST",redirect:"error",headers:{"content-type":"application/json",authorization:"Bearer "+key},
     body:JSON.stringify({workspaceId:id}),signal:AbortSignal.timeout(5000)});
   if(!res.ok)throw Error();
   return await res.json() as {id:string;name:string}[];
 }catch{throw new ServiceUnavailableException("Could not load VPS Pad projects. Try again.");}
}
export async function assignment(tx:Queryable,id:string,actor:string,role:string,projects:unknown){
 if(actor!=="owner"&&managers.includes(role))throw new ForbiddenException("Only owners can grant administrator access.");
 if(role==="remove"||managers.includes(role)||role==="member"||role==="billing"){
   if(Array.isArray(projects)&&projects.length)throw new BadRequestException("Choose a project role to restrict access.");
   return "[]";
 }
 if(!Object.hasOwn(roles,role)&&!(await tx.query("SELECT id FROM workspace_roles WHERE workspace_id=$1 AND id=$2",[id,role])).length)
   throw new BadRequestException("Invalid workspace role.");
 if(!Array.isArray(projects)||!projects.length||projects.length>200||projects.some(p=>typeof p!=="string"))throw new BadRequestException("Select at least one project.");
 const available=new Set((await directory(id)).map(p=>p.id));
 if(projects.some(p=>!available.has(p)))throw new BadRequestException("Select projects from this workspace.");
 return JSON.stringify([...new Set(projects)].sort());
}
