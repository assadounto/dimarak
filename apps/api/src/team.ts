import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import type { Account } from "./accounts.js";
import type { Database } from "./database.js";

function requireAdmin(actor: Account) {
  if (actor.platform_role !== "owner" && actor.platform_role !== "admin")
    throw new ForbiddenException("Admin access required.");
}

async function portrait(value: unknown) {
  if (value === "") return "";
  if (typeof value !== "string" || value.length > 86000 || !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(value))
    throw new BadRequestException("Choose a valid portrait.");
  try {
    const input = Buffer.from(value.slice(value.indexOf(",") + 1), "base64");
    const image = sharp(input, { limitInputPixels: 1024 * 1024, failOn: "warning" });
    if ((await image.metadata()).format !== "jpeg") throw Error();
    const output = await image.rotate().resize(512, 512).webp({ quality: 84 }).toBuffer();
    return "data:image/webp;base64," + output.toString("base64");
  } catch {
    throw new BadRequestException("We couldn't read this photo. Choose another image.");
  }
}

export class Team {
  constructor(private readonly db: Database) {}

  async published() {
    return this.db.query(`SELECT id, published - 'photo' AS profile,
       COALESCE(published->>'photo','') <> '' AS portrait
       FROM team_members WHERE published IS NOT NULL
       ORDER BY (published->>'position')::int, published->>'name', id`);
  }

  async photo(id: string) {
    const [row] = await this.db.query<{photo:string}>(
      "SELECT published->>'photo' AS photo FROM team_members WHERE id=$1 AND published IS NOT NULL", [id]);
    if (!row?.photo) throw new NotFoundException();
    return Buffer.from(row.photo.split(",")[1], "base64");
  }

  drafts(actor: Account) {
    requireAdmin(actor);
    return this.db.query(`SELECT id, draft, revision, published IS NOT NULL AS live,
      draft IS DISTINCT FROM published AS changed FROM team_members
      ORDER BY (draft->>'position')::int, draft->>'name', id`);
  }

  async edit(actor: Account, body: Record<string, unknown>) {
    requireAdmin(actor);
    const {action, id, revision} = body;
    if (typeof id !== "string" || id.length > 36 || typeof revision !== "number" ||
        !Number.isSafeInteger(revision) || revision < 0 || (revision === 0) !== (id === ""))
      throw new BadRequestException("Invalid member or revision.");
    let rows;
    if (action === "save") {
      const text = (key: string, max: number, required = false) => {
        const value = body[key] ?? "";
        if (typeof value !== "string" || value.length > max || value.includes("\0") || (required && !value.trim()))
          throw new BadRequestException("Check the " + key + " field.");
        return value.trim();
      };
      const link = (key: string, host: string) => {
        const value = text(key, 300);
        if (!value) return "";
        let url;
        try { url = new URL(value); } catch { throw new BadRequestException("Check the " + key + " link."); }
        if (url.protocol !== "https:" || ![host, "www."+host].includes(url.hostname) || url.username || url.password || url.port || url.pathname === "/")
          throw new BadRequestException("Use a public https://" + host + " profile link.");
        return url.href;
      };
      const position = body.position;
      if (typeof position !== "number" || !Number.isInteger(position) || position < 0 || position > 9999)
        throw new BadRequestException("Choose a display order from 0 to 9999.");
      const draft = JSON.stringify({
        name: text("name", 80, true), role: text("role", 100, true), bio: text("bio", 520), position,
        linkedin: link("linkedin", "linkedin.com"), github: link("github", "github.com"),
        photo: body.photo === undefined ? undefined : await portrait(body.photo),
      });
      rows = revision === 0
        ? await this.db.query("INSERT INTO team_members(id,draft) VALUES($1,$2::jsonb) RETURNING id", [randomUUID(), draft])
        : await this.db.query("UPDATE team_members SET draft=draft || $3::jsonb, revision=revision+1 WHERE id=$1 AND revision=$2 RETURNING id", [id, revision, draft]);
    } else if (action === "publish" || action === "unpublish") {
      rows = await this.db.query("UPDATE team_members SET published=CASE WHEN $3::boolean THEN draft ELSE NULL END, revision=revision+1 WHERE id=$1 AND revision=$2 RETURNING id", [id, revision, action==="publish"]);
    } else if (action === "delete") {
      rows = await this.db.query("DELETE FROM team_members WHERE id=$1 AND revision=$2 AND published IS NULL RETURNING id", [id, revision]);
    } else throw new BadRequestException("Unknown team action.");
    if (!rows.length) throw new ConflictException("This profile has changed. Refresh and reopen it before continuing.");
    return { id: rows[0].id, rows: await this.drafts(actor) };
  }
}
