import { ArrowUpRight, ShoppingBag, Heart, Headphones, Camera, Watch, Mail, Server, MapPin } from "lucide-react";

function Storefront(){
  return <div className="work-art work-shop" aria-hidden="true">
    <div className="work-store">
      <div><ShoppingBag/> Xonbay <Heart/></div>
      <strong>Explore shops</strong>
      <div className="work-items">{[Headphones,Watch,Camera].map((Icon,i)=>
        <span key={i}><Icon strokeWidth={1.6}/></span>)}</div>
    </div>
    <span className="work-badge"><ShoppingBag/> Marketplace</span>
  </div>;
}

function Homeland(){
  return <div className="work-art work-land" aria-hidden="true">
    <svg viewBox="0 0 480 300" preserveAspectRatio="xMidYMid slice">
      <circle cx="348" cy="95" r="52" fill="#ffdb71"/>
      <path fill="#8ad3ae" d="M0 140Q96 65 240 165T480 112V300H0Z"/>
      <path fill="#3fa99b" d="M0 210Q185 199 307 142T480 151V300H0Z"/>
      <path fill="#127d78" d="M0 148Q102 155 266 219T480 180V300H0Z"/>
      <path fill="#075557" d="M0 260Q82 197 234 240T480 208V300H0Z"/>
      <path d="M56 162Q142 -62 330 135" fill="none" stroke="#fff" strokeWidth="3" strokeDasharray="6 7"/>
      <circle cx="56" cy="162" r="7" fill="white"/>
      <path d="M330 141q-24-26-24-40a24 24 0 0 1 48 0q0 14-24 40" fill="#095551"/>
      <circle cx="330" cy="100" r="9" fill="#fff"/>
    </svg>
    <strong>Homeland.Fund</strong>
    <span className="work-badge"><MapPin/> Local development</span>
  </div>;
}

export function Portfolio(){
  return <>
    <section className="wrap block work-intro">
      <div><small>Our mission</small><h2>Make everyday work easier.</h2></div>
      <div><p>For a shop owner, that might mean putting a catalogue online. For a technician, it might mean knowing a sensor has gone quiet before driving out to a site.</p>
      <p>At Dimarak, we start with the people doing the work. Our software and electronics teams turn those conversations into prototypes, then test them with the people who will use them.</p></div>
    </section>
    <section className="wrap work-show" id="work">
      <small>Selected work</small><h2>Projects we’ve built</h2>
      <div className="work-pair">
        <a href="https://xonbay.com/">
          <Storefront/>
          <div><small>Commerce · Web &amp; app</small><h3>Xonbay <ArrowUpRight/></h3>
          <p>We built Xonbay’s website and app for the Ghanaian marketplace. Shoppers can browse products, find local sellers and visit their shops. Businesses can put their catalogue online.</p>
          <b>Explore xonbay.com ↗</b></div>
        </a>
        <a href="https://homeland.fund/">
          <Homeland/>
          <div><small>Diaspora · Platform concept</small><h3>Homeland.Fund <ArrowUpRight/></h3>
          <p>We built Homeland.Fund to explore how people living abroad could participate in local development back home. The concept brings projects across countries into one place.</p>
          <b>Visit homeland.fund ↗</b></div>
        </a>
      </div>
    </section>
    <section className="wrap block work-own">
      <small>Our own products</small>
      <div className="work-pair">
        <a href="/products/emailpad"><Mail/><div><h3>EmailPad ↗</h3><p>Send customer emails from your app and trace delivery events.</p></div></a>
        <a href="/products/vpspad"><Server/><div><h3>VPS Launchpad ↗</h3><p>Deploy from GitHub and manage applications on your own server.</p></div></a>
      </div>
    </section>
  </>;
}
