import { Compass } from "lucide-react";
export const metadata = { title:"Page not found", robots:{index:false} };

export default function NotFound(){
  return <main className="lost">
    <Compass size={64} aria-hidden="true"/>
    <strong>Dimarak · 404</strong>
    <h1>We couldn’t find that page.</h1>
    <p>The address may have changed. Explore our products or start again from home.</p>
    <a className="pill" href="/">Back to home</a>
    <a href="/products">Explore products</a>
  </main>;
}
