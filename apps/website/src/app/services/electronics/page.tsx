import { searchMetadata } from "../../../lib/search";
import { ServicePage } from "../../../components/ServicePage";
import { services } from "../../../lib/services";

const { name, description } = services.electronics;
export const metadata = searchMetadata("/services/electronics", { title: name, description });

export default function Page() {
  return <ServicePage slug="electronics" />;
}
