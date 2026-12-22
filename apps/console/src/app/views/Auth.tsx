import { useState, type FormEvent } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Eye,
  EyeOff,
  Github,
  Mail,
  ShieldCheck,
} from "lucide-react";
import { request } from "../request";
import { Logo } from "../components/ui";

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://127.0.0.1:3050/";

export function Auth({
  mode,
  onSuccess,
  invite,
  socialProviders,
}: {
  mode: "demo" | "oidc";
  onSuccess: () => void;
  invite: string;
  socialProviders: string[];
}) {
  const [visible, setVisible] = useState(false);
  const [register, setRegister] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const returnPath =
    typeof window === "undefined"
      ? "/"
      : window.location.pathname + window.location.search + window.location.hash;
  const signInUrl = `/api/auth/oidc?return=${encodeURIComponent(returnPath)}`;
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await request(
        `/auth/${register ? "register" : "login"}`,
        "POST",
        Object.fromEntries(new FormData(event.currentTarget)),
      );
      onSuccess();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function demo() {
    setBusy(true);
    setError("");
    try {
      await request("/auth/demo", "POST");
      onSuccess();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="auth-layout">
      <header className="auth-bar">
        <a href={siteUrl}>
          <Logo />
        </a>
        <a href={siteUrl}>
          <ArrowLeft size={16} /> Back to website
        </a>
      </header>
      <main className="auth-main">
        <div className="auth-card">
          <div className="auth-title">
            <small>Dimarak Console</small>
            <h1>{register ? "Create your account" : "Sign in to Dimarak"}</h1>
            <p>
              {invite
                ? "Sign in using the email address on your workspace invitation."
                : "Access your apps and workspaces."}
            </p>
          </div>
          {mode === "demo" ? (
            <>
              <form onSubmit={submit}>
                {register && (
                  <label>
                    Full name
                    <input
                      name="name"
                      placeholder="Full name"
                      autoComplete="name"
                      required
                      maxLength={80}
                    />
                  </label>
                )}
                <label>
                  Email address
                  <input
                    name="email"
                    type="email"
                    placeholder="you@example.com"
                    autoComplete="email"
                    required
                  />
                </label>
                <div className="password-field">
                  <label htmlFor="password">Password</label>
                  <input
                    name="password"
                    id="password"
                    type={visible ? "text" : "password"}
                    placeholder={register ? "At least 10 characters" : "Enter password"}
                    autoComplete={register ? "new-password" : "current-password"}
                    required
                    minLength={register ? 10 : undefined}
                  />
                  <button
                    type="button"
                    aria-label={visible ? "Hide password" : "Show password"}
                    onClick={() => setVisible(!visible)}
                  >
                    {visible ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
                {error && (
                  <p className="form-error" role="alert">
                    {error}
                  </p>
                )}
                <button className="button primary full" disabled={busy}>
                  {busy ? "Please wait…" : register ? "Create account" : "Sign in"}
                  <ArrowRight size={15} />
                </button>
              </form>
              <p className="auth-toggle">
                {register ? "Already have an account?" : "New to Dimarak?"}{" "}
                <button
                  className="text-button"
                  onClick={() => {
                    setVisible(false);
                    setRegister(!register);
                    setError("");
                  }}
                >
                  {register ? "Sign in" : "Create an account"}
                </button>
              </p>
              <div className="form-divider">
                <span>or</span>
              </div>
              <button className="button secondary full" onClick={demo} disabled={busy}>
                Explore the local demo <ArrowUpRight size={15} />
              </button>
              <div className="dev-note">
                <ShieldCheck size={15} />
                <span>Local development mode. No external identity provider is connected.</span>
              </div>
            </>
          ) : (
            <>
              {socialProviders.length > 0 && (
                <>
                  <div className="social-signin">
                    {(
                      [
                        [
                          "google",
                          "Google",
                          <span className="google-mark" aria-hidden="true">
                            G
                          </span>,
                        ],
                        ["github", "GitHub", <Github size={20} aria-hidden="true" />],
                      ] as const
                    ).map(
                      ([provider, name, icon]) =>
                        socialProviders.includes(provider) && (
                          <a
                            key={provider}
                            className="social-button"
                            href={`${signInUrl}&provider=${provider}`}
                          >
                            {icon} Continue with {name}
                            <ArrowRight size={15} />
                          </a>
                        ),
                    )}
                  </div>
                  <div className="form-divider">
                    <span>or</span>
                  </div>
                </>
              )}
              <a className="button primary full" href={signInUrl}>
                <Mail size={17} /> Continue with email <ArrowRight size={16} />
              </a>
              <p className="auth-toggle">
                New to Dimarak?{" "}
                <a className="text-button" href={signInUrl}>
                  Create an account
                </a>
              </p>
            </>
          )}
        </div>
      </main>
      <footer>© 2026 Dimarak</footer>
    </div>
  );
}
