import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Unexpected workspace error.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#0B0B0F] text-white flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-[#14141B] border border-white/10 rounded-xl p-6 space-y-4">
            <div className="h-1 w-20 bg-gradient-to-r from-[#25F4EE] to-[#FE2C55] rounded-full" />
            <h1 className="text-lg font-semibold">Workspace Recovery</h1>
            <p className="text-xs text-slate-300 leading-relaxed">
              Something interrupted this session. Refresh to restore your private Maoni Pulse workspace.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#FE2C55] rounded-lg hover:bg-[#E02449] transition-colors"
            >
              Reload Workspace
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
