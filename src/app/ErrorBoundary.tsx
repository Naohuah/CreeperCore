import { Component, type ErrorInfo, type ReactNode } from "react";

export class ErrorBoundary extends Component<
  { children: ReactNode; fullWindow?: boolean },
  { error: Error | null }
> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("界面渲染失败", error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div
        style={{
          display: "flex",
          minHeight: this.props.fullWindow ? "100vh" : 360,
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 12,
          padding: 32,
          background: "var(--bg)",
          color: "var(--text-2)",
          textAlign: "center",
        }}
      >
        <p style={{ fontSize: 18, fontWeight: 600, color: "var(--text)" }}>界面遇到了一点问题</p>
        <p style={{ maxWidth: 480, fontSize: 13, lineHeight: 1.6 }}>
          {this.state.error.message}
        </p>
        <button
          type="button"
          style={{
            height: 34,
            padding: "0 18px",
            borderRadius: 8,
            background: "var(--accent)",
            color: "var(--on-accent)",
            fontWeight: 600,
          }}
          onClick={() => this.setState({ error: null })}
        >
          重新加载界面
        </button>
      </div>
    );
  }
}
