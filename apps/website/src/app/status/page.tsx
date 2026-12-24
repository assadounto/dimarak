import "../../styles/business.css";
import { Site } from "../../components/Site";
import { ServiceStatus } from "../../components/ServiceStatus";
import { searchMetadata } from "../../lib/search";

export const metadata=searchMetadata("/status",{
  title:"Service status",
  description:"Check whether Dimarak Apps, Accounts, EmailPad and VPS Launchpad are responding and contact our team about a problem."
});

export default function Page(){
  return <Site path="/status" cover={false}><ServiceStatus/></Site>;
}
