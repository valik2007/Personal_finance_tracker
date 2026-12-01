import { Component } from "react";

/** Shows a recovery screen instead of a blank page when rendering throws. */
export default class ErrorBoundary extends Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error("Velto crashed while rendering:", error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0c0f0d] px-4 text-gray-200">
        <div role="alert" className="max-w-sm space-y-3 text-center">
          <p className="text-lg font-semibold text-white">Something went wrong.</p>
          <p className="text-sm text-gray-400">Reload the page to try again.</p>
          <button
            type="button"
            onClick={() => window.location.assign("/")}
            className="cursor-pointer rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-black hover:bg-emerald-500"
          >
            Back to home
          </button>
        </div>
      </div>
    );
  }
}
