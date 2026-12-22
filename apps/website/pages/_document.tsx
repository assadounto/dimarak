import { Html, Head, Main, NextScript, type DocumentContext } from "next/document";
import Document from "next/document";
export default class Layout extends Document<{ route: string }> {
  static async getInitialProps(ctx: DocumentContext) {
    return { ...(await Document.getInitialProps(ctx)), route: ctx.pathname };
  }
  render() {
    const path = this.props.route;
    const product = path === "/emailpad" || path === "/launchpad";
    return (
      <Html lang="en">
        <Head>
          {product ? (
            <>
              <link rel="stylesheet" href="/style.css" />
              <link rel="stylesheet" href="/shell.css" />
            </>
          ) : (
            <>
              <link rel="stylesheet" href="/site.css" />
              <link rel="icon" href="/assets/favicon.svg" />
              <link
                rel="preload"
                href="/assets/quicksand.woff2"
                as="font"
                type="font/woff2"
                crossOrigin="anonymous"
              />
            </>
          )}
        </Head>
        <body
          id="top"
          data-page={path}
          className={product ? undefined : path === "/" ? "home" : "inner"}
        >
          <Main />
          <NextScript />
        </body>
      </Html>
    );
  }
}
