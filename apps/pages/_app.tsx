import type { AppProps } from "next/app";
import "../shared/theme.css";
export default function App({ Component, pageProps }: AppProps) {
  return <Component {...pageProps} />;
}
