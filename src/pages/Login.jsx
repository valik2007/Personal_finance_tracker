import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import Icon from "../components/Icon.jsx";
import brandMark from "../assets/brand-mark.svg";
import signal from "../assets/signal.svg";
import orbit from "../assets/auth-orbit.svg";
import orbitMid from "../assets/auth-orbit-mid.svg";
import orbitInner from "../assets/auth-orbit-inner.svg";
import arrowUpRight from "../assets/auth-arrow-up-right.svg";
import shieldCheck from "../assets/auth-shield-check.svg";
import arrowLeft from "../assets/auth-arrow-left.svg";
import mail from "../assets/auth-mail.svg";
import eyeOff from "../assets/auth-eye-off.svg";
import rememberCheck from "../assets/auth-check.svg";
import arrowRight from "../assets/auth-arrow-right.svg";
import { useAuth } from "../auth.jsx";
import { isSupabaseConfigured, setRememberSession, supabase } from "../lib/supabase.js";

const trendBars = [15, 23, 20, 31, 28, 39, 47];

function BrandLink() {
  return (
    <Link to="/" className="flex items-center gap-[9px] text-ink no-underline">
      <Icon src={brandMark} alt="" />
      <span className="text-[28px] leading-none font-normal tracking-[-1px]">velto</span>
    </Link>
  );
}

function BrandStory() {
  return (
    <aside className="hidden w-[520px] shrink-0 flex-col border-r border-border bg-gradient-to-r from-[#10251c] to-[#0d1411] p-12 lg:flex">
      <div className="flex flex-col gap-[52px]">
        <BrandLink />

        <div className="flex flex-col gap-[22px]">
          <div className="flex items-center gap-2">
            <Icon src={signal} alt="" />
            <p className="text-[11px] font-semibold tracking-[1.8px] text-emerald">
              LESS NOISE. MORE POSSIBILITY.
            </p>
          </div>
          <h1 className="text-[44px] leading-[1.15] font-medium tracking-[-1.9px]">
            A clearer picture.
            <br />
            <span className="text-emerald">A calmer you.</span>
          </h1>
          <p className="text-[15px] leading-[1.7] text-muted">
            Know where you stand. Make room for where you’re going.
          </p>
        </div>

        <div className="relative flex h-[340px] w-full items-center justify-center">
          <img
            src={orbit}
            alt=""
            className="pointer-events-none absolute top-[-22px] left-1/2 -translate-x-1/2"
          />
          <img
            src={orbitMid}
            alt=""
            className="pointer-events-none absolute top-5 left-1/2 -translate-x-1/2"
          />
          <img
            src={orbitInner}
            alt=""
            className="pointer-events-none absolute top-[61px] left-1/2 -translate-x-1/2"
          />
          <div className="flex h-[216.519px] w-[339.24px] items-center justify-center">
            <div className="-rotate-5">
              <div className="flex w-[324px] flex-col gap-[18px] rounded-[22px] border border-[#416451] bg-[#15231e] p-6 shadow-[0px_24px_64px_0px_rgba(0,0,0,0.31)]">
                <div className="flex items-start justify-between">
                  <p className="text-[11px] text-muted">Your finances, in one view</p>
                  <Icon src={arrowUpRight} alt="" />
                </div>
                <p className="text-[25px] leading-tight font-medium tracking-[-1px]">
                  Income. Expenses. Goals.
                </p>
                <div className="flex items-end justify-between">
                  <div className="flex flex-col gap-[5px]">
                    <p className="text-[12px] text-emerald">Your real financial picture</p>
                    <p className="text-[10px] text-subtle">Available after sign in</p>
                  </div>
                  <div className="flex h-[47px] items-end gap-[6px]">
                    {trendBars.map((height, index) => (
                      <span
                        key={height}
                        className={`w-3 rounded-[3px] ${index === trendBars.length - 1 ? "bg-emerald" : "bg-[#365b48]"}`}
                        style={{ height }}
                      />
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="mt-auto flex flex-col gap-[14px] pt-[52px]">
        <div className="flex items-center gap-2">
          <Icon src={shieldCheck} alt="" />
          <p className="text-[12px]">Your money is personal. So is your data.</p>
        </div>
        <p className="text-[11px] leading-[1.65] text-subtle">
          A simpler way to understand and manage your money.
        </p>
      </div>
    </aside>
  );
}

function Login() {
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const isSignUp = searchParams.get("mode") === "signup";
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState(() => {
    try {
      return localStorage.getItem("rememberedEmail") || "";
    } catch {
      return "";
    }
  });
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);

  useEffect(() => {
    if (!authLoading && user) navigate("/dashboard", { replace: true });
  }, [authLoading, navigate, user]);

  useEffect(() => {
    if (!helpOpen) return undefined;

    const closeOnEscape = (event) => {
      if (event.key === "Escape") setHelpOpen(false);
    };

    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [helpOpen]);

  const switchMode = () => {
    setSearchParams(isSignUp ? {} : { mode: "signup" });
    setError("");
    setInfo("");
    setShowPassword(false);
  };

  const handleForgotPassword = async () => {
    setError("");
    setInfo("");
    const normalizedEmail = email.trim().toLowerCase();
    if (!supabase) {
      setError("Password reset is unavailable: the database connection is not configured.");
      return;
    }
    if (!/^\S+@\S+\.\S+$/.test(normalizedEmail)) {
      setError("Enter your email address above, then choose Forgot password.");
      return;
    }
    setSubmitting(true);
    const { error: resetError } = await supabase.auth.resetPasswordForEmail(normalizedEmail, {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    setSubmitting(false);
    if (resetError) {
      setError(resetError.message);
      return;
    }
    // Same message whether or not the account exists, so the form doesn't reveal who has one.
    setInfo(`If ${normalizedEmail} has an account, a reset link is on its way.`);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setInfo("");
    const normalizedEmail = email.trim().toLowerCase();

    if (!supabase) {
      setError("Sign-in is unavailable: the database connection is not configured.");
      return;
    }

    if (isSignUp) {
      if (!fullName.trim() || !normalizedEmail || !password) {
        setError("Please fill in all fields.");
        return;
      }

      if (password.length < 8 || !/\d/.test(password)) {
        setError("Use at least 8 characters, including a number.");
        return;
      }
    } else if (!normalizedEmail || !password) {
      setError("Please fill in all fields.");
      return;
    }

    setSubmitting(true);
    try {
      if (isSignUp) {
        setRememberSession(true);
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: normalizedEmail,
          password,
          options: {
            data: { full_name: fullName.trim() },
            emailRedirectTo: `${window.location.origin}/dashboard`,
          },
        });
        if (signUpError) throw signUpError;
        if (data.user && data.user.identities?.length === 0) {
          setError("User with this email already exists.");
          return;
        }
        if (!data.session) {
          setInfo(`Check ${normalizedEmail} for a confirmation link, then sign in.`);
          return;
        }
        navigate("/dashboard", { replace: true });
      } else {
        setRememberSession(rememberMe);
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: normalizedEmail,
          password,
        });
        if (signInError) {
          setError(
            /confirm/i.test(signInError.message)
              ? "Please confirm your email address first — check your inbox."
              : "Invalid email or password."
          );
          return;
        }
        try {
          if (rememberMe) localStorage.setItem("rememberedEmail", normalizedEmail);
          else localStorage.removeItem("rememberedEmail");
        } catch {
          // Storage unavailable; remembering the email is only a convenience.
        }
        navigate("/dashboard", { replace: true });
      }
    } catch (submitError) {
      setError(submitError?.message || "Something went wrong. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const inputClassName =
    "h-[50px] w-full rounded-control border border-border bg-surface px-[15px] text-[13px] text-ink outline-none placeholder:text-muted focus:border-emerald";

  return (
    <div className="flex min-h-screen bg-canvas text-ink">
      <BrandStory />

      <main className="flex min-h-screen min-w-0 flex-1 flex-col gap-[30px] px-5 pt-8 pb-[30px] lg:px-10 lg:pt-[42px] xl:px-[60px]">
        <div className="lg:hidden">
          <BrandLink />
        </div>

        <div className="flex items-start justify-between">
          <Link
            to="/"
            className="flex items-center gap-2 text-[12px] text-muted no-underline hover:text-ink"
          >
            <Icon src={arrowLeft} alt="" />
            Back to home
          </Link>
          <div className="relative">
            <button
              type="button"
              onClick={() => setHelpOpen((open) => !open)}
              aria-expanded={helpOpen}
              aria-controls="login-help"
              className="cursor-pointer text-[12px] text-muted transition-colors hover:text-emerald focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald"
            >
              Need help? <span aria-hidden="true">↗</span>
            </button>
            {helpOpen && (
              <div
                id="login-help"
                role="tooltip"
                className="absolute top-full right-0 z-20 mt-3 w-[min(300px,calc(100vw-40px))] rounded-card border border-emerald-border bg-elevated p-4 text-left shadow-[0_16px_40px_rgba(0,0,0,0.35)]"
              >
                <p className="mb-2 text-[10px] font-semibold tracking-[1.4px] text-emerald">
                  QUICK HELP
                </p>
                <p className="text-[12px] font-medium text-ink">
                  {isSignUp ? "Creating your account" : "Signing in"}
                </p>
                <p className="mt-1 text-[11px] leading-[1.6] text-muted">
                  {isSignUp
                    ? "Enter your name and email, then choose a password with at least 8 characters and a number."
                    : "Enter the email and password you used to create your account. Turn on Remember me to stay signed in on this device."}
                </p>
              </div>
            )}
          </div>
        </div>

        <div className="flex w-full flex-1 flex-col items-center">
          <form onSubmit={handleSubmit} className="my-auto flex w-full max-w-[400px] flex-col gap-6">
            <div className="flex flex-col gap-3">
              <p className="text-[10px] tracking-[1.6px] text-emerald">
                {isSignUp ? "YOUR NEXT CHAPTER" : "YOUR PERSONAL WORKSPACE"}
              </p>
              <h2 className="text-[35px] leading-[1.2] tracking-[-1.5px]">
                {isSignUp ? "Make yourself at home." : "Welcome back."}
              </h2>
              <p className="text-[14px] leading-[1.6] text-muted">
                {isSignUp
                  ? "Start building a better relationship with money."
                  : "A little clarity looks good on you. Let’s pick up where you left off."}
              </p>
            </div>

            {error && (
              <p
                role="alert"
                className="rounded-control border border-red-500/40 bg-red-500/10 px-3 py-2 text-[12px] text-red-300"
              >
                {error}
              </p>
            )}

            {info && (
              <p
                role="status"
                className="rounded-control border border-emerald-border bg-emerald/10 px-3 py-2 text-[12px] text-ink"
              >
                {info}
              </p>
            )}

            {!isSupabaseConfigured && (
              <p
                role="alert"
                className="rounded-control border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-[12px] text-amber-200"
              >
                Database not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY
                in .env.local and restart the dev server.
              </p>
            )}

            <div className="flex flex-col gap-[18px]">
              {isSignUp && (
                <div className="flex flex-col gap-[9px]">
                  <label htmlFor="full-name" className="text-[12px] font-medium">
                    Full name
                  </label>
                  <input
                    id="full-name"
                    maxLength={80}
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Jamie Chen"
                    autoComplete="name"
                    className={inputClassName}
                  />
                </div>
              )}

              <div className="flex flex-col gap-[9px]">
                <label htmlFor="email" className="text-[12px] font-medium">
                  Email address
                </label>
                <div className="relative">
                  <input
                    id="email"
                    maxLength={254}
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="jamie@example.com"
                    autoComplete="email"
                    className={`${inputClassName} pr-11`}
                  />
                  <span className="pointer-events-none absolute top-1/2 right-[15px] -translate-y-1/2">
                    <Icon src={mail} alt="" />
                  </span>
                </div>
              </div>

              <div className="flex flex-col gap-[9px]">
                <label htmlFor="password" className="text-[12px] font-medium">
                  Password
                </label>
                <div className="relative">
                  <input
                    id="password"
                    maxLength={72}
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••••••"
                    autoComplete={isSignUp ? "new-password" : "current-password"}
                    className={`${inputClassName} pr-11`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((current) => !current)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="absolute top-1/2 right-[15px] -translate-y-1/2 cursor-pointer"
                  >
                    <Icon src={eyeOff} alt="" />
                  </button>
                </div>
              </div>

              {isSignUp ? (
                <p className="text-[11px] text-subtle">
                  Use at least 8 characters, including a number.
                </p>
              ) : (
                <div className="flex items-center justify-between gap-3">
                  <label className="flex w-fit cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                      className="peer sr-only"
                    />
                    <span className="flex size-4 items-center justify-center rounded-[4px] border border-border peer-checked:border-transparent peer-checked:bg-emerald peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-emerald">
                      {rememberMe ? <Icon src={rememberCheck} alt="" /> : null}
                    </span>
                    <span className="text-[12px] text-muted">Remember me</span>
                  </label>
                  <button
                    type="button"
                    onClick={handleForgotPassword}
                    disabled={submitting}
                    className="cursor-pointer text-[12px] font-medium text-emerald hover:underline disabled:cursor-wait"
                  >
                    Forgot password?
                  </button>
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="flex h-[50px] w-full cursor-pointer items-center justify-center gap-2.5 rounded-control bg-emerald text-[14px] font-semibold text-emerald-ink hover:bg-[#7aedba] disabled:cursor-wait disabled:opacity-60"
            >
              {submitting ? "Please wait…" : isSignUp ? "Create your free account" : "Sign In"}
              <Icon src={arrowRight} alt="" />
            </button>

            <p className="text-center text-[12px] text-muted">
              {isSignUp ? "Already have an account? " : "New to Velto? "}
              <button
                type="button"
                onClick={switchMode}
                className="cursor-pointer font-medium text-emerald"
              >
                {isSignUp ? "Sign In" : "Create an account"}
              </button>
            </p>
          </form>
        </div>

        <p className="text-[10px] text-subtle">© 2026 Velto</p>
      </main>
    </div>
  );
}

export default Login;
