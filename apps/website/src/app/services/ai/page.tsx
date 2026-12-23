import { searchMetadata } from "../../../lib/search";
import { ServicePage } from "../../../components/ServicePage";
import { services } from "../../../lib/services";

const { name, description } = services.ai;
export const metadata = searchMetadata("/services/ai", { title: name, description });

export default function Page() {
  return <ServicePage slug="ai" />;
}
