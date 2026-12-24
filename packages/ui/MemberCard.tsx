import { ArrowUpRight } from "lucide-react";

export type Member = {
  name: string;
  role: string;
  bio: string;
  position: number;
  linkedin: string;
  github: string;
  photo?: string;
};

export function MemberCard({person}: {person: Member}) {
  const initials = person.name.trim().split(/\s+/).slice(0, 2).map(word=>word[0]).join("").toUpperCase();
  return <article className="member-card">
    <div className="member-art" aria-hidden="true">
      {person.photo ? <img alt="" loading="lazy" decoding="async" width="512" height="512" src={person.photo}/> :
        <span>{initials || "D"}</span>}
    </div>
    <div className="member-copy">
      <h3>{person.name || "Full name"}</h3>
      <strong>{person.role || "Role"}</strong>
      {person.bio && <p>{person.bio}</p>}
      {(person.linkedin || person.github) && <div className="member-links">
        {([["LinkedIn",person.linkedin],["GitHub",person.github]] as const).map(([label,url])=>
          /^https:\/\/(www\.)?(linkedin|github)\.com\//i.test(url) &&
          <a href={url} key={label} target="_blank" rel="noopener noreferrer" aria-label={person.name+" on "+label}>
            {label}<ArrowUpRight size={16} aria-hidden="true"/>
          </a>)}
      </div>}
    </div>
  </article>;
}
