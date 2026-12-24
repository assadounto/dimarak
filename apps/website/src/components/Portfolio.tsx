import { Mail, Server } from "lucide-react";
import { Projects } from "./Projects";

export function Portfolio(){
  return <>
    <section className="wrap block work-intro">
      <div><small>Our mission</small><h2>Make everyday work easier.</h2></div>
      <div><p>For a shop owner, that might mean putting a catalogue online. For a technician, it might mean knowing a sensor has gone quiet before driving out to a site.</p>
      <p>At Dimarak, we start with the people doing the work. Our software and electronics teams turn those conversations into prototypes, then test them with the people who will use them.</p></div>
    </section>
    <section className="wrap work-show" id="work">
      <small>Selected work</small><h2>Projects we’ve built</h2>
      <Projects featured/>
      <a className="pill" href="/portfolio">View portfolio →</a>
    </section>
    <section className="wrap block work-own">
      <small>Our own products</small>
      <div className="work-pair">
        <a href="https://emailpad.dimarak.com/"><Mail/><div><h3>EmailPad ↗</h3><p>Send customer emails from your app and trace delivery events.</p></div></a>
        <a href="https://vps.dimarak.com/"><Server/><div><h3>VPS Launchpad ↗</h3><p>Deploy from GitHub and manage applications on your own server.</p></div></a>
      </div>
    </section>
  </>;
}
