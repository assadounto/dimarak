"use client";
import { Printer } from "lucide-react";

export function PrintPolicy(){
  return <button type="button" onClick={()=>window.print()}><Printer size={18}/>Print or save PDF</button>;
}
