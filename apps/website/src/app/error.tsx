"use client";
import { RefreshCw } from "lucide-react";

export default function PageError({reset}:{reset:()=>void}){
  return <main className="lost">
    <RefreshCw size={60} aria-hidden="true"/>
    <strong>Dimarak</strong>
    <h1>This page couldn’t load.</h1>
    <p>Try loading it again or return to the homepage.</p>
    <button className="pill" onClick={reset}>Try again</button>
    <a href="/">Back to home</a>
  </main>;
}
