import { Component, ReactNode } from "react";

interface ErrorBoundaryProps {
  children: ReactNode;
  /** shown in place of children that failed to render */
  fallback: ReactNode;
  /** rendering is retried whenever this value changes */
  resetKey?: unknown;
  onError?: () => void;
}

/** Keeps a render error in `children` from taking down the rest of the page. */
export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  { hasError: boolean }
> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch() {
    // React already logs the error itself
    this.props.onError?.();
  }

  componentDidUpdate(prev: ErrorBoundaryProps) {
    if (this.state.hasError && prev.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false });
    }
  }

  render() {
    return this.state.hasError ? this.props.fallback : this.props.children;
  }
}
