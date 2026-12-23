import { searchMetadata } from "../../../lib/search";
import { ServicePage } from "../../../components/ServicePage";
import { services } from "../../../lib/services";

const { name, description } = services.connected;
export const metadata = searchMetadata("/services/connected", { title: name, description });

export default function Page() {
  return <ServicePage slug="connected" />;
}
