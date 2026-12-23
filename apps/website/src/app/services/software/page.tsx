import { searchMetadata } from "../../../lib/search";
import { ServicePage } from "../../../components/ServicePage";
import { services } from "../../../lib/services";

const { name, description } = services.software;
export const metadata = searchMetadata("/services/software", { title: name, description });

export default function Page() {
  return <ServicePage slug="software" />;
}
