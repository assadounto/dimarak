import {Portal} from "../views/Portal";
import "../views/admin.css";

export const metadata={title:"Dimarak Client portal",robots:{index:false,follow:false}};
export default function Page(){return <Portal staff={false}/>}
