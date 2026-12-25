import {Portal} from "../views/Portal";
import "../views/admin.css";

export const metadata={title:"Dimarak Staff portal",robots:{index:false,follow:false}};
export default function Page(){return <Portal staff={true}/>}
