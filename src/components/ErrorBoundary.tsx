import { t } from "../lib/i18n";
import { Component, type ErrorInfo, type ReactNode } from "react";

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Auralis UI error", error, info);
  }

  render() {
    if (this.state.error) {
      return (
        <main className="fatal-screen">
          <div className="fatal-card">
            <span className="eyebrow">UI ERROR</span>
            <h1>{t("界面遇到问题")}</h1>
            <p>{t("界面渲染失败，但本地数据不会被删除。请重新打开应用；若持续出现，请复制诊断信息。")}</p>
            <pre>{this.state.error.message}</pre>
            <button type="button" className="button button-primary" onClick={() => window.location.reload()}>
              {t("重新加载")}
            </button>
          </div>
        </main>
      );
    }
    return this.props.children;
  }
}
