import { Component, type ReactNode } from "react";

type Props = { fallback: ReactNode; children: ReactNode };

/** 想定外のエラーで画面が真っ白にならないよう、代わりの表示に切り替える */
export class ErrorBoundary extends Component<Props, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.error(error);
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
