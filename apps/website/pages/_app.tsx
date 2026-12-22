import type { AppProps } from "next/app";
import "../../../packages/ui/theme.css";
export default function App({ Component, pageProps }: AppProps) {
  return <Component {...pageProps} />;
}
