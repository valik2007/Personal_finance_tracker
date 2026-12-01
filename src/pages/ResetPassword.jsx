import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../auth.jsx";
import { supabase } from "../lib/supabase.js";

const inputClassName =
  "h-[50px] w-full rounded-control border border-border bg-surface px-[15px] text-[13px] text-ink outline-none placeholder:text-muted focus:border-emerald";

/**
 * Landing page for the password-reset email. Supabase signs the user in from the link
 * (detectSessionInUrl), so all that is left is choosing a new password.
 */
function ResetPassword() {
  const navigate = useNavigate();
  const { user, loading } = useAuth();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");
    if (password.length < 8 || !/\d/.test(password)) {
      setError("Use at least 8 characters, including a number.");
      return;
    }
    if (password !== confirm) {
      setError("The two passwords don't match.");
      return;
    }
    setSubmitting(true);
    const { error: updateError } = await supabase.auth.updateUser({ password });
    setSubmitting(false);
    if (updateError) {
      setError(updateError.message);
      return;
    }
    navigate("/dashboard", { replace: true });
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas px-5 text-ink">
      <div className="flex w-full max-w-[400px] flex-col gap-6">
        <div className="flex flex-col gap-3">
          <p className="text-[10px] tracking-[1.6px] text-emerald">ACCOUNT RECOVERY</p>
          <h1 className="text-[32px] leading-[1.2] tracking-[-1.5px]">Choose a new password</h1>
        </div>

        {loading ? (
          <p role="status" className="text-[13px] text-muted">Checking your reset link…</p>
        ) : !user ? (
          <div className="flex flex-col gap-4">
            <p role="alert" className="rounded-control border border-red-500/40 bg-red-500/10 px-3 py-2 text-[12px] text-red-300">
              This reset link is invalid or has expired. Request a new one from the sign-in page.
            </p>
            <Link to="/login" className="text-[13px] font-medium text-emerald">
              Back to sign in
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col gap-[18px]">
            <p className="text-[13px] text-muted">Signed in as {user.email}.</p>
            {error && (
              <p role="alert" className="rounded-control border border-red-500/40 bg-red-500/10 px-3 py-2 text-[12px] text-red-300">
                {error}
              </p>
            )}
            <label className="flex flex-col gap-[9px] text-[12px] font-medium">
              New password
              <input
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="new-password"
                maxLength={72}
                className={inputClassName}
              />
            </label>
            <label className="flex flex-col gap-[9px] text-[12px] font-medium">
              Confirm new password
              <input
                type="password"
                value={confirm}
                onChange={(event) => setConfirm(event.target.value)}
                autoComplete="new-password"
                maxLength={72}
                className={inputClassName}
              />
            </label>
            <p className="text-[11px] text-subtle">Use at least 8 characters, including a number.</p>
            <button
              type="submit"
              disabled={submitting}
              className="flex h-[50px] w-full cursor-pointer items-center justify-center rounded-control bg-emerald text-[14px] font-semibold text-emerald-ink hover:bg-[#7aedba] disabled:cursor-wait disabled:opacity-60"
            >
              {submitting ? "Saving…" : "Save new password"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

export default ResetPassword;
