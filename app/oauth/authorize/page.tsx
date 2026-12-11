"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import { ShieldCheck, Lock, CheckCircle2, AlertCircle } from "lucide-react";

function AuthorizeContent() {
  const searchParams = useSearchParams();
  const { data: session, status: sessionStatus } = useSession();

  const clientId = searchParams.get("client_id") || "";
  const redirectUri = searchParams.get("redirect_uri") || "";
  const responseType = searchParams.get("response_type") || "code";
  const codeChallenge = searchParams.get("code_challenge") || "";
  const codeChallengeMethod = searchParams.get("code_challenge_method") || "S256";
  const state = searchParams.get("state") || "";
  const scope = searchParams.get("scope") || "erp:read";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [useDifferentAccount, setUseDifferentAccount] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  let redirectHost = "";
  try {
    redirectHost = redirectUri ? new URL(redirectUri).hostname : "";
  } catch {
    redirectHost = redirectUri;
  }

  const hasValidParams = Boolean(clientId && redirectUri && codeChallenge);

  useEffect(() => {
    if (!hasValidParams) {
      setError("Missing required OAuth parameters (client_id, redirect_uri, or code_challenge).");
    }
  }, [hasValidParams]);

  const handleAuthorize = async (useExisting: boolean) => {
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/oauth/authorize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          client_id: clientId,
          redirect_uri: redirectUri,
          response_type: responseType,
          code_challenge: codeChallenge,
          code_challenge_method: codeChallengeMethod,
          state,
          scope,
          useExistingSession: useExisting,
          ...(useExisting ? {} : { email, password }),
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.redirectUrl) {
        setError(data.error_description || data.error || "Authorization failed.");
        setSubmitting(false);
        return;
      }

      window.location.href = data.redirectUrl;
    } catch (err: any) {
      setError(err?.message || "Network error while authorizing.");
      setSubmitting(false);
    }
  };

  const handleCancel = () => {
    if (!redirectUri) return;
    try {
      const url = new URL(redirectUri);
      url.searchParams.set("error", "access_denied");
      if (state) url.searchParams.set("state", state);
      window.location.href = url.toString();
    } catch {
      window.history.back();
    }
  };

  const showExistingSession =
    sessionStatus === "authenticated" && session?.user && !useDifferentAccount;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900/90 shadow-2xl p-6 space-y-6">
        <div className="flex items-center gap-3">
          <div className="h-11 w-11 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-lg font-semibold text-white">
              Connect Claude to TamizhTech ERP
            </h1>
            <p className="text-xs text-slate-400">
              OAuth 2.1 Authorization Request
            </p>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4 space-y-2.5 text-sm">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Application</span>
            <span className="font-medium text-slate-200">{redirectHost || "MCP Client"}</span>
          </div>
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Access Mode</span>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-emerald-300 font-medium">
              <CheckCircle2 className="h-3 w-3" /> Read-only ({scope})
            </span>
          </div>
          <p className="text-xs text-slate-400 pt-1 border-t border-slate-800/80">
            Grants read-only MCP tool access across your permitted ERP modules (CRM, Sales, Invoices, Inventory, BOM, Procurement, Projects, HR, Reports & Audit) based on your ERP role.
          </p>
        </div>

        {error && (
          <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2.5 text-xs text-red-200 flex items-start gap-2">
            <AlertCircle className="h-4 w-4 text-red-400 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {showExistingSession ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-slate-800 bg-slate-800/40 p-3.5 text-sm">
              <div className="text-xs text-slate-400">Signed in as</div>
              <div className="font-medium text-white mt-0.5">
                {session.user?.name || session.user?.email}
              </div>
              <div className="text-xs text-slate-400 flex items-center justify-between mt-1">
                <span>{session.user?.email}</span>
                <span className="rounded bg-slate-700 px-1.5 py-0.5 text-[11px] text-slate-200">
                  {(session.user as any)?.role || "USER"}
                </span>
              </div>
            </div>

            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={handleCancel}
                disabled={submitting}
                className="flex-1 rounded-lg border border-slate-700 px-4 py-2.5 text-sm font-medium text-slate-300 hover:bg-slate-800 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleAuthorize(true)}
                disabled={submitting || !hasValidParams}
                className="flex-1 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
              >
                {submitting ? "Connecting..." : "Approve & Connect"}
              </button>
            </div>

            <button
              type="button"
              onClick={() => setUseDifferentAccount(true)}
              className="w-full text-center text-xs text-slate-400 hover:text-slate-200 underline"
            >
              Sign in with a different ERP account
            </button>
          </div>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleAuthorize(false);
            }}
            className="space-y-4"
          >
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                ERP Email
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@tamizhtech.in"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Password
              </label>
              <div className="relative">
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your ERP password"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 pr-9 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
                />
                <Lock className="h-4 w-4 text-slate-500 absolute right-3 top-2.5" />
              </div>
            </div>

            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                onClick={handleCancel}
                disabled={submitting}
                className="flex-1 rounded-lg border border-slate-700 px-4 py-2.5 text-sm font-medium text-slate-300 hover:bg-slate-800 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || !hasValidParams}
                className="flex-1 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
              >
                {submitting ? "Signing in..." : "Sign In & Connect"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

export default function McpOAuthAuthorizePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-950 text-slate-300 flex items-center justify-center text-sm">
          Loading TamizhTech ERP authorization...
        </div>
      }
    >
      <AuthorizeContent />
    </Suspense>
  );
}
