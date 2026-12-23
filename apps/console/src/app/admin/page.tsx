import { Admin } from "../views/Admin";
import "../views/admin.css";

export const metadata = { title: "Dimarak Admin", robots: { index: false, follow: false } };
export default function AdminPage() {
  return <Admin />;
}
