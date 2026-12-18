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
      message: error?.message || 'Something unexpected happened.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('App error boundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      let friendlyText = 'The memory jar hit a small snag. Try refreshing to pick up right where you left off.';
      if (this.state.message.includes('Missing or insufficient permissions')) {
        friendlyText = 'This jar belongs to another circle of friends, or your session needs a fresh sign-in.';
      } else if (this.state.message.includes('Quota exceeded')) {
        friendlyText = 'Today’s cloud jar limit was reached. It resets tomorrow, or you can play locally on this device.';
      }

      return (
        <div className="min-h-screen night-sky-bg flex items-center justify-center px-6 py-12">
          <div className="paper-surface rounded-3xl max-w-md w-full p-8 text-center text-[#1e2442]">
            <h2 className="text-2xl font-bold mb-3">A small hiccup</h2>
            <p className="text-sm text-[#4c5372] leading-relaxed mb-6">{friendlyText}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="btn-gold rounded-2xl px-6 py-3 text-sm font-semibold cursor-pointer"
            >
              Reload the jar
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
