import { ArrowRight, BookOpen } from "lucide-react";
import type { View } from "../types";
import { Heading } from "../components/ui";

type Props = {
  navigate: (view: View) => void;
};

export function Help({ navigate }: Props) {
  return (
    <>
      <Heading title="Help & resources" description="Get started with the Dimarak platform." />
      <section className="panel help-panel">
        <div className="panel-heading">
          <h2>Using the console</h2>
          <BookOpen size={20} />
        </div>
        <h3>Dimarak Accounts</h3>
        <p>
          Use one identity to manage your profile, workspaces, memberships and application access.
          This local console uses development authentication. The included Keycloak setup supports a
          shared OpenID Connect identity provider for connected products.
        </p>
        <h3>Applications</h3>
        <p>
          Enable EmailPad or VPS Launchpad within a workspace. Integration with the live products'
          authentication and billing is a subsequent development step.
        </p>
        <h3>Invitations</h3>
        <p>
          A workspace owner can create an invitation link for a specific account email. Share this
          link directly with the teammate; it expires after seven days.
        </p>
        <div className="help-links">
          <button className="button secondary" onClick={() => navigate("workspaces")}>
            Manage workspaces <ArrowRight size={16} />
          </button>
          <button className="button secondary" onClick={() => navigate("apps")}>
            Browse applications <ArrowRight size={16} />
          </button>
        </div>
      </section>
    </>
  );
}
